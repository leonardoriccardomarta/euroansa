"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, AlertCircle, ShieldCheck, UserPlus } from "lucide-react";
import { loginAction } from "@/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { APP_NAME, APP_TAGLINE } from "@/lib/brand";

export function LoginForm({ showSetupLink }: { showSetupLink: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(formData: FormData) {
    setPending(true);
    setError(null);
    const res = await loginAction(formData);
    if (res?.error) {
      setError(res.error);
      setPending(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      <div className="mx-auto flex max-w-md flex-col justify-center px-3.5 py-8 sm:px-4 sm:py-16">
        <Link
          href="/"
          className="mb-5 flex items-center gap-2.5 transition hover:opacity-90 sm:mb-8 sm:gap-3"
        >
          <Image
            src="/icon-192.png"
            alt={APP_NAME}
            width={44}
            height={44}
            className="h-9 w-9 rounded-xl shadow-sm sm:h-11 sm:w-11 sm:shadow-md"
            priority
          />
          <div>
            <p className="text-base font-bold text-slate-900 sm:text-lg">{APP_NAME}</p>
            <p className="text-xs text-slate-500 sm:text-sm">{APP_TAGLINE}</p>
          </div>
        </Link>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-8 sm:shadow-lg">
          <h1 className="text-xl font-extrabold tracking-tight text-slate-950 sm:text-2xl">
            Accedi
          </h1>
          <p className="mt-1 text-xs text-slate-600 sm:mt-2 sm:text-sm">
            Entra nella dashboard del tuo studio per gestire pratiche e moduli PDF
          </p>

          {error && (
            <div className="mt-3.5 flex gap-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-800 sm:mt-4 sm:p-3 sm:text-sm">
              <AlertCircle className="h-4 w-4 shrink-0 sm:h-5 sm:w-5" />
              {error}
            </div>
          )}

          <form action={onSubmit} className="mt-4 space-y-3 sm:mt-6 sm:space-y-4">
            <div className="space-y-1 sm:space-y-2">
              <Label
                htmlFor="email"
                className="text-[11px] font-semibold uppercase tracking-wide text-slate-600 sm:text-sm sm:normal-case sm:tracking-normal sm:text-slate-700"
              >
                Email
              </Label>
              <Input
                id="email"
                name="email"
                type="email"
                required
                autoComplete="email"
                placeholder="nome@tuostudio.it"
                className="h-9 rounded-lg border-slate-300 sm:h-10"
              />
            </div>
            <div className="space-y-1 sm:space-y-2">
              <Label
                htmlFor="password"
                className="text-[11px] font-semibold uppercase tracking-wide text-slate-600 sm:text-sm sm:normal-case sm:tracking-normal sm:text-slate-700"
              >
                Password
              </Label>
              <Input
                id="password"
                name="password"
                type="password"
                required
                autoComplete="current-password"
                className="h-9 rounded-lg border-slate-300 sm:h-10"
              />
            </div>
            <Button
              type="submit"
              className="h-9 w-full gap-1.5 rounded-lg bg-primary-600 font-semibold shadow-sm hover:bg-primary-700 sm:h-10 sm:gap-2 sm:shadow-md"
              disabled={pending}
            >
              {pending ? "Accesso..." : "Accedi"}
              {!pending && <ArrowRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" />}
            </Button>
          </form>

          <div className="mt-4 space-y-2 border-t border-slate-100 pt-3.5 text-xs sm:mt-6 sm:pt-5">
            <Link
              href="/signup"
              className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-semibold text-slate-700 transition hover:border-primary-300 hover:bg-primary-50/40 hover:text-primary-800 sm:py-2.5"
            >
              <span className="flex items-center gap-1.5 sm:gap-2">
                <UserPlus className="h-3.5 w-3.5 shrink-0 text-primary-600 sm:h-4 sm:w-4" />
                <span>Hai un link o codice invito Studio?</span>
              </span>
              <span className="shrink-0 text-primary-700">Attiva →</span>
            </Link>

            {showSetupLink ? (
              <Link
                href="/centrale-setup"
                className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 font-semibold text-amber-900 transition hover:bg-amber-100"
              >
                <span className="flex items-center gap-1.5 sm:gap-2">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-amber-700 sm:h-4 sm:w-4" />
                  <span>Primo avvio Centrale Operativa (Super-Admin)</span>
                </span>
                <span className="shrink-0">Configura →</span>
              </Link>
            ) : null}
          </div>
        </div>

        <div className="mt-4 text-center text-[11px] leading-relaxed text-slate-500 sm:mt-6 sm:text-xs">
          <p>
            {APP_NAME} è la piattaforma gestionale cloud per studi di mediazione creditizia: archiviazione fascicoli, checklist istruttoria, compilazione PDF e invio pacchetti documentali.
          </p>
          <p className="mt-2 space-x-3 font-medium text-slate-600">
            <Link href="/privacy" className="underline hover:text-slate-900">
              Informativa sulla privacy
            </Link>
            <span>·</span>
            <Link href="/terms" className="underline hover:text-slate-900">
              Termini di servizio
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
