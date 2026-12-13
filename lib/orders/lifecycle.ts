import "server-only";

import { and, eq, inArray, lt } from "drizzle-orm";

import { db } from "@/lib/db";
import {
  marketplaceOrder,
  marketplaceOrderMessage,
  memberProfile,
  type MarketplaceOrderStatus,
  type OrderDeliverableAttachment,
} from "@/lib/db/schema";
import {
  ACCEPT_WINDOW_MS,
  REVIEW_WINDOW_MS,
  splitChargeHalere,
} from "@/lib/orders/money";
import {
  notifyClientDelivered,
  notifyClientRefunded,
  notifyCreatorPaid,
  notifyCreatorPaidOut,
} from "@/lib/orders/notify";
import { readTransfersStatus } from "@/lib/orders/connect";
import { getStripe } from "@/lib/stripe";
import Stripe from "stripe";

type OrderRow = typeof marketplaceOrder.$inferSelect;

function fail(error: string) {
  return { ok: false as const, error };
}

async function loadOrder(orderId: string) {
  const [order] = await db
    .select()
    .from(marketplaceOrder)
    .where(eq(marketplaceOrder.id, orderId))
    .limit(1);
  return order ?? null;
}

async function transition(
  orderId: string,
  from: MarketplaceOrderStatus | MarketplaceOrderStatus[],
  patch: Partial<OrderRow>,
) {
  const fromList = Array.isArray(from) ? from : [from];
  const [row] = await db
    .update(marketplaceOrder)
    .set(patch)
    .where(
      and(
        eq(marketplaceOrder.id, orderId),
        inArray(marketplaceOrder.status, fromList),
      ),
    )
    .returning();
  return row ?? null;
}

async function chargeIdFor(order: OrderRow) {
  if (order.stripeChargeId) return order.stripeChargeId;
  const stripe = getStripe();
  if (!stripe || !order.stripePaymentIntentId) return null;
  const intent = await stripe.paymentIntents.retrieve(
    order.stripePaymentIntentId,
  );
  const charge =
    typeof intent.latest_charge === "string"
      ? intent.latest_charge
      : intent.latest_charge?.id;
  if (!charge) return null;
  await db
    .update(marketplaceOrder)
    .set({ stripeChargeId: charge })
    .where(eq(marketplaceOrder.id, order.id));
  return charge;
}

function paymentIntentIdFrom(session: Stripe.Checkout.Session): string | null {
  const paymentIntent = session.payment_intent;
  return typeof paymentIntent === "string"
    ? paymentIntent
    : (paymentIntent?.id ?? null);
}

/** Webhook i návrat z Checkout (dřív než dorazí webhook). */
export async function applyPaidCheckoutSession(session: Stripe.Checkout.Session) {
  if (session.mode === "subscription") return;
  if (session.payment_status !== "paid") return;
  const paymentIntentId = paymentIntentIdFrom(session);
  const orderId = session.metadata?.orderId || session.client_reference_id;
  if (!orderId || !paymentIntentId) return;
  await markOrderPaid({
    orderId,
    checkoutSessionId: session.id,
    paymentIntentId,
    amountTotal: session.amount_total,
    currency: session.currency,
  });
}

export async function markOrderPaid(input: {
  orderId: string;
  checkoutSessionId: string;
  paymentIntentId: string;
  amountTotal: number | null;
  currency: string | null;
}) {
  const order = await loadOrder(input.orderId);
  if (!order || order.status !== "pending_payment") return;
  const expected = order.amountCzk * 100;
  if (input.amountTotal !== expected || input.currency !== "czk") {
    console.error("[orders] checkout amount mismatch", input.orderId);
    return;
  }
  if (!input.paymentIntentId) return;

  const stripe = getStripe();
  let chargeId: string | null = null;
  if (stripe) {
    const intent = await stripe.paymentIntents.retrieve(input.paymentIntentId);
    chargeId =
      typeof intent.latest_charge === "string"
        ? intent.latest_charge
        : (intent.latest_charge?.id ?? null);
  }

  const updated = await transition(order.id, "pending_payment", {
    status: "awaiting_acceptance",
    stripeCheckoutSessionId: input.checkoutSessionId,
    stripePaymentIntentId: input.paymentIntentId,
    stripeChargeId: chargeId,
    acceptBy: new Date(Date.now() + ACCEPT_WINDOW_MS),
  });
  if (!updated) return;
  await notifyCreatorPaid(updated.creatorUserId, updated.title);
}

