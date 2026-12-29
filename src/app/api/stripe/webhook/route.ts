import { eq, or } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { studios, type StudioBillingStatus } from "@/db/schema";
import {
  verifyStripeWebhookSignature,
  type StripeCheckoutSessionObject,
  type StripeSubscriptionObject,
} from "@/lib/billing/stripe-api";
import { DEFAULT_EUROANSA_STUDIO_ID } from "@/lib/config/studio-config";

export const dynamic = "force-dynamic";

interface StripeWebhookEvent {
  id: string;
  type: string;
  data: {
    object: Record<string, unknown>;
  };
}

function extractRefId(val: unknown): string | null {
  if (!val) return null;
  if (typeof val === "string") return val;
  if (typeof val === "object" && "id" in val && typeof val.id === "string") {
    return val.id;
  }
  return null;
}

async function findTargetStudio(params: {
  studioId?: string | null;
  customerId?: string | null;
  subscriptionId?: string | null;
}) {
  if (params.studioId) {
    const [byId] = await db
      .select()
      .from(studios)
      .where(eq(studios.id, params.studioId))
      .limit(1);
    if (byId) return byId;
  }

  const conditions = [];
  if (params.subscriptionId) {
    conditions.push(eq(studios.stripeSubscriptionId, params.subscriptionId));
  }
  if (params.customerId) {
    conditions.push(eq(studios.stripeCustomerId, params.customerId));
  }
  if (conditions.length === 0) return null;

  const [found] = await db
    .select()
    .from(studios)
    .where(conditions.length === 1 ? conditions[0]! : or(...conditions))
    .limit(1);
  return found ?? null;
}

