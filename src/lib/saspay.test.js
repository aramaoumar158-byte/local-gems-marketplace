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
