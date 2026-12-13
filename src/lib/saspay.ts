// Fonctions pures pour les webhooks SasPay (aucun accès réseau ni base de données : faciles à tester).
// Format de signature tiré du plugin officiel SasPay pour WooCommerce :
//   en-têtes  X-Webhook-Signature (hexadécimal) et X-Webhook-Timestamp (secondes)
//   signature = HMAC-SHA256( secret, `${timestamp}.${corps brut}` ), tolérance de 5 minutes.

export const SASPAY_API_BASE_URL = 'https://api.saspay.me/api/v1';
export const WEBHOOK_TOLERANCE_SECONDS = 300;

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Comparaison en temps constant de deux chaînes de même nature. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function computeSignature(secret: string, timestamp: string, rawBody: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return toHex(await crypto.subtle.sign('HMAC', key, enc.encode(`${timestamp}.${rawBody}`)));
}

/** Vrai seulement si la signature correspond ET si l'horodatage est récent (anti-rejeu). */
export async function verifyWebhookSignature(opts: {
  secret: string;
  signature: string | null;
  timestamp: string | null;
  rawBody: string;
  nowMs?: number;
}): Promise<boolean> {
  const { secret, signature, timestamp, rawBody } = opts;
  if (!secret || !signature || !timestamp || !/^\d{1,12}$/.test(timestamp)) return false;
  const nowSeconds = Math.floor((opts.nowMs ?? Date.now()) / 1000);
  if (Math.abs(nowSeconds - Number(timestamp)) > WEBHOOK_TOLERANCE_SECONDS) return false;
  const expected = await computeSignature(secret, timestamp, rawBody);
  return safeEqual(expected, signature.trim().toLowerCase());
}

export type PaymentOutcome = 'paid' | 'failed' | 'pending';

/** Même liste de statuts que le plugin officiel ; tout statut inconnu reste « en attente » (jamais « payé »). */
export function classifyStatus(status: unknown): PaymentOutcome {
  const s = String(status ?? '').trim().toUpperCase();
  if (['SUCCESS', 'SUCCESSFUL', 'PAID', 'COMPLETED'].includes(s)) return 'paid';
  if (['EXPIRED', 'CANCELLED', 'CANCELED', 'FAILED', 'FAILURE'].includes(s)) return 'failed';
  return 'pending';
}

/** Le montant reçu couvre-t-il la commande ? Calcul en nombre entier de FCFA (pas de décimales). */
export function amountCoversOrder(paid: unknown, orderTotal: unknown): boolean {
  const p = Number(paid);
  const t = Number(orderTotal);
  return Number.isFinite(p) && Number.isFinite(t) && t > 0 && Math.round(p) >= Math.round(t);
}

export const isSafeRemoteId = (id: unknown): id is string =>
  typeof id === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(id);

export const isUuid = (id: unknown): id is string =>
  typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
