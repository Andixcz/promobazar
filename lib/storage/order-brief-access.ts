import "server-only";

import { and, eq, or, sql } from "drizzle-orm";

import { db } from "@/lib/db";
import { marketplaceOrder } from "@/lib/db/schema";
import { storagePublicUrl } from "@/lib/storage/storage-url";

export type OrderDeliveryAccess = {
  matched: boolean;
  allowed: boolean;
  watermark: boolean;
};

/**
 * Oprávnění pro soubory výstupu (`order-delivery`).
 * Tvůrce dostane vždy originál; zákazník dostane vodoznak, dokud výstup neschválí.
 */
export async function getOrderDeliveryAccess(
  objectKey: string,
  userId: string | undefined,
): Promise<OrderDeliveryAccess> {
  const match = /^uploads\/[^/]+\/order-delivery\/([^/]+)\/[^/]+$/.exec(
    objectKey,
  );
  if (!match) return { matched: false, allowed: false, watermark: false };
  if (!userId) return { matched: true, allowed: false, watermark: false };

  const orderId = match[1];
  const [row] = await db
    .select({
      creatorUserId: marketplaceOrder.creatorUserId,
      clientUserId: marketplaceOrder.clientUserId,
      status: marketplaceOrder.status,
    })
    .from(marketplaceOrder)
    .where(eq(marketplaceOrder.id, orderId))
    .limit(1);

  if (!row) return { matched: true, allowed: false, watermark: false };
  if (row.creatorUserId === userId) {
    return { matched: true, allowed: true, watermark: false };
  }
  if (row.clientUserId === userId) {
    const approved =
      row.status === "completed" || row.status === "payout_pending";
    return { matched: true, allowed: true, watermark: !approved };
  }
  return { matched: true, allowed: false, watermark: false };
}

/** Tvůrce nebo zákazník u objednávky s danou fotkou v chatu. */
export async function canReadOrderParticipantObject(
  objectKey: string,
  userId: string,
): Promise<boolean> {
  const match = /^uploads\/[^/]+\/order-chat\/([^/]+)\/[^/]+$/.exec(objectKey);
  if (!match) return false;
  const orderId = match[1];
  const [row] = await db
    .select({ id: marketplaceOrder.id })
    .from(marketplaceOrder)
    .where(
      and(
        eq(marketplaceOrder.id, orderId),
        or(
          eq(marketplaceOrder.clientUserId, userId),
          eq(marketplaceOrder.creatorUserId, userId),
        ),
      ),
    )
    .limit(1);
  return !!row;
}

/** Tvůrce nebo zákazník u objednávky s danou přílohou. */
export async function canReadOrderBriefObject(
  objectKey: string,
  userId: string,
): Promise<boolean> {
  if (!objectKey.includes("/order-brief/")) return false;
  const url = storagePublicUrl(objectKey);
  const [row] = await db
    .select({ id: marketplaceOrder.id })
    .from(marketplaceOrder)
    .where(
      and(
        or(
          eq(marketplaceOrder.clientUserId, userId),
          eq(marketplaceOrder.creatorUserId, userId),
        ),
        sql`${marketplaceOrder.briefAttachments}::jsonb @> ${JSON.stringify([{ url }])}::jsonb`,
      ),
    )
    .limit(1);
  return !!row;
}
