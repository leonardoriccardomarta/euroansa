"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AlertTriangle, CreditCard, Lock, ShieldCheck } from "lucide-react";
import type { StudioBillingSnapshot } from "@/lib/billing/studio-billing";

export function StudioBillingGate({
  studioName,
  billing,
  isAdmin,
  isSuperAdmin,
  children,
}: {
  studioName: string;
  billing: StudioBillingSnapshot | null;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();

  const isLocked = Boolean(billing && !billing.hasAppAccess);
  const onSettingsPage =
    pathname === "/dashboard/settings" ||
    pathname.startsWith("/dashboard/settings/");

  useEffect(() => {
    if (!isLocked || isSuperAdmin) return;
    if (isAdmin && !onSettingsPage) {
      router.replace("/dashboard/settings?billing=required");
    }
  }, [isLocked, isSuperAdmin, isAdmin, onSettingsPage, router]);

  if (!billing) {
    return <>{children}</>;
  }

  // Avviso giallo non bloccante se una rata mensile è in ritardo (Stripe Smart Retries in corso)
  if (billing.hasAppAccess && billing.status === "past_due" && isAdmin) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              <strong>Rinnovo mensile in attesa:</strong> l&apos;ultimo addebito
              automatico non è riuscito. Verifica il metodo di pagamento per
              evitare interruzioni del servizio.
            </span>
          </div>
          <Link
            href="/dashboard/settings"
            className="rounded-lg bg-amber-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-800"
          >
            Apri Fatturazione
          </Link>
        </div>
        {children}
      </div>
    );
  }

  if (billing.hasAppAccess) {
    return <>{children}</>;
  }

  // Il Super-Admin non viene mai bloccato così può ispezionare o configurare qualsiasi studio
  if (isSuperAdmin) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/90 px-4 py-2 text-xs text-indigo-950">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 shrink-0 text-indigo-600" />
            <span>
              <strong>Vista Super-Admin:</strong> lo studio{" "}
              <strong>{studioName}</strong> è attualmente in stato{" "}
              <strong>{billing.badgeLabel}</strong> (gli utenti dello studio
              vedono la schermata di attivazione in Impostazioni).
            </span>
          </div>
          <Link
            href="/dashboard/centrale"
            className="font-bold text-indigo-700 hover:underline"
          >
            Gestisci in Centrale →
          </Link>
        </div>
        {children}
      </div>
    );
  }

  // Admin dello studio sulla pagina Impostazioni: mostra normalmente la pagina così può pagare
  if (isAdmin && onSettingsPage) {
    return <>{children}</>;
  }

  // Admin dello studio su altre pagine (mentre router.replace reindirizza su /dashboard/settings)
  if (isAdmin) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-amber-200 bg-white p-6 text-center shadow-sm">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
          <CreditCard className="h-5 w-5" />
        </div>
        <h2 className="mt-3 text-base font-extrabold text-slate-900 sm:text-lg">
          Attivazione Abbonamento Richiesta
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-600 sm:text-sm">
          Reindirizzamento alla sezione Impostazioni &amp; Fatturazione di{" "}
          <strong>{studioName}</strong>...
        </p>
        <Link
          href="/dashboard/settings?billing=required"
          className="mt-4 inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-primary-600 px-4 text-xs font-semibold text-white hover:bg-primary-700 sm:h-10 sm:text-sm"
        >
          Vai a Impostazioni &amp; Pagamento
        </Link>
      </div>
    );
  }

  // Collaboratore / Broker dello studio bloccato
  return (
    <div className="mx-auto mt-8 max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
        <Lock className="h-5 w-5" />
      </div>
      <h2 className="mt-3 text-base font-extrabold text-slate-900 sm:text-lg">
        Accesso Studio in Attesa di Attivazione
      </h2>
      <p className="mt-1.5 text-xs leading-relaxed text-slate-600 sm:text-sm">
        Il periodo di prova o l&apos;abbonamento per{" "}
        <strong>{studioName}</strong> non risulta attivo. Contatta
        l&apos;amministratore dello studio per completare l&apos;attivazione
        dalla sezione <strong>Impostazioni</strong>.
      </p>
    </div>
  );
}
