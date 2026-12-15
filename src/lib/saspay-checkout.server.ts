// Création d'une session de paiement SasPay (Mobile Money / carte). Module serveur uniquement :
// la clé API est lue dans l'environnement au moment de l'appel et ne quitte jamais le serveur.
// Requête et réponse calquées sur le plugin officiel SasPay pour WooCommerce.
import { SASPAY_API_BASE_URL } from './saspay.ts';

/**
 * Les clés fournies par le propriétaire sont des clés de test : une clé réelle (sk_live_)
 * est refusée tant que SASPAY_ALLOW_LIVE n'est pas explicitement à 'true'.
 */
export function saspayKeyAllowed(key: string | undefined): boolean {
  if (!key) return false;
  return key.startsWith('sk_test_') || process.env['SASPAY_ALLOW_LIVE'] === 'true';
}

/** Nature de la clé utilisée, sans jamais exposer sa valeur. */
export function saspayKeyMode(): 'none' | 'test' | 'live' {
  const key = process.env['SASPAY_API_KEY'];
  if (!key) return 'none';
  return key.startsWith('sk_test_') ? 'test' : 'live';
}

/** Aucun encaissement tant que l'activation n'est pas explicite ET que les deux secrets sont présents. */
export function saspayPaymentsReady(): boolean {
  return process.env['SASPAY_PAYMENTS_ENABLED'] === 'true'
    && Boolean(process.env['SASPAY_WEBHOOK_SECRET'])
    && saspayKeyAllowed(process.env['SASPAY_API_KEY']);
}

// Clé d'idempotence : la même commande dans la même fenêtre de 10 minutes réutilise la même session,
// ce qui évite de créer deux paiements si le client clique deux fois.
async function idempotencyKey(orderId: string, body: string): Promise<string> {
  const bucket = Math.floor(Date.now() / 600_000);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${orderId}|${bucket}|${body}`));
  const h = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

export async function createSaspayCheckout(input: {
  orderId: string;
  reference: string;
  amountXof: number;
  origin: string;
  customerName?: string | null;
  customerEmail?: string | null;
  customerPhone?: string | null;
}): Promise<string> {
  if (!saspayPaymentsReady()) throw new Error('Les paiements Mobile Money ne sont pas encore activés.');
  const apiKey = process.env['SASPAY_API_KEY'] as string; // présent : saspayPaymentsReady() l'a vérifié

  const payload: Record<string, unknown> = {
    amount: String(Math.round(input.amountXof)), // FCFA : nombre entier
    currency: 'XOF',
    description: `Commande ${input.reference} — ANW KA SUKU`,
    return_url: `${input.origin}/client/commandes?paiement=retour`,
    // order_id est la clé que le webhook utilise pour retrouver la commande.
    metadata: { order_id: input.orderId, reference: input.reference, via: 'anw_ka_suku' },
    country: 'ML',
  };
  if (input.customerName) payload['customer_name'] = input.customerName;
  if (input.customerEmail) payload['customer_email'] = input.customerEmail;
  if (input.customerPhone) payload['customer_phone'] = input.customerPhone;

  const body = JSON.stringify(payload);
  const res = await fetch(`${SASPAY_API_BASE_URL}/checkout-sessions/`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'Idempotency-Key': await idempotencyKey(input.orderId, body),
    },
    body,
  });

  // Enveloppe SasPay : { success, data: {...}, code } en succès, { success:false, error } en échec.
  const json = (await res.json().catch(() => ({}))) as { data?: { checkout_url?: unknown } };
  const url = json?.data?.checkout_url;
  if (!res.ok || typeof url !== 'string' || !/^https:\/\//i.test(url)) {
    console.error('[saspay] création de la session impossible, HTTP', res.status);
    throw new Error('Le paiement Mobile Money est momentanément indisponible.');
  }
  return url;
}
