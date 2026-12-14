// Logique pure du parcours de test des paiements (aucun accès réseau, base ou secret).
// Partagée entre le serveur, l'interface d'administration et les tests unitaires.

export const TEST_ORDER_AMOUNT_XOF = 1000;
export const TEST_ORDER_REFERENCE_PREFIX = "TEST-";

export type ProviderId = "saspay" | "stripe";
export type KeyMode = "none" | "test" | "live";

export type ProviderTestState = {
  provider: ProviderId;
  enabled: boolean;
  keyMode: KeyMode;
  hasWebhookSecret: boolean;
};

export type ChecklistItem = { id: string; label: string; ok: boolean; hint?: string };

export const providerName = (provider: ProviderId): string => (provider === "saspay" ? "SasPay" : "Stripe");

/** Le parcours de test n'est proposé que si la clé est une clé de TEST : jamais avec une clé réelle. */
export function providerReadyForTest(state: ProviderTestState): boolean {
  return state.enabled && state.keyMode === "test" && state.hasWebhookSecret;
}

export function providerChecklist(state: ProviderTestState): ChecklistItem[] {
  const name = providerName(state.provider);
  const keyLabel = state.provider === "saspay" ? "sk_test_..." : "sk_test_...";
  return [
    {
      id: `${state.provider}-enabled`,
      label: `${name} : paiements activés`,
      ok: state.enabled,
      ...(state.enabled ? {} : { hint: "Activation explicitement désactivée : aucun paiement ne démarre." }),
    },
    {
      id: `${state.provider}-key`,
      label: `${name} : clé de test présente (${keyLabel})`,
      ok: state.keyMode === "test",
      ...(state.keyMode === "test"
        ? {}
        : state.keyMode === "live"
          ? { hint: "La clé enregistrée est une clé RÉELLE : le test est bloqué par sécurité." }
          : { hint: "Aucune clé enregistrée dans le coffre sécurisé." }),
    },
    {
      id: `${state.provider}-webhook`,
      label: `${name} : secret de signature du webhook présent`,
      ok: state.hasWebhookSecret,
      ...(state.hasWebhookSecret ? {} : { hint: "Sans ce secret, toute confirmation de paiement est refusée." }),
    },
  ];
}

/** Référence courte et reconnaissable, pour repérer et nettoyer les commandes de test. */
export function buildTestReference(seed: string): string {
  const clean = seed.replace(/[^a-z0-9]/gi, "").toUpperCase();
  return `${TEST_ORDER_REFERENCE_PREFIX}${clean.slice(0, 8) || "00000000"}`;
}

export function isTestOrderReference(reference: unknown): boolean {
  return typeof reference === "string" && reference.startsWith(TEST_ORDER_REFERENCE_PREFIX);
}

export type TestOrderRow = {
  id: string;
  reference: string;
  total_amount: number | string;
  payment_status: string;
  status: string;
  created_at: string;
};

/** Ce que l'administrateur doit constater après un paiement de test réussi. */
export function expectedStatusAfterPayment(order: Pick<TestOrderRow, "payment_status" | "status">): string {
  if (order.payment_status === "paid") return "Payée : la confirmation automatique a fonctionné.";
  if (order.payment_status === "failed") return "Échec enregistré : le paiement n'a pas abouti.";
  if (order.payment_status === "review") return "À vérifier : montant ou devise inattendu, validation volontairement bloquée.";
  return "Toujours non payée : la confirmation n'est pas encore arrivée (webhook à vérifier).";
}
