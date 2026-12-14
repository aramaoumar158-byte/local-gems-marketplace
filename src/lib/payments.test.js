import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cardPaymentsReady, createCardCheckout, verifyStripeSignature } from './stripe.server.ts';

test('la clé SasPay ne peut pas être envoyée à Stripe, même si Stripe est activé', async () => {
  const names = ['STRIPE_PAYMENTS_ENABLED', 'STRIPE_LIVE_API_KEY', 'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'STRIPE_TEST_API_KEY'];
  const prior = Object.fromEntries(names.map(name => [name, process.env[name]]));
  const originalFetch = globalThis.fetch;
  let calls = 0;
  try {
    process.env['STRIPE_PAYMENTS_ENABLED'] = 'true';
    process.env['STRIPE_LIVE_API_KEY'] = 'saspay-test-only';
    process.env['STRIPE_WEBHOOK_SECRET'] = 'test-only';
    delete process.env['STRIPE_SECRET_KEY'];
    delete process.env['STRIPE_TEST_API_KEY'];
    globalThis.fetch = async () => { calls++; throw new Error('Unexpected request'); };
    assert.equal(cardPaymentsReady(), false);
    await assert.rejects(createCardCheckout({ orderId: 'test', reference: 'test', amountXof: 2500, origin: 'https://example.com' }), /pas encore activés/);
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
    for (const name of names) {
      if (prior[name] === undefined) delete process.env[name];
      else process.env[name] = prior[name];
    }
  }
});

test('aucun encaissement avant activation explicite et confirmation configurée', () => {
  const prior = process.env['STRIPE_PAYMENTS_ENABLED'];
  try {
    delete process.env['STRIPE_PAYMENTS_ENABLED'];
    assert.equal(cardPaymentsReady(), false);
  } finally {
    if (prior !== undefined) process.env['STRIPE_PAYMENTS_ENABLED'] = prior;
  }
});

test('la clé de test Stripe est acceptée, une clé réelle dans ce slot est refusée', async () => {
  const names = ['STRIPE_PAYMENTS_ENABLED', 'STRIPE_SECRET_KEY', 'STRIPE_TEST_API_KEY', 'STRIPE_WEBHOOK_SECRET'];
  const prior = Object.fromEntries(names.map(name => [name, process.env[name]]));
  try {
    process.env['STRIPE_PAYMENTS_ENABLED'] = 'true';
    process.env['STRIPE_WEBHOOK_SECRET'] = 'test-only';
    delete process.env['STRIPE_SECRET_KEY'];
    process.env['STRIPE_TEST_API_KEY'] = 'sk_test_123';
    assert.equal(cardPaymentsReady(), true);
    process.env['STRIPE_TEST_API_KEY'] = 'sk_live_123';
    assert.equal(cardPaymentsReady(), false);
    process.env['STRIPE_TEST_API_KEY'] = 'sk_test_123';
    // La vraie clé du compte reste prioritaire sur le slot de test.
    process.env['STRIPE_SECRET_KEY'] = 'sk_live_compte';
    assert.equal(cardPaymentsReady(), true);
  } finally {
    for (const name of names) {
      if (prior[name] === undefined) delete process.env[name];
      else process.env[name] = prior[name];
    }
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
