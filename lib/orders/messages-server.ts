import "server-only";

import { asc, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/lib/db";
import { marketplaceOrderMessage } from "@/lib/db/schema";

export const ORDER_MESSAGE_MAX_LENGTH = 5000;

export const orderMessageBodySchema = z
  .string()
  .trim()
  .max(
    ORDER_MESSAGE_MAX_LENGTH,
    `Zpráva může mít nejvýš ${ORDER_MESSAGE_MAX_LENGTH} znaků.`,
  );

export type OrderMessageView = {
  id: string;
  body: string;
  imageUrl: string | null;
  authorName: string;
  createdAtLabel: string;
  createdAtIso: string;
  createdAtMs: number;
  own: boolean;
};

export type CreateOrderMessageResult =
  | { ok: true; message: OrderMessageView }
  | { ok: false; code: "not_found" }
  | { ok: false; code: "invalid"; error: string };

type KnownOrderParticipants = {
  id: string;
  creatorUserId: string;
  clientUserId: string;
  creatorName: string;
  clientName: string;
};

const messageTimeFormatter = new Intl.DateTimeFormat("cs-CZ", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

function formatMessageTime(value: Date) {
  return messageTimeFormatter.format(value);
}

function isValidOrderChatImageUrl(
  url: string,
  userId: string,
  orderId: string,
): boolean {
  const expectedPrefix = `/api/storage/uploads/${encodeURIComponent(userId)}/order-chat/${encodeURIComponent(orderId)}/`;
  const rawPrefix = `/api/storage/uploads/${userId}/order-chat/${orderId}/`;
  return (
    (url.startsWith(expectedPrefix) || url.startsWith(rawPrefix)) &&
    url.endsWith(".webp") &&
    !url.includes("..")
  );
}

/** Jediný indexový dotaz bez JOINu, když už máme ověřenou zakázku a jména účastníků. */
export async function listMessagesForKnownOrder(
  order: KnownOrderParticipants,
  userId: string,
): Promise<OrderMessageView[]> {
  const rows = await db
    .select({
      id: marketplaceOrderMessage.id,
      body: marketplaceOrderMessage.body,
      imageUrl: marketplaceOrderMessage.imageUrl,
      createdAt: marketplaceOrderMessage.createdAt,
      authorUserId: marketplaceOrderMessage.authorUserId,
    })
    .from(marketplaceOrderMessage)
    .where(eq(marketplaceOrderMessage.orderId, order.id))
    .orderBy(
      asc(marketplaceOrderMessage.createdAt),
      asc(marketplaceOrderMessage.id),
    );

  return rows.map((row) => ({
    id: row.id,
    body: row.body,
    imageUrl: row.imageUrl ?? null,
    authorName:
      row.authorUserId === order.creatorUserId
        ? order.creatorName
        : row.authorUserId === order.clientUserId
          ? order.clientName
          : "Uživatel",
    createdAtLabel: formatMessageTime(row.createdAt),
    createdAtIso: row.createdAt.toISOString(),
    createdAtMs: row.createdAt.getTime(),
    own: row.authorUserId === userId,
  }));
}

/**
 * Delta dotaz pro auto-fetch: v jednom SQL ověří účast a vrátí jen zprávy
 * za kurzorem `(created_at, id)` přímo v Postgresu (bez posunu časových zón).
 */
export async function listNewMessagesAfter(
  orderId: string,
  userId: string,
  afterId: string | null,
): Promise<{ authorized: boolean; messages: OrderMessageView[] }> {
  const cursorId = afterId?.trim() ?? "";

  const rows = await db.execute<{
    msg_id: string | null;
    body: string | null;
    image_url: string | null;
    created_at: Date | string | null;
    author_user_id: string | null;
    display_name: string | null;
    creator_user_id: string;
    client_user_id: string;
  }>(sql`
    WITH participant AS (
      SELECT id, creator_user_id, client_user_id
      FROM marketplace_order
      WHERE id = ${orderId}
        AND (creator_user_id = ${userId} OR client_user_id = ${userId})
      LIMIT 1
    ),
    cursor_row AS (
      SELECT created_at, id
      FROM marketplace_order_message
      WHERE order_id = ${orderId}
        AND id = ${cursorId}
      LIMIT 1
    )
    SELECT
      m.id AS msg_id,
      m.body AS body,
      m.image_url AS image_url,
      m.created_at AS created_at,
      m.author_user_id AS author_user_id,
      mp.display_name AS display_name,
      p.creator_user_id AS creator_user_id,
      p.client_user_id AS client_user_id
    FROM participant p
    LEFT JOIN cursor_row c ON true
    LEFT JOIN marketplace_order_message m
      ON m.order_id = p.id
      AND (c.id IS NULL OR (m.created_at, m.id) > (c.created_at, c.id))
    LEFT JOIN member_profile mp
      ON mp.user_id = m.author_user_id
    ORDER BY m.created_at ASC, m.id ASC
  `);

  if (rows.length === 0) {
    return { authorized: false, messages: [] };
  }

  const messages: OrderMessageView[] = [];
  for (const row of rows) {
    if (!row.msg_id || row.body === null || !row.created_at || !row.author_user_id) {
      continue;
    }
    const createdAt =
      row.created_at instanceof Date ? row.created_at : new Date(row.created_at);
    const name =
      row.display_name?.trim() ||
      (row.author_user_id === row.creator_user_id
        ? "Tvůrce"
        : row.author_user_id === row.client_user_id
          ? "Zákazník"
          : "Uživatel");

    messages.push({
      id: row.msg_id,
      body: row.body,
      imageUrl: row.image_url ?? null,
      authorName: name,
      createdAtLabel: formatMessageTime(createdAt),
      createdAtIso: createdAt.toISOString(),
      createdAtMs: createdAt.getTime(),
      own: row.author_user_id === userId,
    });
  }

  return { authorized: true, messages };
}

/** Validace před DB + jeden atomický INSERT...SELECT ověřující účast na zakázce. */
export async function createMessage(
  orderId: string,
  userId: string,
  body: string,
  authorDisplayName?: string | null,
  imageUrl?: string | null,
): Promise<CreateOrderMessageResult> {
  const parsed = orderMessageBodySchema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      code: "invalid",
      error: parsed.error.issues[0]?.message ?? "Neplatná zpráva.",
    };
  }

  const cleanImageUrl = imageUrl?.trim() || null;
  if (cleanImageUrl && !isValidOrderChatImageUrl(cleanImageUrl, userId, orderId)) {
    return {
      ok: false,
      code: "invalid",
      error: "Neplatný odkaz na obrázek.",
    };
  }

  if (!parsed.data && !cleanImageUrl) {
    return {
      ok: false,
      code: "invalid",
      error: "Napiš zprávu nebo přilož fotku.",
    };
  }

  const id = crypto.randomUUID();
  const rows = await db.execute<{
    id: string;
    body: string;
    image_url: string | null;
    created_at: Date | string;
    is_creator: boolean;
  }>(sql`
    WITH participant AS (
      SELECT id, (creator_user_id = ${userId}) AS is_creator
      FROM marketplace_order
      WHERE id = ${orderId}
        AND (creator_user_id = ${userId} OR client_user_id = ${userId})
      LIMIT 1
    ),
    inserted AS (
      INSERT INTO marketplace_order_message (id, order_id, author_user_id, body, image_url)
      SELECT ${id}, participant.id, ${userId}, ${parsed.data}, ${cleanImageUrl}
      FROM participant
      RETURNING id, body, image_url, created_at
    )
    SELECT inserted.id, inserted.body, inserted.image_url, inserted.created_at, participant.is_creator
    FROM inserted
    CROSS JOIN participant
  `);

  const created = rows[0];
  if (!created) return { ok: false, code: "not_found" };

  const createdAt =
    created.created_at instanceof Date
      ? created.created_at
      : new Date(created.created_at);
  const resolvedAuthor =
    authorDisplayName?.trim() || (created.is_creator ? "Tvůrce" : "Zákazník");

  return {
    ok: true,
    message: {
      id: created.id,
      body: created.body,
      imageUrl: created.image_url ?? null,
      authorName: resolvedAuthor,
      createdAtLabel: formatMessageTime(createdAt),
      createdAtIso: createdAt.toISOString(),
      createdAtMs: createdAt.getTime(),
      own: true,
    },
  };
}
