import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  assertPaymentTester,
  clearTestOrders,
  createTestOrder,
  listTestOrders,
  testEnvironmentSummary,
} from "./payment-tests.server";

/** État de configuration (jamais les secrets) + commandes de test de l'administrateur connecté. */
export const getPaymentTestState = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const denied = await assertPaymentTester(context);
    if (denied) return { error: denied } as const;
    return { summary: testEnvironmentSummary(), orders: await listTestOrders(context.userId) } as const;
  });

/** Crée une commande fictive de 1 000 FCFA, marquée « démo », pour payer sans argent réel. */
export const createPaymentTestOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({}).parse(d ?? {}))
  .handler(async ({ context }) => {
    const denied = await assertPaymentTester(context);
    if (denied) return { error: denied } as const;
    try {
      return { order: await createTestOrder(context.userId) } as const;
    } catch (error) {
      return { error: error instanceof Error ? error.message : "Création impossible." } as const;
    }
  });

/** Supprime uniquement les commandes de test de l'administrateur connecté. */
export const clearPaymentTestOrders = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({}).parse(d ?? {}))
  .handler(async ({ context }) => {
    const denied = await assertPaymentTester(context);
    if (denied) return { error: denied } as const;
    try {
      return { deleted: await clearTestOrders(context.userId) } as const;
    } catch (error) {
      return { error: error instanceof Error ? error.message : "Nettoyage impossible." } as const;
    }
  });
