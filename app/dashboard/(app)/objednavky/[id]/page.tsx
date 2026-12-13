import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { OrderDetailWorkspace } from "@/components/dashboard/order-detail-workspace";
import { OrderMessages } from "@/components/dashboard/order-messages";
import { dashboardOrderPath, dashboardPath } from "@/lib/dashboard-routes";
import { getOrderForUser } from "@/lib/dashboard/orders-server";
import { requireDashboard } from "@/lib/dashboard/require-dashboard";
import { refreshClientOrdersFromStripe } from "@/lib/orders/lifecycle";
import {
  listMessagesForKnownOrder,
  ORDER_MESSAGE_MAX_LENGTH,
} from "@/lib/orders/messages-server";

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ platba?: string; session_id?: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const { profile } = await requireDashboard(dashboardOrderPath(id));
  const order = await getOrderForUser(id, profile.userId);
  return { title: order?.title ?? "Zakázka" };
}

export default async function DashboardOrderDetailPage({
  params,
  searchParams,
}: PageProps) {
  const { id } = await params;
  const { platba, session_id } = await searchParams;
  const callbackPath = dashboardOrderPath(id);
  const { profile, session } = await requireDashboard(callbackPath);

  if (profile.role !== "creator") {
    await refreshClientOrdersFromStripe(session.user.id, session_id);
  }

  const order = await getOrderForUser(id, profile.userId);
  if (!order) {
    notFound();
  }

  const messages = await listMessagesForKnownOrder(order, profile.userId);
  const currentUserName =
    order.viewerRole === "creator" ? order.creatorName : order.clientName;

  const notice =
    platba === "ok"
      ? "Platba proběhla."
      : platba === "zruseno"
        ? "Platba neproběhla."
        : null;

  return (
    <DashboardShell title={order.title}>
      <Link
        href={dashboardPath("objednavky")}
        className="mb-5 inline-flex items-center gap-1.5 text-sm text-mist transition-colors hover:text-cyan"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Zpět na objednávky
      </Link>
      {notice ? <p className="mb-5 text-sm text-zinc-200">{notice}</p> : null}
      <OrderDetailWorkspace
        order={order}
        messagesCount={messages.length}
        messagesContent={
          <OrderMessages
            orderId={order.id}
            messages={messages}
            currentUserName={currentUserName}
            maxLength={ORDER_MESSAGE_MAX_LENGTH}
          />
        }
      />
    </DashboardShell>
  );
}