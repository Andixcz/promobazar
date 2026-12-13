"use server";

import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";

import { dashboardOrderPath, dashboardPath } from "@/lib/dashboard-routes";
import { requireDashboard } from "@/lib/dashboard/require-dashboard";
import {
  createMessage,
  type OrderMessageView,
} from "@/lib/orders/messages-server";
import type { OrderDeliverableAttachment } from "@/lib/db/schema";
import {
  startCustomCheckout,
  startPackageCheckout,
  resumeCheckout,
} from "@/lib/orders/checkout";
import {
  acceptOrder,
  approveOrder,
  deliverOrder,
  extendOrderDeliveryByOneDay,
  refundOrder,
  requestRevision,
} from "@/lib/orders/lifecycle";

function refresh(orderId?: string) {
  revalidatePath(dashboardPath());
  revalidatePath(dashboardPath("objednavky"));
  revalidatePath(dashboardPath("nastaveni"));
  if (orderId) {
    revalidatePath(dashboardOrderPath(orderId));
  }
}

async function clientUserId() {
  const { profile } = await requireDashboard(dashboardPath("objednavky"));
  return profile.userId;
}

export async function payForPackage(input: { packageId: string; brief: string }) {
  const result = await startPackageCheckout({
    clientUserId: await clientUserId(),
    packageId: input.packageId,
    brief: input.brief,
  });
  refresh();
  return result;
}

export async function payForCustomOffer(input: {
  creatorSlug: string;
  title: string;
  amountCzk: number;
  deliveryDays: number;
  brief: string;
}) {
  const result = await startCustomCheckout({
    clientUserId: await clientUserId(),
    ...input,
  });
  refresh();
  return result;
}

export async function payPendingOrder(orderId: string) {
  const result = await resumeCheckout(orderId, await clientUserId());
  refresh(orderId);
  return result;
}

export async function acceptMarketplaceOrder(orderId: string) {
  const { profile } = await requireDashboard(dashboardPath("objednavky"));
  const result = await acceptOrder(orderId, profile.userId);
  refresh(orderId);
  return result;
}

export async function rejectMarketplaceOrder(orderId: string) {
  const { profile } = await requireDashboard(dashboardPath("objednavky"));
  const result = await refundOrder(orderId, profile.userId);
  refresh(orderId);
  return result;
}

export async function deliverMarketplaceOrder(
  orderId: string,
  deliverableUrl: string,
  note?: string,
  attachments: OrderDeliverableAttachment[] = [],
) {
  const { profile } = await requireDashboard(dashboardPath("objednavky"));
  const result = await deliverOrder(
    orderId,
    profile.userId,
    deliverableUrl,
    note,
    attachments,
  );
  refresh(orderId);
  return result;
}

export async function approveMarketplaceOrder(orderId: string) {
  const { profile } = await requireDashboard(dashboardPath("objednavky"));
  const result = await approveOrder(orderId, profile.userId);
  refresh(orderId);
  return result;
}

export async function requestMarketplaceRevision(
  orderId: string,
  feedback: string,
) {
  const { profile } = await requireDashboard(dashboardPath("objednavky"));
  const result = await requestRevision(orderId, profile.userId, feedback);
  refresh(orderId);
  return result;
}

/** Jednorázové prodloužení termínu odevzdání tvůrcem o 24 hodin. */
export async function extendMarketplaceOrderDeadline(orderId: string) {
  const { profile } = await requireDashboard(dashboardPath("objednavky"));
  const result = await extendOrderDeliveryByOneDay(orderId, profile.userId);
  refresh(orderId);
  return result;
}

export async function sendOrderMessage(
  orderId: string,
  body: string,
  imageUrl?: string | null,
): Promise<{ ok: true; message: OrderMessageView } | { ok: false; error: string }> {
  const { profile } = await requireDashboard(dashboardOrderPath(orderId));
  const result = await createMessage(
    orderId,
    profile.userId,
    body,
    profile.displayName,
    imageUrl,
  );
  if (!result.ok) {
    switch (result.code) {
      case "not_found":
        notFound();
      case "invalid":
        return { ok: false, error: result.error };
      default: {
        const unreachable: never = result;
        return unreachable;
      }
    }
  }
  return { ok: true, message: result.message };
}
