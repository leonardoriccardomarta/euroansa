import type {
  Studio,
  StudioBillingPaymentMethodMode,
  StudioBillingStatus,
} from "@/db/schema";
import { DEFAULT_EUROANSA_STUDIO_ID } from "@/lib/config/studio-config";

const DAY_MS = 86_400_000;

export type BillingBadgeTone =
  | "emerald"
  | "indigo"
  | "amber"
  | "red"
  | "slate";

export interface StudioBillingSnapshot {
  status: StudioBillingStatus;
  paymentMethodMode: StudioBillingPaymentMethodMode;
  setupFeeCents: number;
  monthlyFeeCents: number;
  setupFeeEur: number;
  monthlyFeeEur: number;
  trialDays: number;
  trialStartedAtIso: string;
  trialEndsAtIso: string;
  elapsedTrialDays: number;
  remainingTrialDays: number;
  isTrialActive: boolean;
  hasAppAccess: boolean;
  lockReason:
    | null
    | "trial_expired"
    | "subscription_canceled"
    | "payment_unpaid";
  badgeLabel: string;
  badgeTone: BillingBadgeTone;
  canStartCheckout: boolean;
  canOpenCustomerPortal: boolean;
  cancelAtPeriodEnd: boolean;
  currentPeriodEndIso: string | null;
  paidAtIso: string | null;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
}

export function normalizeBillingStatus(
  raw: string | null | undefined,
  studioId?: string,
  studioName?: string,
): StudioBillingStatus {
  if (studioId === DEFAULT_EUROANSA_STUDIO_ID) {
    return "exempt";
  }
  if (studioName === "Studio Demo Milano" && (!raw || raw === "exempt")) {
    return "exempt";
  }
  if (
    raw === "exempt" ||
    raw === "trialing" ||
    raw === "sepa_processing" ||
    raw === "active" ||
    raw === "past_due" ||
    raw === "unpaid" ||
    raw === "canceled"
  ) {
    return raw;
  }
  return studioId === DEFAULT_EUROANSA_STUDIO_ID ? "exempt" : "trialing";
}

export function normalizePaymentMethodMode(
  raw: string | null | undefined,
): StudioBillingPaymentMethodMode {
  return raw === "sepa_and_card" ? "sepa_and_card" : "sepa_only";
}

