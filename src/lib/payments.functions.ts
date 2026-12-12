import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { createCardCheckout } from "./stripe.server";

/** Starts a Stripe card payment for one of the signed-in customer's own unpaid orders. */
export const startCardPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ orderId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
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
    const origin = new URL(getRequest().url).origin;
    const url = await createCardCheckout({
      orderId: order.id,
      reference: order.reference,
      amountXof: Number(order.total_amount),
      origin,
    });
    return { url } as const;
  });
