import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cardPaymentsReady, verifyStripeSignature } from './stripe.server.ts';

test('aucun encaissement avant activation explicite et confirmation configurée', () => {
  const prior = process.env['STRIPE_PAYMENTS_ENABLED'];
  try {
    delete process.env['STRIPE_PAYMENTS_ENABLED'];
    assert.equal(cardPaymentsReady(), false);
  } finally {
    if (prior !== undefined) process.env['STRIPE_PAYMENTS_ENABLED'] = prior;
  }
});

test('refuse une confirmation de paiement sans signature authentique', async () => {
  assert.equal(await verifyStripeSignature('{}', '', 'test-only'), false);
  assert.equal(await verifyStripeSignature('{}', 't=NaN,v1=invalid', 'test-only'), false);
  assert.equal(await verifyStripeSignature('{}', 't=0,v1=invalid', 'test-only'), false);
});

test('une signature valide ne valide pas un montant ou un contenu modifié', async () => {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const body = '{"amount":2500}';
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('test-only'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const digest = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${timestamp}.${body}`));
  const signature = [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
  const header = `t=${timestamp},v1=${signature}`;
  assert.equal(await verifyStripeSignature(body, header, 'test-only'), true);
  assert.equal(await verifyStripeSignature('{"amount":1}', header, 'test-only'), false);
});
