import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, CheckCircle2, CreditCard, ExternalLink, FlaskConical, RefreshCw, Smartphone, Trash2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { DashboardShell } from "@/components/dashboard-shell";
import { Button } from "@/components/ui/button";
import { fcfa } from "@/lib/format";
import { cn } from "@/lib/utils";
import { clearPaymentTestOrders, createPaymentTestOrder, getPaymentTestState } from "@/lib/payment-tests.functions";
import { startCardPayment, startMobileMoneyPayment } from "@/lib/payments.functions";
import {
  expectedStatusAfterPayment,
  providerChecklist,
  providerName,
  providerReadyForTest,
  TEST_ORDER_AMOUNT_XOF,
  type ProviderId,
} from "@/lib/payment-tests";

const SITE = "https://mali-makers-market.lovable.app";

function Step({ n, title, children, aside }: { n: number; title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="rounded-xl border bg-card p-4 shadow-card sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-bold">
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{n}</span>
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

function PayButton({ provider, orderId, disabled }: { provider: ProviderId; orderId?: string; disabled: boolean }) {
  const pay = useServerFn(provider === "stripe" ? startCardPayment : startMobileMoneyPayment);
  const [busy, setBusy] = useState(false);
  const label = provider === "stripe" ? "Payer par carte (test)" : "Payer par Mobile Money (test)";
  return (
    <Button
      variant="hero"
      size="sm"
      className="w-full justify-between"
      disabled={disabled || busy || !orderId}
      onClick={async () => {
        if (!orderId) return;
        setBusy(true);
        try {
          const res = await pay({ data: { orderId } });
          if ("url" in res && res.url) {
            // Nouvel onglet : la page de test reste ouverte pour vérifier le statut ensuite.
            window.open(res.url, "_blank", "noopener,noreferrer");
            toast.info("Terminez le paiement dans le nouvel onglet, puis revenez cliquer sur « Actualiser le statut ».");
          } else {
            toast.error(("error" in res && res.error) || "Paiement impossible.");
          }
        } catch {
          toast.error("Le service de paiement est momentanément indisponible.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <span className="flex items-center gap-2">
        {provider === "stripe" ? <CreditCard className="size-4" /> : <Smartphone className="size-4" />}
        {busy ? "Ouverture…" : label}
      </span>
      <ExternalLink className="size-4" />
    </Button>
  );
}

export function AdminPaymentTests() {
  const qc = useQueryClient();
  const state = useQuery({
    queryKey: ["admin", "payment-tests"],
    retry: false,
    queryFn: async () => {
      const res = await getPaymentTestState();
      if ("error" in res) throw new Error(res.error);
      return res;
    },
  });
  const create = useServerFn(createPaymentTestOrder);
  const clear = useServerFn(clearPaymentTestOrders);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState("");

  const orders = state.data?.orders ?? [];
  const current = orders.find((order) => order.id === selected) ?? orders[0];
  const providers = state.data?.summary.providers ?? [];
  const refresh = () => qc.invalidateQueries({ queryKey: ["admin", "payment-tests"] });

  return (
    <DashboardShell role="admin" title="Tests de paiement">
      <div className="mb-4 flex items-start gap-3 rounded-xl border border-gold/40 bg-gold/10 p-4 text-sm">
        <FlaskConical className="mt-0.5 size-5 shrink-0 text-gold" />
        <div>
          <p className="font-bold">Parcours de test — aucun argent réel</p>
          <p className="mt-1 text-muted-foreground">
            Cette page crée une commande fictive de {fcfa(TEST_ORDER_AMOUNT_XOF)} puis utilise le vrai parcours de paiement avec vos clés de test.
            Le bouton de paiement est bloqué si une clé réelle est détectée. Les commandes de test sont marquées « Démo » et peuvent être supprimées à la fin.
          </p>
        </div>
      </div>

      {state.isError && (
        <p className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm font-semibold text-destructive">
          {state.error instanceof Error ? state.error.message : "Chargement impossible."}
        </p>
      )}

      <div className="grid gap-4">
        <Step
          n={1}
          title="Vérifier la configuration"
          aside={<Button size="sm" variant="outline" onClick={refresh}><RefreshCw className="size-4" />Actualiser</Button>}
        >
          {state.isLoading ? (
            <p className="text-sm text-muted-foreground">Vérification en cours…</p>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {providers.map((provider) => (
                <div key={provider.provider} className="rounded-lg border p-3">
                  <p className="mb-2 text-sm font-bold">{providerName(provider.provider)}</p>
                  <ul className="space-y-2">
                    {providerChecklist(provider).map((item) => (
                      <li key={item.id} className="flex items-start gap-2 text-sm">
                        {item.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" /> : <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" />}
                        <span>
                          {item.label}
                          {item.hint && <span className="block text-xs text-muted-foreground">{item.hint}</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className={cn("mt-3 text-xs font-bold", providerReadyForTest(provider) ? "text-success" : "text-muted-foreground")}>
                    {providerReadyForTest(provider) ? "Prêt pour un paiement de test." : "Pas encore prêt : le bouton de paiement reste bloqué."}
                  </p>
                </div>
              ))}
            </div>
          )}
          {state.data?.summary.liveKeyWarning && (
            <p className="mt-3 flex items-start gap-2 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              Une clé réelle est enregistrée. Le parcours de test est bloqué pour ce service afin d'empêcher tout encaissement réel.
            </p>
          )}
        </Step>

        <Step n={2} title="Créer une commande de test">
          <p className="mb-3 text-sm text-muted-foreground">
            Une commande fictive de {fcfa(TEST_ORDER_AMOUNT_XOF)} est créée sur votre compte, avec la référence TEST-… et la mention « ne pas livrer ».
          </p>
          <Button
            variant="outline"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const res = await create({ data: {} });
                if ("error" in res && res.error) toast.error(res.error);
                else if ("order" in res) {
                  setSelected(res.order.id);
                  toast.success(`Commande de test ${res.order.reference} créée.`);
                  await refresh();
                }
              } catch {
                toast.error("Création de la commande de test impossible.");
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Création…" : "Créer la commande de test"}
          </Button>
        </Step>

        <Step n={3} title="Payer avec le service de votre choix">
          {current ? (
            <>
              <p className="mb-3 text-sm">
                Commande sélectionnée : <b>{current.reference}</b> — {fcfa(Number(current.total_amount))}
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                {providers.map((provider) => (
                  <PayButton key={provider.provider} provider={provider.provider} orderId={current.id} disabled={!providerReadyForTest(provider)} />
                ))}
              </div>
              <ul className="mt-3 space-y-1 text-xs text-muted-foreground">
                <li><b>Stripe</b> : carte de test 4242 4242 4242 4242, date d'expiration future, CVC 123, n'importe quel nom.</li>
                <li><b>SasPay</b> : utilisez les numéros ou identifiants de test fournis par SasPay dans son environnement de test.</li>
                <li>La page de retour peut afficher une erreur tant que le site n'est pas publié : seule la confirmation reçue par le webhook compte.</li>
              </ul>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Créez d'abord une commande de test à l'étape 2.</p>
          )}
        </Step>

        <Step
          n={4}
          title="Vérifier la confirmation automatique"
          aside={<Button size="sm" variant="outline" onClick={refresh}><RefreshCw className="size-4" />Actualiser le statut</Button>}
        >
          {orders.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucune commande de test pour le moment.</p>
          ) : (
            <ul className="space-y-3">
              {orders.map((order) => (
                <li key={order.id} className={cn("rounded-lg border p-3", current?.id === order.id && "border-primary")}>
                  <button type="button" className="w-full text-left" onClick={() => setSelected(order.id)}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-bold">{order.reference}</span>
                      <span className="text-sm">{fcfa(Number(order.total_amount))}</span>
                      <span className={cn("rounded-full px-2.5 py-1 text-xs font-bold", order.payment_status === "paid" ? "bg-success/10 text-success" : "bg-gold/15 text-gold")}>
                        {order.payment_status === "paid" ? "Payée" : order.payment_status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{expectedStatusAfterPayment(order)}</p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Step>

        <Step n={5} title="Nettoyer après le test">
          <p className="mb-3 text-sm text-muted-foreground">
            Supprime uniquement vos commandes de test (référence TEST-…, marquées « Démo »). Aucune vraie commande n'est touchée.
          </p>
          <Button
            variant="outline"
            disabled={busy || orders.length === 0}
            onClick={async () => {
              setBusy(true);
              try {
                const res = await clear({ data: {} });
                if ("error" in res && res.error) toast.error(res.error);
                else {
                  toast.success(`${"deleted" in res ? res.deleted : 0} commande(s) de test supprimée(s).`);
                  setSelected("");
                  await refresh();
                }
              } catch {
                toast.error("Nettoyage impossible.");
              } finally {
                setBusy(false);
              }
            }}
          >
            <Trash2 className="size-4" />Supprimer mes commandes de test
          </Button>
        </Step>

        <section className="rounded-xl border bg-card p-4 shadow-card sm:p-5">
          <h2 className="mb-3 text-base font-bold">Ce que vous devez vérifier de votre côté</h2>
          <ol className="list-decimal space-y-2 pl-5 text-sm text-muted-foreground">
            <li>Dans <b>app.saspay.me</b>, le webhook pointe vers <span className="font-mono text-xs">{SITE}/api/public/saspay-webhook</span> et envoie les événements de transaction.</li>
            <li>Dans <b>Stripe</b> (Développeurs → Webhooks), l'endpoint pointe vers <span className="font-mono text-xs">{SITE}/api/public/stripe-webhook</span> avec l'événement <span className="font-mono text-xs">checkout.session.completed</span>, en mode test.</li>
            <li>Après le paiement, la commande de test passe à <b>Payée</b> à l'étape 4 sans intervention manuelle.</li>
            <li>La même commande apparaît comme payée dans <b>Commandes</b> et dans <b>Transactions</b>, avec la mention « Démo ».</li>
            <li>Un message non signé envoyé au webhook est refusé : la commande ne doit jamais passer à « Payée » sans paiement réel chez le prestataire.</li>
            <li>Les montants encaissés de test apparaissent dans les tableaux de bord SasPay et Stripe, en environnement de test uniquement.</li>
          </ol>
          <p className="mt-3 text-xs text-muted-foreground">
            Les secrets modifiés sont actifs dans l'aperçu immédiatement ; le site publié les reçoit à la prochaine publication.
          </p>
        </section>
      </div>
    </DashboardShell>
  );
}
