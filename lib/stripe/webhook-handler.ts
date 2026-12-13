import "server-only";

import { NextResponse } from "next/server";
import type Stripe from "stripe";

import {
  applySubscriptionState,
  syncSubscriptionCheckoutSession,
} from "@/lib/billing/subscription-sync";
import { applyPaidCheckoutSession } from "@/lib/orders/lifecycle";
import { getStripe } from "@/lib/stripe";

function webhookSigningSecrets(): string[] {
  const fromList = (process.env.STRIPE_WEBHOOK_SECRETS ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  const primary = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  const local = process.env.STRIPE_WEBHOOK_SECRET_LOCAL?.trim();
  return [...new Set([...(primary ? [primary] : []), ...fromList, ...(local ? [local] : [])])];
}

function constructWebhookEvent(
  stripe: NonNullable<ReturnType<typeof getStripe>>,
  payload: string,
  signature: string,
): Stripe.Event | null {
  for (const secret of webhookSigningSecrets()) {
    try {
      return stripe.webhooks.constructEvent(payload, signature, secret);
    } catch {
      // try next secret (např. CLI whsec vs. Dashboard endpoint)
    }
  }
  return null;
}

export async function handleStripeWebhook(request: Request) {
  const stripe = getStripe();
  const secrets = webhookSigningSecrets();
  if (!stripe || secrets.length === 0) {
    return NextResponse.json({ error: "Stripe není nastavené." }, { status: 500 });
  }

  const signature = request.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ error: "Chybí podpis." }, { status: 400 });
  }

  const payload = await request.text();
  const event = constructWebhookEvent(stripe, payload, signature);
  if (!event) {
    if (process.env.NODE_ENV === "development") {
      console.error(
        "[stripe] webhook: neplatný podpis — nastav STRIPE_WEBHOOK_SECRET na whsec_ z `stripe listen`, restartuj dev server",
      );
    }
    return NextResponse.json({ error: "Neplatný podpis." }, { status: 400 });
  }

  if (
    event.type === "checkout.session.completed" ||
    event.type === "checkout.session.async_payment_succeeded"
  ) {
    const session = event.data.object as Stripe.Checkout.Session;
    if (session.mode === "subscription") {
      await syncSubscriptionCheckoutSession(session);
    } else {
      await applyPaidCheckoutSession(session);
    }
  }

  if (
    event.type === "customer.subscription.created" ||
    event.type === "customer.subscription.updated" ||
    event.type === "customer.subscription.deleted"
  ) {
    await applySubscriptionState(event.data.object as Stripe.Subscription);
  }

  if (event.type === "invoice.paid" || event.type === "invoice.payment_failed") {
    const invoice = event.data.object as Stripe.Invoice & {
      subscription?: string | Stripe.Subscription | null;
    };
    const subscriptionRef = invoice.subscription;
    const subscriptionId =
      typeof subscriptionRef === "string"
        ? subscriptionRef
        : subscriptionRef?.id;
    const stripeClient = getStripe();
    if (stripeClient && subscriptionId) {
      const subscription =
        await stripeClient.subscriptions.retrieve(subscriptionId);
      await applySubscriptionState(subscription);
    }
  }

  return NextResponse.json({ received: true });
}
