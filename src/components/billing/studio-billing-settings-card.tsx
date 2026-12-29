"use client";

import { useState, useTransition } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  Landmark,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import {
  openStudioStripePortalAction,
  startStudioStripeCheckoutAction,
} from "@/actions/billing";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  formatEurFromCents,
  type StudioBillingSnapshot,
} from "@/lib/billing/studio-billing";
import { cn } from "@/lib/utils";

export function StudioBillingSettingsCard({
  studioName,
  billing,
  stripeConfigured,
  billingQueryState,
}: {
  studioName: string;
  billing: StudioBillingSnapshot;
  stripeConfigured: boolean;
  billingQueryState?: string;
}) {
  const [pending, startTransition] = useTransition();
  const [sdiOrPec, setSdiOrPec] = useState("");

  if (billing.status === "exempt") {
    return null;
  }

  function handleStartCheckout() {
    startTransition(async () => {
      const res = await startStudioStripeCheckoutAction(sdiOrPec);
      if ("error" in res) {
        toast.error(res.error);
        return;
      }
      window.location.assign(res.url);
    });
  }

  function handleOpenPortal() {
    startTransition(async () => {
      const res = await openStudioStripePortalAction();
      if ("error" in res) {
        toast.error(res.error);
        return;
      }
      window.location.assign(res.url);
    });
  }

  const badgeClasses =
    billing.badgeTone === "emerald"
      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
      : billing.badgeTone === "indigo"
        ? "border-indigo-200 bg-indigo-50 text-indigo-800"
        : billing.badgeTone === "red"
          ? "border-red-200 bg-red-50 text-red-800"
          : "border-amber-200 bg-amber-50 text-amber-900";

  const periodEndFormatted = billing.currentPeriodEndIso
    ? new Date(billing.currentPeriodEndIso).toLocaleDateString("it-IT", {
        day: "2-digit",
        month: "long",
        year: "numeric",
      })
    : null;

  return (
    <div
      className={cn(
        "rounded-xl border bg-white p-4 shadow-sm sm:p-6",
        !billing.hasAppAccess
          ? "border-amber-300 ring-2 ring-amber-100"
          : "border-slate-200",
      )}
    >
      {billingQueryState === "success" ? (
        <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900 sm:text-sm">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          <div>
            <p className="font-bold">Abbonamento attivato con successo!</p>
            <p className="mt-0.5 text-emerald-800">
              Tutte le funzioni di Prontopratica sono attive per{" "}
              <strong>{studioName}</strong>.
            </p>
          </div>
        </div>
      ) : null}

      {billingQueryState === "cancel" ? (
        <div className="mb-4 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700 sm:text-sm">
          Operazione di pagamento annullata. Puoi completare l&apos;attivazione
          in qualsiasi momento qui sotto.
        </div>
      ) : null}

      {!billing.hasAppAccess ? (
        <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 sm:text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div>
            <p className="font-bold">
              {billing.lockReason === "subscription_canceled"
                ? "Abbonamento disdetto o terminato"
                : billing.trialDays === 0
                  ? "Attivazione abbonamento richiesta"
                  : "Periodo di prova terminato"}
            </p>
            <p className="mt-0.5 text-amber-900/90">
              Attiva il piano dello studio qui sotto per sbloccare
              immediatamente pratiche, checklist, compilazione PDF e accessi dei
              collaboratori. Tutti i dati inseriti sono al sicuro.
            </p>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 sm:text-xs">
            Abbonamento &amp; Fatturazione
          </p>
          <h2 className="mt-0.5 text-base font-bold text-slate-900 sm:text-lg">
            Piano Studio — {studioName}
          </h2>
        </div>

        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold sm:text-xs",
            badgeClasses,
          )}
        >
          {billing.status === "active" ||
          billing.status === "sepa_processing" ? (
            <CheckCircle2 className="h-3.5 w-3.5" />
          ) : (
            <Clock className="h-3.5 w-3.5" />
          )}
          {billing.badgeLabel}
        </span>
      </div>

      {/* Riepilogo economico personalizzato dello studio (importi B2B netti + IVA 22% calcolata al Checkout) */}
      <div className="mt-4 grid gap-2.5 rounded-xl border border-slate-200/90 bg-slate-50/80 p-3.5 sm:grid-cols-2">
        {billing.setupFeeCents > 0 ? (
          <div>
            <p className="text-[11px] font-medium text-slate-500">
              Setup &amp; Attivazione (1° mese incluso)
            </p>
            <p className="mt-0.5 text-base font-extrabold text-slate-900 sm:text-lg">
              {formatEurFromCents(billing.setupFeeCents)}{" "}
              <span className="text-xs font-medium text-slate-500">
                + IVA · una tantum
              </span>
            </p>
          </div>
        ) : null}

        {billing.monthlyFeeCents > 0 ? (
          <div>
            <p className="text-[11px] font-medium text-slate-500">
              {billing.setupFeeCents > 0
                ? "Canone dal 2° mese (dopo 30 gg)"
                : "Canone mensile"}
            </p>
            <p className="mt-0.5 text-base font-extrabold text-slate-900 sm:text-lg">
              {formatEurFromCents(billing.monthlyFeeCents)}{" "}
              <span className="text-xs font-medium text-slate-500">
                / mese + IVA
              </span>
            </p>
          </div>
        ) : null}
      </div>

      {/* Info metodo e stato rinnovo / disdetta */}
      <div className="mt-3 space-y-1.5 text-xs text-slate-600">
        <p className="flex items-center gap-1.5">
          <Landmark className="h-3.5 w-3.5 shrink-0 text-primary-600" />
          <span>
            Metodo abilitato:{" "}
            <strong>
              {billing.paymentMethodMode === "sepa_only"
                ? "Addebito Diretto SEPA tramite IBAN aziendale"
                : "Addebito SEPA (IBAN) o Carta aziendale"}
            </strong>{" "}
            <span className="text-slate-500">
              (IVA 22% calcolata in automatico su Stripe)
            </span>
          </span>
        </p>

        {billing.isTrialActive ? (
          <p className="text-indigo-800">
            Ti restano <strong>{billing.remainingTrialDays} giorni</strong> di
            prova gratuita. Puoi attivare il piano già ora: il ciclo di
            abbonamento partirà dalla data del pagamento.
          </p>
        ) : null}

        {periodEndFormatted &&
        (billing.status === "active" ||
          billing.status === "sepa_processing") ? (
          <p>
            {billing.cancelAtPeriodEnd ? (
              <span className="font-semibold text-amber-800">
                Disdetta registrata: il piano resterà attivo fino al{" "}
                {periodEndFormatted} senza ulteriori addebiti.
              </span>
            ) : (
              <span>
                Prossimo rinnovo mensile previsto il{" "}
                <strong>{periodEndFormatted}</strong>.
              </span>
            )}
          </p>
        ) : null}
      </div>

      {billing.canStartCheckout ? (
        <div className="mt-4 space-y-1.5">
          <label
            htmlFor="billing-sdi-pec"
            className="text-xs font-semibold text-slate-800"
          >
            Codice Destinatario SDI o PEC di fatturazione *
          </label>
          <Input
            id="billing-sdi-pec"
            value={sdiOrPec}
            onChange={(e) => setSdiOrPec(e.target.value)}
            placeholder="Es. KRRH6B9 oppure studio@pec.it"
            className="h-9 bg-white text-sm sm:h-10"
          />
          <p className="text-[11px] text-slate-500">
            Serve per ricevere la fattura elettronica in automatico. La P.IVA
            ti viene chiesta nel pagamento.
          </p>
        </div>
      ) : null}

      <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center">
        {billing.canOpenCustomerPortal ? (
          <Button
            type="button"
            disabled={pending || !stripeConfigured}
            onClick={handleOpenPortal}
            className="h-9 gap-2 rounded-lg bg-slate-900 font-semibold text-white hover:bg-slate-800 sm:h-10"
          >
            {pending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ExternalLink className="h-4 w-4" />
            )}
            Gestisci abbonamento, ricevute e disdetta
          </Button>
        ) : null}

        {billing.canStartCheckout ? (
          <Button
            type="button"
            disabled={pending || !stripeConfigured}
            onClick={handleStartCheckout}
            className="h-9 gap-2 rounded-lg bg-primary-600 font-semibold text-white shadow-sm hover:bg-primary-700 sm:h-10 sm:shadow-md"
          >
            {pending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CreditCard className="h-4 w-4" />
            )}
            {billing.setupFeeCents > 0
              ? `Attiva ora (${formatEurFromCents(billing.setupFeeCents)} + IVA · 1° mese incluso)`
              : `Attiva abbonamento (${formatEurFromCents(billing.monthlyFeeCents)}/mese + IVA)`}
          </Button>
        ) : null}
      </div>

      <p className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-500">
        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
        <span>
          Pagamenti e mandati SEPA gestiti in sicurezza tramite Stripe. Puoi
          disdire in autonomia in qualsiasi momento dal portale fatturazione.
        </span>
      </p>
    </div>
  );
}
