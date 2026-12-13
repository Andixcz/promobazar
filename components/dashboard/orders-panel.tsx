import Link from "next/link";
import { ChevronRight, Receipt } from "lucide-react";

import { OrderStatusBadge } from "@/components/dashboard/order-status-badge";
import { UserAvatar } from "@/components/ui/user-avatar";
import type { DashboardOrderListItem } from "@/lib/dashboard/orders-server";
import {
  formatCzk,
  formatOrderDate,
  orderDeadlineLine,
  orderShownAmount,
} from "@/lib/dashboard/order-view";
import { dashboardOrderPath } from "@/lib/dashboard-routes";
import type { MemberRole } from "@/lib/db/schema";
import {
  emptyState,
  emptyStateAccentIcon,
  emptyStateSubtitle,
  emptyStateTitle,
  resultCount,
  surface,
} from "@/lib/ui-surfaces";
import { cn } from "@/lib/utils";

function emptyCopy(role: MemberRole) {
  switch (role) {
    case "creator":
      return {
        title: "Zatím nemáš žádné objednávky",
        body:
          "Až si značka nebo nakupující objedná balíček, uvidíš tady stav práce a platby.",
      };
    case "brand":
      return {
        title: "Zatím nemáš žádné objednávky",
        body:
          "Objednávky z tržiště a poptávek se zobrazí tady. Uvidíš, na čem tvůrce pracuje.",
      };
    case "buyer":
      return {
        title: "Zatím nemáš žádné objednávky",
        body:
          "Po objednání balíčku u tvůrce sleduješ průběh a schvalování obsahu na jednom místě.",
      };
  }
}

type OrdersPanelProps = {
  orders: DashboardOrderListItem[];
  total: number;
  filtered: boolean;
  memberRole: MemberRole;
};

function ordersCountLabel(total: number) {
  if (total === 0) return "Žádné objednávky";
  if (total === 1) return "1 objednávka";
  if (total < 5) return `${total} objednávky`;
  return `${total} objednávek`;
}

function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function OrdersPanel({ orders, total, filtered, memberRole }: OrdersPanelProps) {
  const empty = filtered
    ? {
        title: "Nic jsme nenašli",
        body: "Zkus jiný výraz nebo zruš filtr stavu.",
      }
    : emptyCopy(memberRole);

  const counterpartyHeader =
    memberRole === "creator" ? "Zákazník" : "Tvůrce";

  return (
    <div className="space-y-0">
      <span className={resultCount}>{ordersCountLabel(total)}</span>

      {orders.length === 0 ? (
        <div className={cn(emptyState, "mt-6")}>
          <Receipt className={emptyStateAccentIcon} strokeWidth={1.5} aria-hidden />
          <p className={emptyStateTitle}>{empty.title}</p>
          <p className={emptyStateSubtitle}>{empty.body}</p>
        </div>
      ) : (
        <div className={cn(surface, "mt-6 overflow-hidden")}>
          <div className="hidden md:block">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-white/[0.08] text-[11px] font-medium uppercase tracking-wider text-mist">
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    {counterpartyHeader}
                  </th>
                  <th scope="col" className="px-4 py-3.5 font-medium">
                    Balíček
                  </th>
                  <th scope="col" className="px-4 py-3.5 font-medium">
                    Termín
                  </th>
                  <th scope="col" className="px-4 py-3.5 text-right font-medium">
                    Cena
                  </th>
                  <th scope="col" className="px-4 py-3.5 text-right font-medium">
                    Stav
                  </th>
                  <th scope="col" className="w-12 py-3.5 pr-5 pl-2">
                    <span className="sr-only">Detail</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-sm">
                {orders.map((order) => {
                  const href = dashboardOrderPath(order.id);
                  const counterpartyName =
                    order.viewerRole === "creator"
                      ? order.clientName
                      : order.creatorName;
                  const deadline = orderDeadlineLine(order);
                  const amount = orderShownAmount(order);
                  const showNet =
                    order.viewerRole === "creator" && amount !== order.amountCzk;

                  return (
                    <tr
                      key={order.id}
                      className="group transition-colors hover:bg-white/[0.025]"
                    >
                      <td className="px-5 py-4">
                        <Link
                          href={href}
                          className="inline-flex max-w-[13rem] items-center gap-3 text-zinc-200 hover:text-white"
                        >
                          <UserAvatar
                            initials={initialsOf(counterpartyName)}
                            className="size-8 bg-none bg-white/[0.08] text-[11px] text-white"
                            aria-hidden
                          />
                          <span className="truncate font-medium">
                            {counterpartyName}
                          </span>
                        </Link>
                      </td>
                      <td className="px-4 py-4">
                        <Link
                          href={href}
                          className="block max-w-[18rem] truncate font-display font-semibold text-white transition-colors hover:text-cyan"
                        >
                          {order.title}
                        </Link>
                        <time
                          dateTime={order.createdAt.toISOString()}
                          className="mt-0.5 block text-xs text-mist"
                        >
                          Objednáno {formatOrderDate(order.createdAt)}
                        </time>
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap text-xs">
                        {deadline ? (
                          <span className="font-medium text-cyan">
                            {deadline}
                          </span>
                        ) : (
                          <span className="text-mist">
                            {formatOrderDate(order.createdAt)}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-4 text-right whitespace-nowrap">
                        <span className="font-display font-semibold tabular-nums text-white">
                          {formatCzk(amount)}
                        </span>
                        {showNet ? (
                          <span className="block text-[11px] text-mist">
                            po provizi
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-4 text-right whitespace-nowrap">
                        <OrderStatusBadge status={order.status} />
                      </td>
                      <td className="py-4 pr-5 pl-2 text-right whitespace-nowrap">
                        <Link
                          href={href}
                          aria-label={`Otevřít zakázku ${order.title}`}
                          className="inline-flex size-8 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-mist transition-colors hover:border-transparent hover:bg-cyan hover:text-void group-hover:border-transparent group-hover:bg-cyan group-hover:text-void"
                        >
                          <ChevronRight className="size-4" aria-hidden />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <ul className="divide-y divide-white/[0.06] md:hidden">
            {orders.map((order) => {
              const href = dashboardOrderPath(order.id);
              const counterpartyName =
                order.viewerRole === "creator"
                  ? order.clientName
                  : order.creatorName;
              const deadline = orderDeadlineLine(order);
              const amount = orderShownAmount(order);

              return (
                <li key={order.id}>
                  <Link
                    href={href}
                    className="block space-y-2.5 px-4 py-4 transition-colors hover:bg-white/[0.025]"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <span className="min-w-0 flex-1 line-clamp-2 [overflow-wrap:anywhere] font-display text-sm font-semibold text-white">
                        {order.title}
                      </span>
                      <div className="flex shrink-0 items-center gap-2">
                        <OrderStatusBadge status={order.status} />
                        <ChevronRight className="size-4 text-mist" aria-hidden />
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className="inline-flex min-w-0 items-center gap-2 text-mist">
                        <UserAvatar
                          initials={initialsOf(counterpartyName)}
                          className="size-6 bg-none bg-white/[0.08] text-[10px] text-white"
                          aria-hidden
                        />
                        <span className="truncate text-zinc-200">
                          {counterpartyName}
                        </span>
                      </span>
                      <span className="shrink-0 font-display text-sm font-semibold tabular-nums text-white">
                        {formatCzk(amount)}
                      </span>
                    </div>
                    {deadline ? (
                      <p className="text-xs font-medium text-cyan">{deadline}</p>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
