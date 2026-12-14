import assert from "node:assert/strict";
import { test } from "node:test";
import { createHmac } from "node:crypto";
import {
  amountCoversOrder,
  classifyStatus,
  isSafeRemoteId,
  isUuid,
  verifyWebhookSignature,
} from "./saspay.ts";

const secret = "secret_de_test";
const body = JSON.stringify({ event: "transaction.completed", data: { id: "tx_123" } });
const now = 1_800_000_000_000;
const ts = String(Math.floor(now / 1000));
const sign = (t, b, s = secret) => createHmac("sha256", s).update(`${t}.${b}`).digest("hex");

test("accepte une signature correcte et récente", async () => {
  assert.equal(await verifyWebhookSignature({ secret, signature: sign(ts, body), timestamp: ts, rawBody: body, nowMs: now }), true);
});

test("refuse une signature faite avec un autre secret", async () => {
  assert.equal(await verifyWebhookSignature({ secret, signature: sign(ts, body, "autre"), timestamp: ts, rawBody: body, nowMs: now }), false);
});

test("refuse un corps modifié", async () => {
  assert.equal(await verifyWebhookSignature({ secret, signature: sign(ts, body), timestamp: ts, rawBody: body + " ", nowMs: now }), false);
});

test("refuse un message trop ancien (rejeu) ou sans en-têtes", async () => {
  const old = String(Math.floor(now / 1000) - 301);
  assert.equal(await verifyWebhookSignature({ secret, signature: sign(old, body), timestamp: old, rawBody: body, nowMs: now }), false);
  assert.equal(await verifyWebhookSignature({ secret, signature: null, timestamp: ts, rawBody: body, nowMs: now }), false);
  assert.equal(await verifyWebhookSignature({ secret, signature: sign(ts, body), timestamp: null, rawBody: body, nowMs: now }), false);
  assert.equal(await verifyWebhookSignature({ secret: "", signature: sign(ts, body, ""), timestamp: ts, rawBody: body, nowMs: now }), false);
});

test("un statut inconnu n'est jamais considéré comme payé", () => {
  assert.equal(classifyStatus("paid"), "paid");
  assert.equal(classifyStatus("COMPLETED"), "paid");
  assert.equal(classifyStatus("expired"), "failed");
  assert.equal(classifyStatus("PENDING"), "pending");
  assert.equal(classifyStatus("quelque_chose"), "pending");
  assert.equal(classifyStatus(undefined), "pending");
});

test("le montant doit couvrir la commande", () => {
  assert.equal(amountCoversOrder("10000", 10000), true);
  assert.equal(amountCoversOrder(10000.4, "10000"), true);
  assert.equal(amountCoversOrder("9999", 10000), false);
  assert.equal(amountCoversOrder(undefined, 10000), false);
  assert.equal(amountCoversOrder("abc", 10000), false);
  assert.equal(amountCoversOrder(10000, 0), false);
});

test("identifiants acceptés", () => {
  assert.equal(isSafeRemoteId("tx_123-A"), true);
  assert.equal(isSafeRemoteId("../etc"), false);
  assert.equal(isUuid("3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b"), true);
  assert.equal(isUuid("12"), false);
});

import { createSaspayCheckout, saspayPaymentsReady } from "./saspay-checkout.server.ts";

async function withEnv(vars, fn) {
  const names = ["SASPAY_PAYMENTS_ENABLED", "SASPAY_API_KEY", "SASPAY_WEBHOOK_SECRET", "SASPAY_ALLOW_LIVE"];
  const prior = Object.fromEntries(names.map((n) => [n, process.env[n]]));
  const originalFetch = globalThis.fetch;
  try {
    for (const n of names) delete process.env[n];
    Object.assign(process.env, vars);
    await fn();
  } finally {
    globalThis.fetch = originalFetch;
    for (const n of names) {
      if (prior[n] === undefined) delete process.env[n];
      else process.env[n] = prior[n];
    }
  }
}

const order = { orderId: "3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b", reference: "CMD-1", amountXof: 10000.4, origin: "https://exemple.test" };

