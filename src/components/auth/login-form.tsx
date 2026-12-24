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
    <div className="min-h-screen bg-slate-50">
      <div className="mx-auto flex max-w-md flex-col justify-center px-4 py-16">
        <Link
          href="/"
          className="mb-8 flex items-center gap-3 transition hover:opacity-90"
        >
          <Image
            src="/icon-192.png"
            alt={APP_NAME}
            width={44}
            height={44}
            className="h-11 w-11 rounded-xl shadow-md"
            priority
          />
          <div>
            <p className="text-lg font-bold text-slate-900">{APP_NAME}</p>
            <p className="text-sm text-slate-500">{APP_TAGLINE}</p>
          </div>
        </Link>

        <div className="rounded-xl border border-slate-200 bg-white p-8 shadow-lg">
          <h1 className="text-2xl font-bold text-slate-900">Accedi</h1>
          <p className="mt-2 text-slate-600">
            Entra nella dashboard del tuo studio per gestire pratiche e moduli PDF
          </p>

          {error && (
            <div className="mt-4 flex gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              <AlertCircle className="h-5 w-5 shrink-0" />
              {error}
            </div>
          )}

          <form action={onSubmit} className="mt-6 space-y-4">
            <div className="space-y-2">
              <Label
                htmlFor="email"
                className="text-sm font-semibold text-slate-700"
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
                className="h-10 rounded-lg border-slate-300"
              />
            </div>
            <div className="space-y-2">
              <Label
                htmlFor="password"
                className="text-sm font-semibold text-slate-700"
              >
                Password
              </Label>
              <Input
                id="password"
                name="password"
                type="password"
                required
                autoComplete="current-password"
                className="h-10 rounded-lg border-slate-300"
              />
            </div>
            <Button
              type="submit"
              className="h-10 w-full gap-2 rounded-lg bg-primary-600 font-semibold shadow-md hover:bg-primary-700"
              disabled={pending}
            >
              {pending ? "Accesso..." : "Accedi"}
              {!pending && <ArrowRight className="h-4 w-4" />}
            </Button>
          </form>

          <div className="mt-6 space-y-2 border-t border-slate-100 pt-5 text-xs">
            <Link
              href="/signup"
              className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 font-semibold text-slate-700 transition hover:border-primary-300 hover:bg-primary-50/40 hover:text-primary-800"
            >
              <span className="flex items-center gap-2">
                <UserPlus className="h-4 w-4 text-primary-600" />
                Hai un link o codice invito per il tuo Studio?
              </span>
              <span className="text-primary-700">Attiva →</span>
            </Link>

            {showSetupLink ? (
              <Link
                href="/centrale-setup"
                className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 font-semibold text-amber-900 transition hover:bg-amber-100"
              >
                <span className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-amber-700" />
                  Primo avvio Centrale Operativa (Super-Admin)
                </span>
                <span>Configura →</span>
              </Link>
            ) : null}
          </div>
        </div>

        <div className="mt-6 text-center text-xs leading-relaxed text-slate-500">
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
