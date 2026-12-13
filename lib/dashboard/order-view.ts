import type { DashboardOrderListItem } from "@/lib/dashboard/orders-server";
import type { MemberRole } from "@/lib/db/schema";

export function formatOrderDate(value: Date) {
  return value.toLocaleDateString("cs-CZ", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function formatDeadline(value: Date) {
  return value.toLocaleString("cs-CZ", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatCzk(amount: number) {
  return `${amount.toLocaleString("cs-CZ")} Kč`;
}

export function orderDeadlineLine(order: DashboardOrderListItem) {
  if (order.status === "awaiting_acceptance" && order.acceptBy) {
    return `Přijetí do ${formatDeadline(order.acceptBy)}`;
  }
  if (order.status === "in_progress" && order.deliveryDueAt) {
    return `Doručit do ${formatDeadline(order.deliveryDueAt)}`;
  }
  if (order.status === "delivered" && order.reviewDueAt) {
    return `Schválit do ${formatDeadline(order.reviewDueAt)}`;
  }
  return null;
}

export function orderShownAmount(order: DashboardOrderListItem) {
  const paid =
    order.status !== "pending_payment" &&
    order.status !== "refunded" &&
    order.status !== "cancelled";
  if (order.viewerRole === "creator" && paid) return order.payoutCzk;
  return order.amountCzk;
}

export function orderCounterpartyLabel(
  order: DashboardOrderListItem,
  _viewerMemberRole: MemberRole,
) {
  if (order.viewerRole === "creator") {
    return `Zákazník: ${order.clientName}`;
  }
  return `Tvůrce: ${order.creatorName}`;
}