test("aucun paiement SasPay sans activation explicite et sans les deux secrets", async () => {
  await withEnv({ SASPAY_API_KEY: "sk_test_k", SASPAY_WEBHOOK_SECRET: "s" }, async () => {
    assert.equal(saspayPaymentsReady(), false);
  });
  await withEnv({ SASPAY_PAYMENTS_ENABLED: "true", SASPAY_API_KEY: "sk_test_k" }, async () => {
    assert.equal(saspayPaymentsReady(), false);
  });
  await withEnv({ SASPAY_PAYMENTS_ENABLED: "true", SASPAY_API_KEY: "sk_test_k", SASPAY_WEBHOOK_SECRET: "s" }, async () => {
    assert.equal(saspayPaymentsReady(), true);
  });
});

test("une clé réelle SasPay est bloquée sans autorisation explicite, sans aucun appel réseau", async () => {
  await withEnv({ SASPAY_PAYMENTS_ENABLED: "true", SASPAY_API_KEY: "sk_live_x", SASPAY_WEBHOOK_SECRET: "s" }, async () => {
    assert.equal(saspayPaymentsReady(), false);
    let calls = 0;
    globalThis.fetch = async () => { calls++; throw new Error("ne doit pas être appelé"); };
    await assert.rejects(createSaspayCheckout(order), /pas encore activés/);
    assert.equal(calls, 0);
  });
  await withEnv({ SASPAY_PAYMENTS_ENABLED: "true", SASPAY_API_KEY: "sk_live_x", SASPAY_WEBHOOK_SECRET: "s", SASPAY_ALLOW_LIVE: "true" }, async () => {
    assert.equal(saspayPaymentsReady(), true);
  });
});

test("désactivé : aucune requête réseau n'est envoyée", async () => {
  await withEnv({}, async () => {
    let calls = 0;
    globalThis.fetch = async () => { calls++; throw new Error("ne doit pas être appelé"); };
    await assert.rejects(createSaspayCheckout(order), /pas encore activés/);
    assert.equal(calls, 0);
  });
});

test("crée la session avec le bon montant, l'order_id et la clé API", async () => {
  await withEnv({ SASPAY_PAYMENTS_ENABLED: "true", SASPAY_API_KEY: "sk_test_x", SASPAY_WEBHOOK_SECRET: "s" }, async () => {
    let seen;
    globalThis.fetch = async (url, init) => {
      seen = { url, init };
      return new Response(JSON.stringify({ success: true, data: { checkout_url: "https://pay.exemple/abc" }, code: 201 }), { status: 201 });
    };
    const url = await createSaspayCheckout({ ...order, customerName: "Awa" });
    assert.equal(url, "https://pay.exemple/abc");
    assert.equal(seen.url, "https://api.saspay.me/api/v1/checkout-sessions/");
    assert.equal(seen.init.headers.Authorization, "Bearer sk_test_x");
    assert.match(seen.init.headers["Idempotency-Key"], /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    const body = JSON.parse(seen.init.body);
    assert.equal(body.amount, "10000");
    assert.equal(body.currency, "XOF");
    assert.equal(body.metadata.order_id, order.orderId);
    assert.equal(body.customer_name, "Awa");
    assert.equal(body.customer_email, undefined);
  });
});

test("refuse une réponse sans adresse de paiement https et ne divulgue pas la clé", async () => {
  await withEnv({ SASPAY_PAYMENTS_ENABLED: "true", SASPAY_API_KEY: "sk_test_secret", SASPAY_WEBHOOK_SECRET: "s" }, async () => {
    globalThis.fetch = async () => new Response(JSON.stringify({ success: true, data: { checkout_url: "http://non-securise" } }), { status: 201 });
    await assert.rejects(createSaspayCheckout(order), (e) => /indisponible/.test(e.message) && !/sk_test_secret/.test(e.message));
    globalThis.fetch = async () => new Response(JSON.stringify({ success: false }), { status: 500 });
    await assert.rejects(createSaspayCheckout(order), /indisponible/);
  });
});
