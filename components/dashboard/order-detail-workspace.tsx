import type { ReactNode } from "react";
import { Check, Paperclip } from "lucide-react";

import { ExpandableBrief } from "@/components/dashboard/expandable-brief";
import { OrderControls } from "@/components/dashboard/order-controls";
import { OrderCountdown } from "@/components/dashboard/order-countdown";
import { OrderDeliverableCard } from "@/components/dashboard/order-deliverable-card";
import { OrderStatusBadge } from "@/components/dashboard/order-status-badge";
import { OrderWorkspaceTabs } from "@/components/dashboard/order-workspace-tabs";
import {
  orderStatusLabel,
  type MarketplaceOrderStatus,
} from "@/lib/dashboard/marketplace-order";
import type { DashboardOrderListItem } from "@/lib/dashboard/orders-server";
import {
  formatCzk,
  formatOrderDate,
  orderDeadlineLine,
  orderShownAmount,
} from "@/lib/dashboard/order-view";
import { surface } from "@/lib/ui-surfaces";
import { cn } from "@/lib/utils";

type StepState = "done" | "current" | "upcoming";

type TrackStep = {
  label: string;
  state: StepState;
};

function buildOrderSteps(status: MarketplaceOrderStatus): TrackStep[] {
  if (status === "cancelled" || status === "refunded" || status === "disputed") {
    return [
      { label: "Objednáno", state: "done" },
      { label: orderStatusLabel(status), state: "current" },
    ];
  }

  const stageIndex: Record<
    Exclude<MarketplaceOrderStatus, "cancelled" | "refunded" | "disputed">,
    number
  > = {
    pending_payment: 0,
    awaiting_acceptance: 1,
    in_progress: 2,
    revision_requested: 2,
    delivered: 3,
    payout_pending: 4,
    completed: 5,
  };

  const current = stageIndex[status];
  const labels = [
    "Objednáno",
    "Přijato tvůrcem",
    "Tvorba výstupu",
    "Ke schválení",
    "Dokončeno",
  ];

  return labels.map((label, index) => {
    if (current > index) return { label, state: "done" };
    if (current === index) return { label, state: "current" };
    return { label, state: "upcoming" };
  });
}

function hasViewerAction(order: DashboardOrderListItem) {
  const creator = order.viewerRole === "creator";
  return (
    (creator &&
      (order.status === "awaiting_acceptance" ||
        order.status === "in_progress" ||
        order.status === "revision_requested")) ||
    (!creator &&
      (order.status === "pending_payment" || order.status === "delivered"))
  );
}

function countdownSpec(
  order: DashboardOrderListItem,
): { label: string; targetIso: string } | null {
  if (order.status === "awaiting_acceptance" && order.acceptBy) {
    return {
      label: "Čas na přijetí",
      targetIso: order.acceptBy.toISOString(),
    };
  }
  if (
    (order.status === "in_progress" || order.status === "revision_requested") &&
    order.deliveryDueAt
  ) {
    return {
      label: "Čas na odevzdání",
      targetIso: order.deliveryDueAt.toISOString(),
    };
  }
  if (order.status === "delivered" && order.reviewDueAt) {
    return {
      label: "Čas na schválení",
      targetIso: order.reviewDueAt.toISOString(),
    };
  }
  return null;
}

function SummaryRow({
  label,
  value,
  accent,
}: {
  label: string;
  value: ReactNode;
  accent?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 text-sm">
      <dt className="shrink-0 text-mist">{label}</dt>
      <dd
        className={cn(
          "min-w-0 [overflow-wrap:anywhere] text-right font-medium",
          accent ? "text-cyan" : "text-white",
        )}
      >
        {value}
      </dd>
    </div>
  );
}

type OrderDetailWorkspaceProps = {
  order: DashboardOrderListItem;
  messagesCount: number;
  messagesContent: ReactNode;
};