/** Po návratu z platební brány — doplnění webhooku (lokálně často chybí forward). */
export async function refreshClientOrdersFromStripe(
  clientUserId: string,
  checkoutSessionId?: string | null,
) {
  const stripe = getStripe();
  if (!stripe) return;

  const trySession = async (session: Stripe.Checkout.Session) => {
    const orderId = session.metadata?.orderId || session.client_reference_id;
    if (!orderId) return;
    const order = await loadOrder(orderId);
    if (!order || order.clientUserId !== clientUserId) return;
    await applyPaidCheckoutSession(session);
  };

  const sessionId = checkoutSessionId?.trim();
  if (sessionId) {
    try {
      const session = await stripe.checkout.sessions.retrieve(sessionId);
      await trySession(session);
      return;
    } catch {
      // ponytail: invalid session id or Stripe blip — fall back to DB sessions
    }
  }

  const pending = await db
    .select({
      stripeCheckoutSessionId: marketplaceOrder.stripeCheckoutSessionId,
    })
    .from(marketplaceOrder)
    .where(
      and(
        eq(marketplaceOrder.clientUserId, clientUserId),
        eq(marketplaceOrder.status, "pending_payment"),
      ),
    );

  for (const row of pending) {
    const id = row.stripeCheckoutSessionId?.trim();
    if (!id) continue;
    try {
      const session = await stripe.checkout.sessions.retrieve(id);
      await trySession(session);
    } catch {
      // skip single failed retrieve
    }
  }
}

export async function refundOrder(orderId: string, actorUserId?: string) {
  const order = await loadOrder(orderId);
  if (!order) return fail("Zakázka neexistuje.");
  if (actorUserId && actorUserId !== order.creatorUserId) {
    return fail("Odmítnout může jen tvůrce.");
  }
  if (order.status !== "awaiting_acceptance") {
    return fail("Tuhle zakázku už nejde odmítnout.");
  }
  const stripe = getStripe();
  if (!stripe || !order.stripePaymentIntentId) {
    return fail("Platbu se nepodařilo vrátit.");
  }

  try {
    await stripe.refunds.create(
      { payment_intent: order.stripePaymentIntentId },
      { idempotencyKey: `refund-${order.id}` },
    );
  } catch (error) {
    const already =
      error instanceof Stripe.errors.StripeError &&
      error.code === "charge_already_refunded";
    if (!already) return fail("Platbu se nepodařilo vrátit.");
  }
  const updated = await transition(order.id, "awaiting_acceptance", {
    status: "refunded",
  });
  if (updated) await notifyClientRefunded(updated.clientUserId, updated.title);
  return { ok: true as const };
}

export async function acceptOrder(orderId: string, actorUserId: string) {
  const order = await loadOrder(orderId);
  if (!order || order.creatorUserId !== actorUserId) {
    return fail("Přijmout může jen tvůrce téhle zakázky.");
  }
  if (order.status !== "awaiting_acceptance") {
    return fail("Zakázka nečeká na přijetí.");
  }
  if (order.acceptBy && order.acceptBy.getTime() < Date.now()) {
    const refunded = await refundOrder(orderId);
    if (!refunded.ok) return refunded;
    return fail("Lhůta na přijetí vypršela. Platba se vrací.");
  }
  const updated = await transition(order.id, "awaiting_acceptance", {
    status: "in_progress",
    acceptedAt: new Date(),
    deliveryDueAt: new Date(Date.now() + order.deliveryDays * 24 * 60 * 60 * 1000),
  });
  if (!updated) return fail("Stav zakázky se mezitím změnil.");
  return { ok: true as const };
}

function isValidDeliverableAttachment(
  item: OrderDeliverableAttachment,
  userId: string,
  orderId: string,
): boolean {
  const encodedPrefix = `/api/storage/uploads/${encodeURIComponent(userId)}/order-delivery/${encodeURIComponent(orderId)}/`;
  const rawPrefix = `/api/storage/uploads/${userId}/order-delivery/${orderId}/`;
  return (
    typeof item.url === "string" &&
    (item.url.startsWith(encodedPrefix) || item.url.startsWith(rawPrefix)) &&
    !item.url.includes("..") &&
    typeof item.name === "string" &&
    item.name.trim().length > 0 &&
    typeof item.size === "number" &&
    item.size > 0 &&
    typeof item.contentType === "string"
  );
}

