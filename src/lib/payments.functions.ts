import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { cardPaymentsReady, createCardCheckout } from "./stripe.server";
import { createSaspayCheckout, saspayPaymentsReady } from "./saspay-checkout.server";

/** Starts a Stripe card payment for one of the signed-in customer's own unpaid orders. */
export const startCardPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ orderId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    if (!cardPaymentsReady()) return { error: "Les paiements par carte ne sont pas encore activés. Votre commande reste disponible pour un paiement à la livraison." } as const;
    const { data: profile } = await context.supabase.from("profiles").select("status").eq("id", context.userId).maybeSingle();
    if (!profile || profile.status === "suspended") return { error: "Ce compte ne peut pas effectuer de paiement." } as const;
    // Read through the caller's own client: RLS guarantees they can only see their orders.
    const { data: order } = await context.supabase
      .from("orders")
      .select("id,reference,total_amount,payment_status,customer_id,status")
      .eq("id", data.orderId)
      .eq("customer_id", context.userId)
      .maybeSingle();
    if (!order) return { error: "Commande introuvable." } as const;
    if (order.payment_status === "paid") return { error: "Cette commande est déjà payée." } as const;
    if (order.status === "cancelled" || Number(order.total_amount) <= 0)
      return { error: "Cette commande ne peut pas être payée." } as const;
    const origin = "https://mali-makers-market.lovable.app";
    const url = await createCardCheckout({
      orderId: order.id,
      reference: order.reference,
      amountXof: Number(order.total_amount),
      origin,
    });
    return { url } as const;
  });

/** Starts a SasPay (Mobile Money) payment for one of the signed-in customer's own unpaid orders. */
export const startMobileMoneyPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ orderId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    if (!saspayPaymentsReady()) return { error: "Le paiement Mobile Money n'est pas encore activé. Votre commande reste disponible pour un paiement à la livraison." } as const;
    const { data: profile } = await context.supabase
      .from("profiles").select("status,full_name,email,phone").eq("id", context.userId).maybeSingle();
    if (!profile || profile.status === "suspended") return { error: "Ce compte ne peut pas effectuer de paiement." } as const;
    // Read through the caller's own client: RLS guarantees they can only see their orders.
    const { data: order } = await context.supabase
      .from("orders")
      .select("id,reference,total_amount,payment_status,customer_id,status")
      .eq("id", data.orderId)
      .eq("customer_id", context.userId)
      .maybeSingle();
    if (!order) return { error: "Commande introuvable." } as const;
    if (order.payment_status === "paid") return { error: "Cette commande est déjà payée." } as const;
    if (order.status === "cancelled" || Number(order.total_amount) <= 0)
      return { error: "Cette commande ne peut pas être payée." } as const;
    const origin = "https://mali-makers-market.lovable.app";
    try {
      const url = await createSaspayCheckout({
        orderId: order.id,
        reference: order.reference,
        amountXof: Number(order.total_amount),
        origin,
        customerName: profile.full_name,
        customerEmail: profile.email,
        customerPhone: profile.phone,
      });
      return { url } as const;
    } catch {
      return { error: "Le paiement Mobile Money est momentanément indisponible." } as const;
    }
  });
