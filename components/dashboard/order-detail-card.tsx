import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { OrderControls } from "@/components/dashboard/order-controls";
import { OrderStatusBadge } from "@/components/dashboard/order-status-badge";
import { UserAvatar } from "@/components/ui/user-avatar";
import type { DashboardOrderListItem } from "@/lib/dashboard/orders-server";
import {
  formatCzk,
  formatOrderDate,
  orderDeadlineLine,
  orderShownAmount,
} from "@/lib/dashboard/order-view";
import type { MemberRole } from "@/lib/db/schema";
import { surface } from "@/lib/ui-surfaces";
import { cn } from "@/lib/utils";

function counterpartyInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

type OrderDetailCardProps = {
  order: DashboardOrderListItem;
  memberRole: MemberRole;
  variant?: "list" | "detail";
  titleHref?: string;
};

export function OrderDetailCard({
  order,
  titleHref,
}: OrderDetailCardProps) {
  const deadline = orderDeadlineLine(order);
  const amount = orderShownAmount(order);
  const counterpartyName =
    order.viewerRole === "creator" ? order.clientName : order.creatorName;
  const counterpartyPrefix =
    order.viewerRole === "creator" ? "Zákazník" : "Tvůrce";
  const showNetHint =
    order.viewerRole === "creator" && amount !== order.amountCzk;

  return (
    <article
      className={cn(
        surface,
        "px-5 py-4 transition-colors hover:border-white/[0.12]",
      )}
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 flex-1 items-center gap-3.5">
          <UserAvatar
            initials={counterpartyInitials(counterpartyName)}
            className="size-10 bg-none bg-white/[0.08] text-xs text-white"
            aria-hidden
          />

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              {titleHref ? (
                <Link
                  href={titleHref}
                  className="truncate font-display text-base font-semibold tracking-tight text-white transition-colors hover:text-cyan"
                >
                  {order.title}
                </Link>
              ) : (
                <h2 className="truncate font-display text-base font-semibold tracking-tight text-white">
                  {order.title}
                </h2>
              )}
            </div>

            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-mist">
              <span>
                {counterpartyPrefix}:{" "}
                <span className="text-zinc-200">{counterpartyName}</span>
              </span>
              <span aria-hidden className="text-white/25">
                ·
              </span>
              <time dateTime={order.createdAt.toISOString()}>
                {formatOrderDate(order.createdAt)}
              </time>
              {deadline ? (
                <>
                  <span aria-hidden className="text-white/25">
                    ·
                  </span>
                  <span className="font-medium text-cyan">{deadline}</span>
                </>
              ) : null}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-3 lg:shrink-0 lg:justify-end lg:gap-5 lg:border-t-0 lg:pt-0">
          <OrderStatusBadge status={order.status} />

          <div className="text-left lg:min-w-[5.5rem] lg:text-right">
            <p className="font-display text-base font-semibold tabular-nums text-white">
              {formatCzk(amount)}
            </p>
            {showNetHint ? (
              <p className="text-[11px] text-mist">po provizi</p>
            ) : null}
          </div>

          <OrderControls order={order} />

          {titleHref ? (
            <Link
              href={titleHref}
              aria-label={`Otevřít zakázku ${order.title}`}
              className="inline-flex size-8 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-mist transition-colors hover:border-cyan/30 hover:text-cyan"
            >
              <ChevronRight className="size-4" aria-hidden />
            </Link>
          ) : null}
        </div>
      </div>
    </article>
  );
}
