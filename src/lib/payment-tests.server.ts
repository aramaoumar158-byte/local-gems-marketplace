// Parcours de test des paiements — module serveur uniquement.
// Aucune valeur de secret n'est lue, renvoyée ni journalisée : seulement leur présence et leur nature (test/réel).
import { canReviewAudit } from "./audit-review";
import {
  buildTestReference,
  providerReadyForTest,
  TEST_ORDER_AMOUNT_XOF,
  TEST_ORDER_REFERENCE_PREFIX,
  type ProviderTestState,
  type TestOrderRow,
} from "./payment-tests";
import { cardPaymentsReady, stripeKeyMode } from "./stripe.server";
import { saspayKeyMode, saspayPaymentsReady } from "./saspay-checkout.server";

type Caller = {
  supabase: any;
  userId: string;
};

/** Même règle que la revue d'audit : administrateur (ou super_admin) non suspendu, vérifié avec le client de l'appelant. */
export async function assertPaymentTester(context: Caller): Promise<string | null> {
  const [{ data: roles, error: roleError }, { data: profile, error: profileError }] = await Promise.all([
    context.supabase.from("user_roles").select("role").eq("user_id", context.userId),
    context.supabase.from("profiles").select("status").eq("id", context.userId).maybeSingle(),
  ]);
  if (roleError || profileError) return "Vérification des droits impossible.";
  if (!canReviewAudit((roles ?? []).map((row: { role: string }) => row.role), profile?.status))
    return "Accès réservé aux administrateurs non suspendus.";
  return null;
}

export function providerStates(): ProviderTestState[] {
  return [
    {
      provider: "saspay",
      enabled: process.env["SASPAY_PAYMENTS_ENABLED"] === "true",
      keyMode: saspayKeyMode(),
      hasWebhookSecret: Boolean(process.env["SASPAY_WEBHOOK_SECRET"]),
    },
    {
      provider: "stripe",
      enabled: process.env["STRIPE_PAYMENTS_ENABLED"] === "true",
      keyMode: stripeKeyMode(),
      hasWebhookSecret: Boolean(process.env["STRIPE_WEBHOOK_SECRET"]),
    },
  ];
}

export function testEnvironmentSummary() {
  const providers = providerStates();
  return {
    providers,
    ready: providers.filter((provider) => providerReadyForTest(provider)).map((provider) => provider.provider),
    // Si une clé réelle est détectée, on le signale sans jamais afficher la clé.
    liveKeyWarning: providers.some((provider) => provider.keyMode === "live"),
    stripeCheckoutReady: cardPaymentsReady(),
    saspayCheckoutReady: saspayPaymentsReady(),
  };
}

export async function listTestOrders(userId: string): Promise<TestOrderRow[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("orders")
    .select("id,reference,total_amount,payment_status,status,created_at")
    .eq("customer_id", userId)
    .eq("is_demo", true)
    .like("reference", `${TEST_ORDER_REFERENCE_PREFIX}%`)
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) throw new Error("Lecture des commandes de test impossible.");
  return (data ?? []) as TestOrderRow[];
}

export async function createTestOrder(userId: string): Promise<TestOrderRow> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const reference = buildTestReference(crypto.randomUUID());
  const { data, error } = await supabaseAdmin
    .from("orders")
    .insert({
      reference,
      customer_id: userId,
      total_amount: TEST_ORDER_AMOUNT_XOF,
      commission_amount: 0,
      // is_demo : la commande est déjà repérée comme démonstration dans les écrans d'administration.
      is_demo: true,
      status: "pending",
      payment_status: "unpaid",
      delivery_address: "Commande de test — ne pas livrer",
    })
    .select("id,reference,total_amount,payment_status,status,created_at")
    .single();
  if (error || !data) {
    console.error("[payment-test] création de la commande de test impossible", error?.message);
    throw new Error("Création de la commande de test impossible.");
  }
  const { error: itemError } = await supabaseAdmin.from("order_items").insert({
    order_id: data.id,
    product_name: "Produit fictif — parcours de test",
    unit_price: TEST_ORDER_AMOUNT_XOF,
    quantity: 1,
  });
  if (itemError) {
    console.error("[payment-test] ligne de commande de test impossible", itemError.message);
    await supabaseAdmin.from("orders").delete().eq("id", data.id);
    throw new Error("Création de la commande de test impossible.");
  }
  return data as TestOrderRow;
}

/** Ne supprime QUE les commandes de test de l'administrateur connecté. */
export async function clearTestOrders(userId: string): Promise<number> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const orders = await listTestOrders(userId);
  if (!orders.length) return 0;
  const ids = orders.map((order) => order.id);
  const { error: itemsError } = await supabaseAdmin.from("order_items").delete().in("order_id", ids);
  if (itemsError) throw new Error("Nettoyage des lignes de test impossible.");
  const { error } = await supabaseAdmin.from("orders").delete().in("id", ids).eq("is_demo", true).eq("customer_id", userId);
  if (error) throw new Error("Nettoyage des commandes de test impossible.");
  return ids.length;
}
