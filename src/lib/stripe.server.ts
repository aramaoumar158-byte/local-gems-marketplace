// Server-only Stripe helpers. The secret key is read from the environment at call
// time and never leaves the server.
const API = "https://api.stripe.com/v1";

/**
 * Only two slots are accepted, never STRIPE_LIVE_API_KEY: that legacy name holds the
 * owner's SasPay key and must never be sent to Stripe.
 * - STRIPE_SECRET_KEY: the Stripe account secret key.
 * - STRIPE_TEST_API_KEY: test-only slot, ignored unless the value is an sk_test_ key,
 *   so a live key pasted there by mistake cannot charge a real card.
 */
function secretKey(): string | null {
  const key = process.env["STRIPE_SECRET_KEY"];
  if (key) return key;
  const testKey = process.env["STRIPE_TEST_API_KEY"];
  return testKey?.startsWith("sk_test_") ? testKey : null;
}

export function cardPaymentsReady(): boolean {
  return process.env["STRIPE_PAYMENTS_ENABLED"] === "true"
    && Boolean(secretKey() && process.env["STRIPE_WEBHOOK_SECRET"]);
}

/** Nature de la clé utilisée, sans jamais exposer sa valeur. */
export function stripeKeyMode(): "none" | "test" | "live" {
  const key = secretKey();
  if (!key) return "none";
  return key.startsWith("sk_test_") ? "test" : "live";
}

function requireSecretKey(): string {
  const key = secretKey();
  if (!key) throw new Error("Stripe key not configured");
  return key;
}

export async function createCardCheckout(input: {
  orderId: string;
  reference: string;
  amountXof: number;
  origin: string;
}): Promise<string> {
  if (!cardPaymentsReady()) throw new Error("Les paiements par carte ne sont pas encore activés.");
  const body = new URLSearchParams({
    mode: "payment",
    "line_items[0][quantity]": "1",
    // XOF is a zero-decimal currency in Stripe: the amount is in whole francs.
    "line_items[0][price_data][currency]": "xof",
    "line_items[0][price_data][unit_amount]": String(Math.round(input.amountXof)),
    "line_items[0][price_data][product_data][name]": `Commande ${input.reference} — ANW KA SUKU`,
    "payment_method_types[0]": "card",
    client_reference_id: input.orderId,
    "metadata[order_id]": input.orderId,
    "payment_intent_data[metadata][order_id]": input.orderId,
    success_url: `${input.origin}/client/commandes?paiement=ok`,
    cancel_url: `${input.origin}/client/commandes?paiement=annule`,
  });
  const res = await fetch(`${API}/checkout/sessions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${requireSecretKey()}`,
      "Content-Type": "application/x-www-form-urlencoded",
      "Idempotency-Key": `checkout-${input.orderId}-${Math.floor(Date.now() / 600000)}`,
    },
    body,
  });
  const json = (await res.json()) as { url?: string; error?: { message?: string } };
  if (!res.ok || !json.url) {
    console.error("[stripe] checkout failed", res.status);
    throw new Error("Le paiement par carte est momentanément indisponible.");
  }
  return json.url;
}

function hex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Verifies a Stripe-Signature header against the raw body (5 min tolerance). */
export async function verifyStripeSignature(rawBody: string, header: string, secret: string): Promise<boolean> {
  const parts = Object.fromEntries(
    header.split(",").map((p) => p.split("=") as [string, string]).filter((p) => p.length === 2),
  );
  const t = parts["t"];
  const signatures = header.split(",").filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  if (!t || !/^\d+$/.test(t) || !signatures.length || !Number.isFinite(Number(t))) return false;
  if (Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const expected = hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${rawBody}`)));
  return signatures.some((s) => s.length === expected.length && timingSafe(s, expected));
}

function timingSafe(a: string, b: string): boolean {
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