export async function deliverOrder(
  orderId: string,
  actorUserId: string,
  deliverableUrl: string,
  note?: string,
  attachments: OrderDeliverableAttachment[] = [],
) {
  const trimmedUrl = deliverableUrl.trim();
  let cleanUrl: string | null = null;
  if (trimmedUrl) {
    let parsed: URL;
    try {
      parsed = new URL(trimmedUrl);
    } catch {
      return fail("Zadej platný odkaz.");
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return fail("Odkaz musí být na http nebo https.");
    }
    if (trimmedUrl.length > 2000) return fail("Odkaz je příliš dlouhý.");
    cleanUrl = trimmedUrl;
  }

  if (attachments.length > 10) {
    return fail("K jednomu odevzdání můžeš přiložit nejvýš 10 souborů.");
  }
  const cleanAttachments = attachments.filter((item) =>
    isValidDeliverableAttachment(item, actorUserId, orderId),
  );
  if (cleanAttachments.length !== attachments.length) {
    return fail("Některá z příloh má neplatný odkaz.");
  }

  if (!cleanUrl && cleanAttachments.length === 0) {
    return fail("Nahraj alespoň jeden soubor nebo zadej odkaz na výstup.");
  }

  const cleanNote = note?.trim() || null;
  if (cleanNote && cleanNote.length > 2500) {
    return fail("Popis odevzdání může mít nejvýš 2 500 znaků.");
  }

  const order = await loadOrder(orderId);
  if (!order || order.creatorUserId !== actorUserId) {
    return fail("Odevzdat může jen tvůrce.");
  }
  if (order.status !== "in_progress" && order.status !== "revision_requested") {
    return fail("Teď není co odevzdávat.");
  }
  const updated = await transition(
    order.id,
    ["in_progress", "revision_requested"],
    {
      status: "delivered",
      deliverableUrl: cleanUrl,
      deliverableNote: cleanNote,
      deliverableAttachments: cleanAttachments,
      deliveredAt: new Date(),
      reviewDueAt: new Date(Date.now() + REVIEW_WINDOW_MS),
    },
  );
  if (!updated) return fail("Stav zakázky se mezitím změnil.");

  const deliveryIndex = updated.revisionCount + 1;
  const parts: string[] = [`Odevzdán výstup #${deliveryIndex}`];
  if (cleanUrl) parts.push(cleanUrl);
  if (cleanAttachments.length > 0) {
    parts.push(
      `Soubory (${cleanAttachments.length}): ${cleanAttachments
        .map((f) => f.name)
        .join(", ")}`,
    );
  }
  if (cleanNote) parts.push(cleanNote);

  await db.insert(marketplaceOrderMessage).values({
    id: crypto.randomUUID(),
    orderId: updated.id,
    authorUserId: actorUserId,
    body: parts.join("\n\n"),
  });

  await notifyClientDelivered(updated.clientUserId, updated.title);
  return { ok: true as const };
}

export async function requestRevision(
  orderId: string,
  actorUserId: string,
  feedback?: string,
) {
  const cleanFeedback = feedback?.trim() || null;
  if (!cleanFeedback) {
    return fail("Napiš, co chceš upravit.");
  }
  if (cleanFeedback.length > 2500) {
    return fail("Požadavek na úpravu může mít nejvýš 2 500 znaků.");
  }

  const order = await loadOrder(orderId);
  if (!order || order.clientUserId !== actorUserId) {
    return fail("Úpravu může žádat jen zákazník.");
  }
  if (order.status !== "delivered") return fail("Výstup ještě není ke kontrole.");
  if (order.revisionCount >= order.revisionsAllowed) {
    return fail("Úprava už byla vyčerpaná. Výstup můžeš schválit.");
  }
  const nextCount = order.revisionCount + 1;
  const updated = await transition(order.id, "delivered", {
    status: "revision_requested",
    revisionCount: nextCount,
    revisionNote: cleanFeedback,
    reviewDueAt: null,
  });
  if (!updated) return fail("Stav zakázky se mezitím změnil.");

  await db.insert(marketplaceOrderMessage).values({
    id: crypto.randomUUID(),
    orderId: updated.id,
    authorUserId: actorUserId,
    body: `Požadavek na úpravu #${nextCount}:\n\n${cleanFeedback}`,
  });

  return { ok: true as const };
}

async function creatorCanReceive(creatorUserId: string) {
  const [profile] = await db
    .select({
      stripeAccountId: memberProfile.stripeAccountId,
    })
    .from(memberProfile)
    .where(eq(memberProfile.userId, creatorUserId))
    .limit(1);
  if (!profile?.stripeAccountId) return null;
  const status = await readTransfersStatus(profile.stripeAccountId);
  if (status !== "active") return null;
  await db
    .update(memberProfile)
    .set({ stripeTransfersStatus: "active" })
    .where(eq(memberProfile.userId, creatorUserId));
  return profile.stripeAccountId;
}