export function OrderDetailWorkspace({
  order,
  messagesCount,
  messagesContent,
}: OrderDetailWorkspaceProps) {
  const deadline = orderDeadlineLine(order);
  const amount = orderShownAmount(order);
  const steps = buildOrderSteps(order.status);
  const showActionCard = hasViewerAction(order);
  const countdown = countdownSpec(order);
  const hasDeliverableContent =
    Boolean(order.deliverableUrl) || order.deliverableAttachments.length > 0;
  const showDeliverable =
    hasDeliverableContent && order.status !== "in_progress";
  const deliverableAttention =
    (order.viewerRole === "client" && order.status === "delivered") ||
    (order.viewerRole === "creator" && order.status === "revision_requested");

  const counterpartyRole =
    order.viewerRole === "creator" ? "Zákazník" : "Tvůrce";
  const counterpartyName =
    order.viewerRole === "creator" ? order.clientName : order.creatorName;
  const amountLabel =
    order.viewerRole === "creator" && amount !== order.amountCzk
      ? "Výplata po provizi"
      : "Celková cena";

  const deliveryNumber =
    order.status === "revision_requested"
      ? Math.max(1, order.revisionCount)
      : order.revisionCount + 1;

  const briefCard = (
    <section className={cn(surface, "space-y-4 px-5 py-5 md:px-6")}>
      {order.brief ? (
        <ExpandableBrief text={order.brief} />
      ) : (
        <p className="text-sm text-mist">Bez zadání.</p>
      )}

      {order.briefAttachments.length > 0 ? (
        <div className="space-y-2 border-t border-white/[0.06] pt-4">
          <p className="text-xs font-medium text-mist">Přílohy</p>
          <ul className="flex flex-wrap gap-2">
            {order.briefAttachments.map((file) => (
              <li key={file.url} className="max-w-full">
                <a
                  href={file.url}
                  download={file.name}
                  className="inline-flex max-w-full items-center gap-1.5 rounded-sm border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-xs text-cyan transition-colors hover:border-cyan/25 hover:bg-cyan/5"
                >
                  <Paperclip className="size-3 shrink-0" aria-hidden />
                  <span className="truncate">{file.name}</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );

  const deliverableCard = showDeliverable ? (
    <OrderDeliverableCard order={order} deliveryNumber={deliveryNumber} />
  ) : undefined;

  const sidebar = (
    <aside className="space-y-2 lg:sticky lg:top-6">
      {showActionCard || countdown ? (
        <section className={cn(surface, "space-y-3.5 p-5")}>
          {countdown ? (
            <OrderCountdown
              label={countdown.label}
              targetIso={countdown.targetIso}
            />
          ) : (
            <h2 className="font-display text-sm font-semibold text-white">
              Další krok
            </h2>
          )}

          {order.viewerRole === "creator" &&
          order.status === "revision_requested" &&
          order.revisionNote ? (
            <div className="rounded-lg border border-cyan/25 bg-cyan/[0.06] px-3 py-2.5">
              <p className="text-[11px] font-semibold text-cyan">
                Požadavek na úpravu #{order.revisionCount}
              </p>
              <p className="mt-1 line-clamp-3 [overflow-wrap:anywhere] text-xs leading-relaxed text-zinc-200">
                {order.revisionNote}
              </p>
            </div>
          ) : null}

          {showActionCard ? <OrderControls order={order} layout="stacked" /> : null}
        </section>
      ) : null}

      <section className={cn(surface, "p-5")}>
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] pb-3.5">
          <h2 className="font-display text-sm font-semibold text-white">
            Souhrn zakázky
          </h2>
          <OrderStatusBadge status={order.status} />
        </div>

        <dl className="mt-4 space-y-2.5">
          <SummaryRow label={counterpartyRole} value={counterpartyName} />
          <SummaryRow
            label="Objednáno"
            value={
              <time dateTime={order.createdAt.toISOString()}>
                {formatOrderDate(order.createdAt)}
              </time>
            }
          />
          {deadline ? (
            <SummaryRow label="Termín" value={deadline} accent />
          ) : null}
          <SummaryRow
            label="Doručení"
            value={`do ${order.deliveryDays} ${
              order.deliveryDays === 1 ? "dne" : "dní"
            }`}
          />
          <SummaryRow
            label="Úpravy"
            value={`${order.revisionCount}/${order.revisionsAllowed}`}
          />
        </dl>

        <div className="mt-4 flex items-baseline justify-between gap-3 border-t border-white/[0.06] pt-3.5">
          <span className="text-xs font-medium text-mist">{amountLabel}</span>
          <span className="font-display text-xl font-semibold tabular-nums text-white">
            {formatCzk(amount)}
          </span>
        </div>
      </section>

      <section className={cn(surface, "p-5")}>
        <h2 className="font-display text-sm font-semibold text-white">
          Průběh zakázky
        </h2>
        <ol className="mt-4 space-y-3">
          {steps.map((step, index) => {
            const isLast = index === steps.length - 1;
            return (
              <li key={step.label} className="relative flex items-start gap-3">
                {!isLast ? (
                  <span
                    aria-hidden
                    className={cn(
                      "absolute top-5 left-[9px] h-[calc(100%-4px)] w-px",
                      step.state === "done" ? "bg-cyan/40" : "bg-white/[0.08]",
                    )}
                  />
                ) : null}
                <span
                  aria-hidden
                  className={cn(
                    "relative mt-0.5 flex size-[19px] shrink-0 items-center justify-center rounded-full border",
                    step.state === "done" && "border-cyan bg-cyan text-void",
                    step.state === "current" &&
                      "border-cyan bg-cyan/15 text-cyan",
                    step.state === "upcoming" &&
                      "border-white/[0.14] bg-void text-mist",
                  )}
                >
                  {step.state === "done" ? (
                    <Check className="size-3 stroke-[2.5]" />
                  ) : (
                    <span
                      className={cn(
                        "size-1.5 rounded-full",
                        step.state === "current"
                          ? "bg-cyan"
                          : "bg-white/[0.25]",
                      )}
                    />
                  )}
                </span>
                <span
                  className={cn(
                    "text-sm leading-snug",
                    step.state === "done" && "text-zinc-200",
                    step.state === "current" && "font-medium text-white",
                    step.state === "upcoming" && "text-mist/70",
                  )}
                >
                  {step.label}
                </span>
              </li>
            );
          })}
        </ol>
      </section>
    </aside>
  );

  return (
    <OrderWorkspaceTabs
      messagesCount={messagesCount}
      messagesContent={messagesContent}
      briefContent={briefCard}
      deliverableContent={deliverableCard}
      deliverableAttention={deliverableAttention}
      sidebar={sidebar}
    />
  );
}
