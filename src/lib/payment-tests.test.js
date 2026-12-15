import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildTestReference,
  expectedStatusAfterPayment,
  isTestOrderReference,
  providerChecklist,
  providerReadyForTest,
  TEST_ORDER_AMOUNT_XOF,
} from "./payment-tests.ts";
import { stripeKeyMode } from "./stripe.server.ts";
import { saspayKeyMode } from "./saspay-checkout.server.ts";

const ready = { provider: "stripe", enabled: true, keyMode: "test", hasWebhookSecret: true };

test("le paiement de test exige activation, clé de test et secret de webhook", () => {
  assert.equal(providerReadyForTest(ready), true);
  assert.equal(providerReadyForTest({ ...ready, enabled: false }), false);
  assert.equal(providerReadyForTest({ ...ready, hasWebhookSecret: false }), false);
  assert.equal(providerReadyForTest({ ...ready, keyMode: "none" }), false);
});

test("une clé réelle bloque le parcours de test et l'explique", () => {
  const live = { ...ready, keyMode: "live" };
  assert.equal(providerReadyForTest(live), false);
  const key = providerChecklist(live).find((item) => item.id === "stripe-key");
  assert.equal(key.ok, false);
  assert.match(key.hint, /RÉELLE/);
  assert.equal(providerChecklist(ready).every((item) => item.ok), true);
});

test("les commandes de test sont repérables et plafonnées à 1 000 FCFA", () => {
  const reference = buildTestReference("3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b");
  assert.equal(reference, "TEST-3F2B8C1E");
  assert.equal(isTestOrderReference(reference), true);
  assert.equal(isTestOrderReference("CMD-3F2B8C1E"), false);
  assert.equal(isTestOrderReference(undefined), false);
  assert.equal(buildTestReference(""), "TEST-00000000");
  assert.equal(TEST_ORDER_AMOUNT_XOF, 1000);
});

test("le statut affiché correspond à ce que l'administrateur doit constater", () => {
  assert.match(expectedStatusAfterPayment({ payment_status: "paid" }), /confirmation automatique a fonctionné/);
  assert.match(expectedStatusAfterPayment({ payment_status: "failed" }), /Échec/);
  assert.match(expectedStatusAfterPayment({ payment_status: "review" }), /bloquée/);
  assert.match(expectedStatusAfterPayment({ payment_status: "unpaid" }), /webhook/);
});

test("la nature des clés est détectée sans jamais lire l'ancien slot SasPay", () => {
  const names = ["STRIPE_SECRET_KEY", "STRIPE_TEST_API_KEY", "STRIPE_LIVE_API_KEY", "SASPAY_API_KEY"];
  const prior = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  try {
    delete process.env["STRIPE_SECRET_KEY"];
    delete process.env["STRIPE_TEST_API_KEY"];
    process.env["STRIPE_LIVE_API_KEY"] = "sk_test_saspay";
    assert.equal(stripeKeyMode(), "none");
    process.env["STRIPE_TEST_API_KEY"] = "sk_test_123";
    assert.equal(stripeKeyMode(), "test");
    process.env["STRIPE_SECRET_KEY"] = "sk_live_123";
    assert.equal(stripeKeyMode(), "live");
    delete process.env["SASPAY_API_KEY"];
    assert.equal(saspayKeyMode(), "none");
    process.env["SASPAY_API_KEY"] = "sk_test_abc";
    assert.equal(saspayKeyMode(), "test");
    process.env["SASPAY_API_KEY"] = "sk_live_abc";
    assert.equal(saspayKeyMode(), "live");
  } finally {
    for (const name of names) {
      if (prior[name] === undefined) delete process.env[name];
      else process.env[name] = prior[name];
    }
  }
});