/** Schválení nebo auto-complete. Převod je idempotentní, dokončení až po něm. */
export async function releaseOrder(orderId: string) {
  const order = await loadOrder(orderId);
  if (!order) return fail("Zakázka neexistuje.");
  if (order.status === "completed") return { ok: true as const };
  if (order.status !== "delivered" && order.status !== "payout_pending") {
    return fail("Výplatu teď nejde uvolnit.");
  }

  if (order.status === "delivered") {
    const queued = await transition(order.id, "delivered", {
      status: "payout_pending",
    });
    if (!queued && (await loadOrder(orderId))?.status !== "payout_pending") {
      return fail("Stav zakázky se mezitím změnil.");
    }
  }

  const current = await loadOrder(orderId);
  if (!current || current.status === "completed") return { ok: true as const };
  if (current.status !== "payout_pending") {
    return fail("Výplatu teď nejde poslat.");
  }

  const destination = await creatorCanReceive(current.creatorUserId);
  const chargeId = await chargeIdFor(current);
  const stripe = getStripe();
  if (!stripe || !destination || !chargeId) {
    return { ok: true as const };
  }

  const { transferHalere } = splitChargeHalere(
    current.amountCzk,
    current.platformFeeBps,
  );
  if (transferHalere < 100) return fail("Částka k výplatě je příliš nízká.");

  let transfer: Stripe.Transfer;
  try {
    transfer = await stripe.transfers.create(
      {
        amount: transferHalere,
        currency: "czk",
        destination,
        source_transaction: chargeId,
      },
      { idempotencyKey: `transfer-${current.id}` },
    );
  } catch (error) {
    console.error("[orders] transfer", current.id, error);
    return { ok: true as const };
  }

  const updated = await transition(current.id, "payout_pending", {
    status: "completed",
    stripeTransferId: transfer.id,
    completedAt: new Date(),
  });
  if (updated) await notifyCreatorPaidOut(updated.creatorUserId, updated.title);
  return { ok: true as const };
}

const EXTRA_DAY_MS = 24 * 60 * 60 * 1000;

export async function extendOrderDeliveryByOneDay(
  orderId: string,
  actorUserId: string,
) {
  const order = await loadOrder(orderId);
  if (!order || order.creatorUserId !== actorUserId) {
    return fail("Termín může prodloužit jen tvůrce.");
  }
  if (order.status !== "in_progress" && order.status !== "revision_requested") {
    return fail("Teď nejde termín prodloužit.");
  }
  if (order.extraDayUsed) {
    return fail("Extra den už byl u této zakázky využitý.");
  }
  if (!order.deliveryDueAt) {
    return fail("Zakázka nemá nastavený termín doručení.");
  }

  const nextDue = new Date(order.deliveryDueAt.getTime() + EXTRA_DAY_MS);
  const [updated] = await db
    .update(marketplaceOrder)
    .set({
      deliveryDueAt: nextDue,
      extraDayUsed: true,
    })
    .where(
      and(
        eq(marketplaceOrder.id, order.id),
        inArray(marketplaceOrder.status, ["in_progress", "revision_requested"]),
        eq(marketplaceOrder.extraDayUsed, false),
      ),
    )
    .returning();

  if (!updated) return fail("Extra den už byl u této zakázky využitý.");

  const formattedDue = nextDue.toLocaleString("cs-CZ", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
  await db.insert(marketplaceOrderMessage).values({
    id: crypto.randomUUID(),
    orderId: updated.id,
    authorUserId: actorUserId,
    body: `Termín odevzdání byl prodloužen o 24 hodin (nový termín: ${formattedDue}).`,
  });

  return { ok: true as const };
}

export async function approveOrder(orderId: string, actorUserId: string) {
  const order = await loadOrder(orderId);
  if (!order || order.clientUserId !== actorUserId) {
    return fail("Schválit může jen zákazník.");
  }
  if (order.status !== "delivered") return fail("Není co schvalovat.");
  return releaseOrder(orderId);
}

export async function releasePendingForCreator(userId: string) {
  const rows = await db
    .select({ id: marketplaceOrder.id })
    .from(marketplaceOrder)
    .where(
      and(
        eq(marketplaceOrder.creatorUserId, userId),
        eq(marketplaceOrder.status, "payout_pending"),
      ),
    );
  for (const row of rows) {
    await releaseOrder(row.id).catch((error) => {
      console.error("[orders] release after connect", row.id, error);
    });
  }
}

export async function sweepDeadlines() {
  const now = new Date();
  const expired = await db
    .select({ id: marketplaceOrder.id })
    .from(marketplaceOrder)
    .where(
      and(
        eq(marketplaceOrder.status, "awaiting_acceptance"),
        lt(marketplaceOrder.acceptBy, now),
      ),
    );
  for (const row of expired) {
    await refundOrder(row.id).catch((error) => {
      console.error("[orders] accept timeout", row.id, error);
    });
  }

  const due = await db
    .select({ id: marketplaceOrder.id })
    .from(marketplaceOrder)
    .where(
      and(
        eq(marketplaceOrder.status, "delivered"),
        lt(marketplaceOrder.reviewDueAt, now),
      ),
    );
  const pending = await db
    .select({ id: marketplaceOrder.id })
    .from(marketplaceOrder)
    .where(eq(marketplaceOrder.status, "payout_pending"));

  const ids = [...due.map((row) => row.id), ...pending.map((row) => row.id)];
  for (const id of ids) {
    await releaseOrder(id).catch((error) => {
      console.error("[orders] release", id, error);
    });
  }
}
