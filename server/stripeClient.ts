import Stripe from "stripe";

// Stripe is configured purely from server environment variables:
//   STRIPE_SECRET_KEY, STRIPE_PUBLISHABLE_KEY, STRIPE_WEBHOOK_SECRET
// When they are absent, payments are disabled (labelled as such in the UI/API)
// and the rest of the app runs normally. No Replit connector is used.

export function isStripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}

export async function getUncachableStripeClient(): Promise<Stripe> {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) {
    throw new Error("Stripe is not configured (STRIPE_SECRET_KEY missing)");
  }
  return new Stripe(secretKey);
}

export async function getStripePublishableKey(): Promise<string> {
  const key = process.env.STRIPE_PUBLISHABLE_KEY;
  if (!key) throw new Error("Stripe is not configured (STRIPE_PUBLISHABLE_KEY missing)");
  return key;
}

export async function getStripeSecretKey(): Promise<string> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("Stripe is not configured (STRIPE_SECRET_KEY missing)");
  return key;
}

let cachedWebhookSecret: string | null = null;
export function setWebhookSecret(secret: string) {
  cachedWebhookSecret = secret;
}
export function getWebhookSecret(): string | null {
  return cachedWebhookSecret || process.env.STRIPE_WEBHOOK_SECRET || null;
}

let stripeReady = false;
export function setStripeReady(ready: boolean) {
  stripeReady = ready;
}
export function isStripeReady(): boolean {
  return stripeReady && isStripeConfigured();
}
