/**
 * Alias pro Stripe CLI (viz `.env.example` — STRIPE_WEBHOOK_SECRET z výstupu listen).
 * Produkční endpoint zůstává `/api/stripe/webhook`.
 */
import { handleStripeWebhook } from "@/lib/stripe/webhook-handler";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return handleStripeWebhook(request);
}