export function formatEurFromCents(cents: number): string {
  const safe = Number.isFinite(cents) ? cents / 100 : 0;
  return new Intl.NumberFormat("it-IT", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function evaluateStudioBilling(
  studio: Pick<
    Studio,
    | "id"
    | "name"
    | "createdAt"
    | "trialStartedAt"
    | "trialDays"
    | "setupFeeCents"
    | "monthlyFeeCents"
    | "billingPaymentMethodMode"
    | "billingStatus"
    | "stripeCustomerId"
    | "stripeSubscriptionId"
    | "billingPaidAt"
    | "billingCurrentPeriodEnd"
    | "cancelAtPeriodEnd"
  >,
  now: Date = new Date(),
): StudioBillingSnapshot {
  const status = normalizeBillingStatus(
    studio.billingStatus,
    studio.id,
    studio.name,
  );
  const paymentMethodMode = normalizePaymentMethodMode(
    studio.billingPaymentMethodMode,
  );
  const setupFeeCents = Math.max(0, Math.round(studio.setupFeeCents ?? 0));
  const monthlyFeeCents = Math.max(0, Math.round(studio.monthlyFeeCents ?? 0));
  const trialDays = Math.max(0, Math.round(studio.trialDays ?? 0));

  const startDate =
    studio.trialStartedAt instanceof Date
      ? studio.trialStartedAt
      : studio.trialStartedAt
        ? new Date(studio.trialStartedAt)
        : studio.createdAt instanceof Date
          ? studio.createdAt
          : new Date(studio.createdAt);

  const startMs = Number.isNaN(startDate.getTime())
    ? now.getTime()
    : startDate.getTime();
  const endMs = startMs + trialDays * DAY_MS;
  const nowMs = now.getTime();

  const elapsedTrialDays = Math.max(0, Math.floor((nowMs - startMs) / DAY_MS));
  const remainingTrialDays =
    trialDays > 0 && nowMs < endMs
      ? Math.max(0, Math.ceil((endMs - nowMs) / DAY_MS))
      : 0;
  const isTrialActive = status === "trialing" && remainingTrialDays > 0;

  let hasAppAccess = false;
  let lockReason: StudioBillingSnapshot["lockReason"] = null;
  let badgeLabel = "Da attivare";
  let badgeTone: BillingBadgeTone = "amber";

  if (studio.id === DEFAULT_EUROANSA_STUDIO_ID || status === "exempt") {
    hasAppAccess = true;
    badgeLabel = "Esente / Interno";
    badgeTone = "slate";
  } else if (status === "active") {
    hasAppAccess = true;
    if (studio.cancelAtPeriodEnd) {
      badgeLabel = "Attivo (disdetta a fine mese)";
      badgeTone = "amber";
    } else {
      badgeLabel = "Pagato · Attivo";
      badgeTone = "emerald";
    }
  } else if (status === "sepa_processing") {
    hasAppAccess = true;
    badgeLabel = "SEPA firmato · In incasso";
    badgeTone = "emerald";
  } else if (status === "past_due") {
    hasAppAccess = true;
    badgeLabel = "Pagamento in ritardo";
    badgeTone = "amber";
  } else if (status === "canceled") {
    hasAppAccess = false;
    lockReason = "subscription_canceled";
    badgeLabel = "Disdetto";
    badgeTone = "red";
  } else if (status === "unpaid") {
    hasAppAccess = false;
    lockReason = "payment_unpaid";
    badgeLabel = "Non pagato · Bloccato";
    badgeTone = "red";
  } else {
    // status === "trialing"
    if (remainingTrialDays > 0) {
      hasAppAccess = true;
      badgeLabel =
        remainingTrialDays === 1
          ? "In prova (1 gg rimasto)"
          : `In prova (${remainingTrialDays} gg rimasti)`;
      badgeTone = "indigo";
    } else {
      hasAppAccess = false;
      lockReason = "trial_expired";
      badgeLabel =
        trialDays === 0 ? "Da attivare (0 gg prova)" : "Prova scaduta";
      badgeTone = "amber";
    }
  }

  const hasPlanAmount = setupFeeCents > 0 || monthlyFeeCents > 0;
  const canOpenCustomerPortal = Boolean(
    studio.stripeCustomerId &&
      (status === "active" ||
        status === "sepa_processing" ||
        status === "past_due"),
  );
  const canStartCheckout =
    status !== "exempt" &&
    studio.id !== DEFAULT_EUROANSA_STUDIO_ID &&
    hasPlanAmount &&
    (status === "trialing" || status === "canceled" || status === "unpaid");

  return {
    status,
    paymentMethodMode,
    setupFeeCents,
    monthlyFeeCents,
    setupFeeEur: Math.round(setupFeeCents / 100),
    monthlyFeeEur: Math.round(monthlyFeeCents / 100),
    trialDays,
    trialStartedAtIso: new Date(startMs).toISOString(),
    trialEndsAtIso: new Date(endMs).toISOString(),
    elapsedTrialDays,
    remainingTrialDays,
    isTrialActive,
    hasAppAccess,
    lockReason,
    badgeLabel,
    badgeTone,
    canStartCheckout,
    canOpenCustomerPortal,
    cancelAtPeriodEnd: Boolean(studio.cancelAtPeriodEnd),
    currentPeriodEndIso: studio.billingCurrentPeriodEnd
      ? new Date(studio.billingCurrentPeriodEnd).toISOString()
      : null,
    paidAtIso: studio.billingPaidAt
      ? new Date(studio.billingPaidAt).toISOString()
      : null,
    stripeCustomerId: studio.stripeCustomerId ?? null,
    stripeSubscriptionId: studio.stripeSubscriptionId ?? null,
  };
}
