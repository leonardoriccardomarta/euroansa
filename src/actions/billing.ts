"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { studios, type StudioBillingPaymentMethodMode } from "@/db/schema";
import { getAppBaseUrl } from "@/lib/app-url";
import { requireAdmin } from "@/lib/auth";
import {
  createOrEnsureStripeCustomer,
  createStudioStripeCheckoutSession,
  createStudioStripePortalSession,
  isStripeConfigured,
  retrieveStripeCheckoutSession,
  retrieveStripeSubscription,
} from "@/lib/billing/stripe-api";
import { normalizePaymentMethodMode } from "@/lib/billing/studio-billing";
import { DEFAULT_EUROANSA_STUDIO_ID } from "@/lib/config/studio-config";
import { getStudioById } from "@/lib/studio-context";

function extractId(val: string | { id: string } | null | undefined): string | null {
  if (!val) return null;
  if (typeof val === "string") return val;
  return val.id || null;
}

export async function startStudioStripeCheckoutAction(
  sdiOrPec: string,
): Promise<
  { ok: true; url: string } | { error: string }
> {
  try {
    const session = await requireAdmin();
    if (!isStripeConfigured()) {
      return {
        error:
          "Pagamenti Stripe non ancora collegati: aggiungi STRIPE_SECRET_KEY nelle variabili d'ambiente.",
      };
    }

    const rawInvoiceTarget = (sdiOrPec ?? "").trim();
    let sdiCode = "";
    let pec = "";
    if (rawInvoiceTarget.includes("@")) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawInvoiceTarget)) {
        return { error: "PEC di fatturazione non valida." };
      }
      pec = rawInvoiceTarget.toLowerCase();
    } else if (/^[A-Za-z0-9]{7}$/.test(rawInvoiceTarget)) {
      sdiCode = rawInvoiceTarget.toUpperCase();
    } else {
      return {
        error:
          "Inserisci il Codice Destinatario SDI (7 caratteri) oppure la PEC di fatturazione dello studio.",
      };
    }

    const studio = await getStudioById(session.studioId);
    if (!studio) return { error: "Studio non trovato." };

    if (
      studio.id === DEFAULT_EUROANSA_STUDIO_ID ||
      studio.billingStatus === "exempt"
    ) {
      return { error: "Questo studio è esente da abbonamento." };
    }

    const customerId = await createOrEnsureStripeCustomer({
      existingCustomerId: studio.stripeCustomerId,
      studioId: studio.id,
      studioName: studio.name,
      studioCity: studio.city,
      adminEmail: session.email,
    });

    if (customerId !== studio.stripeCustomerId) {
      await db
        .update(studios)
        .set({ stripeCustomerId: customerId, updatedAt: new Date() })
        .where(eq(studios.id, studio.id));
    }

    const baseUrl = getAppBaseUrl().replace(/\/$/, "");
    const paymentMethodMode: StudioBillingPaymentMethodMode =
      normalizePaymentMethodMode(studio.billingPaymentMethodMode);

    const checkout = await createStudioStripeCheckoutSession({
      customerId,
      studioId: studio.id,
      studioName: studio.name,
      setupFeeCents: studio.setupFeeCents ?? 0,
      monthlyFeeCents: studio.monthlyFeeCents ?? 0,
      paymentMethodMode,
      sdiCode,
      pec,
      successUrl: `${baseUrl}/dashboard/settings?billing=success&session_id={CHECKOUT_SESSION_ID}`,
      cancelUrl: `${baseUrl}/dashboard/settings?billing=cancel`,
    });

    return { ok: true, url: checkout.url };
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : "Errore durante l'apertura del pagamento Stripe.";
    return { error: msg };
  }
}

export async function openStudioStripePortalAction(): Promise<
  { ok: true; url: string } | { error: string }
> {
  try {
    const session = await requireAdmin();
    if (!isStripeConfigured()) {
      return {
        error:
          "Portale Stripe non ancora collegato: aggiungi STRIPE_SECRET_KEY nelle variabili d'ambiente.",
      };
    }

    const studio = await getStudioById(session.studioId);
    if (!studio) return { error: "Studio non trovato." };
    if (!studio.stripeCustomerId) {
      return {
        error:
          "Nessun profilo di fatturazione Stripe ancora attivo per questo studio.",
      };
    }

    const baseUrl = getAppBaseUrl().replace(/\/$/, "");
    const portal = await createStudioStripePortalSession({
      customerId: studio.stripeCustomerId,
      returnUrl: `${baseUrl}/dashboard/settings`,
    });

    return { ok: true, url: portal.url };
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : "Impossibile aprire il Portale Clienti Stripe.";
    return { error: msg };
  }
}

/**
 * Sincronizzazione immediata al ritorno da Stripe Checkout (`/dashboard/settings?billing=success&session_id=...`),
 * così lo studio viene sbloccato all'istante anche prima dell'arrivo asincrono del webhook.
 */
export async function syncStripeCheckoutReturnIfPresent(
  studioId: string,
  checkoutSessionId?: string | null,
): Promise<void> {
  const cleanSessionId = checkoutSessionId?.trim();
  if (!cleanSessionId || !isStripeConfigured()) return;

  try {
    const checkout = await retrieveStripeCheckoutSession(cleanSessionId);
    const refStudioId =
      checkout.metadata?.studio_id || checkout.client_reference_id || "";
    if (refStudioId !== studioId) return;
    if (checkout.status !== "complete") return;

    const customerId = extractId(checkout.customer);
    const subscriptionId = extractId(checkout.subscription);

    let periodEnd: Date | null = null;
    let cancelAtPeriodEnd = false;
    if (subscriptionId) {
      try {
        const sub = await retrieveStripeSubscription(subscriptionId);
        const endTs =
          sub.current_period_end ??
          sub.items?.data?.[0]?.current_period_end ??
          sub.trial_end ??
          null;
        if (endTs) periodEnd = new Date(endTs * 1000);
        cancelAtPeriodEnd = Boolean(sub.cancel_at_period_end);
      } catch {
        // ignore optional subscription fetch error
      }
    }

    const nextStatus =
      checkout.payment_status === "unpaid" ? "sepa_processing" : "active";

    await db
      .update(studios)
      .set({
        billingStatus: nextStatus,
        ...(customerId ? { stripeCustomerId: customerId } : {}),
        ...(subscriptionId ? { stripeSubscriptionId: subscriptionId } : {}),
        billingPaidAt: new Date(),
        ...(periodEnd ? { billingCurrentPeriodEnd: periodEnd } : {}),
        cancelAtPeriodEnd,
        updatedAt: new Date(),
      })
      .where(eq(studios.id, studioId));

    revalidatePath("/dashboard", "layout");
    revalidatePath("/dashboard/settings");
    revalidatePath("/dashboard/centrale");
  } catch (err) {
    console.warn("[syncStripeCheckoutReturnIfPresent] notice:", err);
  }
}
