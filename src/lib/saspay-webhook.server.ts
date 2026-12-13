import { supabaseAdmin } from '@/integrations/supabase/client.server';
import {
  SASPAY_API_BASE_URL,
  amountCoversOrder,
  classifyStatus,
  isSafeRemoteId,
  isUuid,
  verifyWebhookSignature,
} from '@/lib/saspay';

const CURRENCY = 'XOF'; // franc CFA (BCEAO)

const noStore = { 'Cache-Control': 'no-store' };
const reply = (status: number, message: string) => Response.json({ message }, { status, headers: noStore });

/**
 * Reçoit les webhooks SasPay.
 * 1. Vérifie la signature (secret SASPAY_WEBHOOK_SECRET) : sinon 401.
 * 2. Ne fait JAMAIS confiance au contenu du message : il relit la transaction chez SasPay avec la clé API
 *    (SASPAY_API_KEY) et c'est cette réponse qui décide.
 * 3. Vérifie que le montant et la devise correspondent à la commande avant de la marquer « paid ».
 * 4. Ne rétrograde jamais une commande déjà « paid » (les webhooks peuvent arriver en double ou dans le désordre).
 */
export async function handleSaspayWebhook(request: Request): Promise<Response> {
  const secret = process.env['SASPAY_WEBHOOK_SECRET'];
  const apiKey = process.env['SASPAY_API_KEY'];
  if (!secret || !apiKey) {
    console.error('[saspay] SASPAY_WEBHOOK_SECRET ou SASPAY_API_KEY manquant.');
    return reply(500, 'Paiement non configuré');
  }

  const rawBody = await request.text();
  if (!rawBody || rawBody.length > 100_000) return reply(400, 'Requête invalide');

  const valid = await verifyWebhookSignature({
    secret,
    signature: request.headers.get('x-webhook-signature'),
    timestamp: request.headers.get('x-webhook-timestamp'),
    rawBody,
  });
  if (!valid) {
    console.warn('[saspay] webhook refusé : signature ou horodatage invalide');
    return reply(401, 'Signature invalide');
  }

  let event = '';
  let transactionId: unknown;
  try {
    const parsed = JSON.parse(rawBody) as { event?: unknown; data?: { id?: unknown } };
    event = typeof parsed.event === 'string' ? parsed.event : '';
    transactionId = parsed.data?.id;
  } catch {
    return reply(400, 'JSON invalide');
  }

  // Les autres types d'événements ne nous concernent pas : on répond 200 pour qu'ils ne soient pas renvoyés.
  if (!event.startsWith('transaction.')) return reply(200, 'Ignoré');
  if (!isSafeRemoteId(transactionId)) return reply(400, 'Identifiant de transaction invalide');

  // Relecture de la transaction chez SasPay (source de vérité).
  let tx: Record<string, unknown>;
  try {
    const res = await fetch(`${SASPAY_API_BASE_URL}/transactions/${encodeURIComponent(transactionId)}/`, {
      headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
    });
    if (!res.ok) {
      console.error(`[saspay] lecture de la transaction impossible (HTTP ${res.status})`);
      return reply(502, 'Transaction illisible, réessayer plus tard');
    }
    const json = (await res.json()) as { data?: unknown };
    const data = json && typeof json === 'object' && 'data' in json ? json.data : json;
    if (!data || typeof data !== 'object') return reply(502, 'Réponse SasPay invalide');
    tx = data as Record<string, unknown>;
  } catch (err) {
    console.error('[saspay] erreur réseau vers SasPay', err);
    return reply(502, 'SasPay injoignable, réessayer plus tard');
  }

  const metadata = (tx['metadata'] ?? {}) as Record<string, unknown>;
  const orderId = metadata['order_id'];
  if (!isUuid(orderId)) return reply(200, 'Transaction sans commande Ankasugu'); // pas la nôtre

  const { data: order, error: orderError } = await supabaseAdmin
    .from('orders')
    .select('id, total_amount, payment_status, status')
    .eq('id', orderId)
    .maybeSingle();
  if (orderError) {
    console.error('[saspay] lecture de la commande impossible', orderError.message);
    return reply(500, 'Erreur serveur');
  }
  if (!order) return reply(200, 'Commande introuvable');
  if (order.payment_status === 'paid') return reply(200, 'Déjà payée'); // webhook en double : rien à faire

  const outcome = classifyStatus(tx['status']);

  if (outcome === 'paid') {
    const currencyOk = tx['currency'] === undefined || String(tx['currency']).toUpperCase() === CURRENCY;
    const amountOk = amountCoversOrder(tx['amount'], order.total_amount);
    if (!currencyOk || !amountOk) {
      // Paiement reçu mais montant/devise inattendus : on ne valide pas, un administrateur doit vérifier.
      console.warn(`[saspay] commande ${order.id} : montant ou devise inattendu, mise en vérification`);
      await supabaseAdmin.from('orders').update({ payment_status: 'review' }).eq('id', order.id).neq('payment_status', 'paid');
      return reply(200, 'À vérifier');
    }
    const { error } = await supabaseAdmin
      .from('orders')
      .update({ payment_status: 'paid', ...(order.status === 'pending' ? { status: 'confirmed' as const } : {}) })
      .eq('id', order.id)
      .neq('payment_status', 'paid');
    if (error) {
      console.error('[saspay] mise à jour « payée » impossible', error.message);
      return reply(500, 'Erreur serveur');
    }
    return reply(200, 'Payée');
  }

  const { error } = await supabaseAdmin
    .from('orders')
    .update({ payment_status: outcome })
    .eq('id', order.id)
    .neq('payment_status', 'paid');
  if (error) {
    console.error('[saspay] mise à jour du statut impossible', error.message);
    return reply(500, 'Erreur serveur');
  }
  return reply(200, outcome === 'failed' ? 'Échec enregistré' : 'En attente');
}