export async function POST(req: Request) {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim() || "";
  if (!webhookSecret) {
    return NextResponse.json(
      { error: "STRIPE_WEBHOOK_SECRET non configurato" },
      { status: 500 },
    );
  }

  const rawBody = await req.text();
  const sigHeader = req.headers.get("stripe-signature");

  const valid = verifyStripeWebhookSignature({
    rawBody,
    signatureHeader: sigHeader,
    webhookSecret,
  });

  if (!valid) {
    return NextResponse.json(
      { error: "Firma Stripe-Signature non valida" },
      { status: 400 },
    );
  }

  let event: StripeWebhookEvent;
  try {
    event = JSON.parse(rawBody) as StripeWebhookEvent;
  } catch {
    return NextResponse.json({ error: "Payload JSON non valido" }, { status: 400 });
  }

  const obj = event.data?.object ?? {};

  try {
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded":
      case "checkout.session.async_payment_failed": {
        const sessionObj = obj as unknown as StripeCheckoutSessionObject;
        const studioId =
          sessionObj.metadata?.studio_id ||
          sessionObj.client_reference_id ||
          null;
        const customerId = extractRefId(sessionObj.customer);
        const subscriptionId = extractRefId(sessionObj.subscription);

        const studio = await findTargetStudio({
          studioId,
          customerId,
          subscriptionId,
        });
        if (
          !studio ||
          studio.id === DEFAULT_EUROANSA_STUDIO_ID ||
          studio.billingStatus === "exempt"
        ) {
          break;
        }

        let nextStatus: StudioBillingStatus = "active";
        if (event.type === "checkout.session.async_payment_failed") {
          nextStatus = "past_due";
        } else if (
          event.type === "checkout.session.completed" &&
          sessionObj.payment_status === "unpaid"
        ) {
          // Con SEPA Direct Debit (IBAN) il mandato è firmato subito ma l'accredito impiega 3-5 gg lavorativi
          nextStatus = "sepa_processing";
        }

        await db
          .update(studios)
          .set({
            billingStatus: nextStatus,
            ...(customerId ? { stripeCustomerId: customerId } : {}),
            ...(subscriptionId ? { stripeSubscriptionId: subscriptionId } : {}),
            ...(nextStatus === "active" || nextStatus === "sepa_processing"
              ? { billingPaidAt: studio.billingPaidAt ?? new Date() }
              : {}),
            cancelAtPeriodEnd: false,
            updatedAt: new Date(),
          })
          .where(eq(studios.id, studio.id));
        break;
      }

      case "invoice.paid":
      case "invoice.payment_failed": {
        const customerId = extractRefId(obj.customer);
        const subscriptionId =
          extractRefId(obj.subscription) ||
          extractRefId(
            (obj.parent as { subscription_details?: { subscription?: unknown } } | undefined)
              ?.subscription_details?.subscription,
          );
        const metaStudioId =
          (obj.subscription_details as { metadata?: Record<string, string> } | undefined)
            ?.metadata?.studio_id || null;

        const studio = await findTargetStudio({
          studioId: metaStudioId,
          customerId,
          subscriptionId,
        });
        if (
          !studio ||
          studio.id === DEFAULT_EUROANSA_STUDIO_ID ||
          studio.billingStatus === "exempt"
        ) {
          break;
        }

        const periodEndUnix =
          typeof obj.period_end === "number" ? obj.period_end : null;
        const nextStatus: StudioBillingStatus =
          event.type === "invoice.paid" ? "active" : "past_due";

        await db
          .update(studios)
          .set({
            billingStatus: nextStatus,
            ...(customerId ? { stripeCustomerId: customerId } : {}),
            ...(subscriptionId ? { stripeSubscriptionId: subscriptionId } : {}),
            ...(event.type === "invoice.paid"
              ? { billingPaidAt: studio.billingPaidAt ?? new Date() }
              : {}),
            ...(periodEndUnix
              ? { billingCurrentPeriodEnd: new Date(periodEndUnix * 1000) }
              : {}),
            updatedAt: new Date(),
          })
          .where(eq(studios.id, studio.id));
        break;
      }

      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        const sub = obj as unknown as StripeSubscriptionObject;
        const customerId = extractRefId(sub.customer);
        const studioId = sub.metadata?.studio_id || null;

        const studio = await findTargetStudio({
          studioId,
          customerId,
          subscriptionId: sub.id,
        });
        if (
          !studio ||
          studio.id === DEFAULT_EUROANSA_STUDIO_ID ||
          studio.billingStatus === "exempt"
        ) {
          break;
        }

        if (
          event.type === "customer.subscription.deleted" ||
          sub.status === "canceled" ||
          sub.status === "incomplete_expired"
        ) {
          await db
            .update(studios)
            .set({
              billingStatus: "canceled",
              cancelAtPeriodEnd: false,
              updatedAt: new Date(),
            })
            .where(eq(studios.id, studio.id));
          break;
        }

        const endTs =
          sub.current_period_end ??
          sub.items?.data?.[0]?.current_period_end ??
          sub.trial_end ??
          null;

        let nextStatus: StudioBillingStatus = studio.billingStatus as StudioBillingStatus;
        if (sub.status === "past_due") {
          nextStatus = "past_due";
        } else if (sub.status === "unpaid") {
          nextStatus = "unpaid";
        } else if (sub.status === "active" || sub.status === "trialing") {
          // Mantiene sepa_processing finché il primo addebito SEPA non passa a invoice.paid / async_payment_succeeded
          nextStatus =
            studio.billingStatus === "sepa_processing"
              ? "sepa_processing"
              : "active";
        }

        await db
          .update(studios)
          .set({
            billingStatus: nextStatus,
            stripeSubscriptionId: sub.id,
            ...(customerId ? { stripeCustomerId: customerId } : {}),
            ...(endTs ? { billingCurrentPeriodEnd: new Date(endTs * 1000) } : {}),
            cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end),
            updatedAt: new Date(),
          })
          .where(eq(studios.id, studio.id));
        break;
      }

      default:
        break;
    }

    return NextResponse.json({ received: true });
  } catch (err) {
    console.error("[stripe-webhook] processing error:", err);
    return NextResponse.json(
      { error: "Errore elaborazione webhook Stripe" },
      { status: 500 },
    );
  }
}
