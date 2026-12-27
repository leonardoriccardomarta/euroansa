"use client";

import { useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  KeyRound,
  Search,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";
import {
  inspectStudioInviteAction,
  registerWithStudioInviteAction,
} from "@/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { APP_NAME, APP_TAGLINE } from "@/lib/brand";

export type InvitePreviewInfo =
  | {
      ok: true;
      studioName: string;
      studioCity: string;
      role: "ADMIN" | "BROKER";
      label: string | null;
      remainingUses: number;
    }
  | { ok: false; error: string }
  | null;

export function StudioSignupForm({
  initialCode,
  initialPreview,
}: {
  initialCode: string;
  initialPreview: InvitePreviewInfo;
}) {
  const router = useRouter();
  const [code, setCode] = useState(initialCode);
  const [preview, setPreview] = useState<InvitePreviewInfo>(initialPreview);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isVerifying, startVerify] = useTransition();
  const [isSubmitting, startSubmit] = useTransition();

  function handleCheckCode() {
    setError(null);
    startVerify(async () => {
      const res = await inspectStudioInviteAction(code);
      setPreview(res);
      if (!res.ok) {
        toast.error(res.error);
      }
    });
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError("La password deve avere almeno 8 caratteri.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Le due password non coincidono.");
      return;
    }

    startSubmit(async () => {
      const res = await registerWithStudioInviteAction({
        code,
        name,
        email,
        password,
      });
      if ("error" in res) {
        setError(res.error);
        toast.error(res.error);
        return;
      }
      toast.success("Account attivato! Benvenuto su " + APP_NAME);
      router.push("/dashboard");
      router.refresh();
    });
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      <div className="mx-auto flex max-w-md flex-col justify-center px-3.5 py-7 sm:px-4 sm:py-12">
        <Link
          href="/"
          className="mb-5 flex items-center gap-2.5 transition hover:opacity-90 sm:mb-6 sm:gap-3"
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

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-7 sm:shadow-lg">
          <div className="flex items-center gap-2 text-primary-700">
            <UserPlus className="h-4 w-4 shrink-0 sm:h-5 sm:w-5" />
            <h1 className="text-lg font-extrabold tracking-tight text-slate-950 sm:text-xl">
              Attiva Account Studio con Invito
            </h1>
          </div>
          <p className="mt-1 text-xs text-slate-600 sm:mt-1.5 sm:text-sm">
            Scegli nome, email e password personali usando il codice invito ricevuto.
          </p>

          <div className="mt-4 space-y-1.5 sm:mt-5 sm:space-y-2">
            <Label htmlFor="invite-code" className="text-[10px] font-bold uppercase tracking-wide text-slate-600 sm:text-xs">
              Codice invito
            </Label>
            <div className="flex gap-2">
              <Input
                id="invite-code"
                value={code}
                onChange={(e) => {
                  setCode(e.target.value.toUpperCase());
                  setPreview(null);
                }}
                placeholder="ES. STUDIO-ROSSI-A1B2C"
                className="h-9 font-mono text-xs uppercase sm:h-10 sm:text-sm"
              />
              <Button
                type="button"
                variant="outline"
                disabled={isVerifying || !code.trim()}
                onClick={handleCheckCode}
                className="h-9 shrink-0 gap-1.5 sm:h-10"
              >
                <Search className="h-3.5 w-3.5" />
                Verifica
              </Button>
            </div>
          </div>

          {preview ? (
            preview.ok ? (
              <div className="mt-3.5 rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-900 sm:mt-4 sm:p-3">
                <div className="flex items-center gap-1.5 font-bold">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 sm:h-4 sm:w-4" />
                  Invito valido · {preview.studioName} ({preview.studioCity})
                </div>
                <p className="mt-1 text-emerald-800">
                  Ruolo assegnato:{" "}
                  <strong>
                    {preview.role === "ADMIN"
                      ? "Amministratore Studio (può creare e gestire i propri broker)"
                      : "Broker Operativo"}
                  </strong>
                  {preview.label ? ` · ${preview.label}` : ""}
                </p>
              </div>
            ) : (
              <div className="mt-3.5 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs font-medium text-amber-900 sm:mt-4 sm:p-3">
                <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-600 sm:h-4 sm:w-4" />
                <span>{preview.error}</span>
              </div>
            )
          ) : null}

          {error ? (
            <div className="mt-3.5 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-800 sm:mt-4 sm:p-3 sm:text-sm">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="mt-4 space-y-3 sm:mt-5 sm:space-y-4">
            <div className="space-y-1 sm:space-y-1.5">
              <Label htmlFor="signup-name" className="text-[11px] font-semibold uppercase tracking-wide text-slate-600 sm:text-sm sm:normal-case sm:tracking-normal sm:text-slate-700">
                Nome e Cognome (o Responsabile)
              </Label>
              <div className="relative">
                <Building2 className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400 sm:top-3 sm:h-4 sm:w-4" />
                <Input
                  id="signup-name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Mario Rossi"
                  className="h-9 pl-8 sm:h-10 sm:pl-9"
                />
              </div>
            </div>

            <div className="space-y-1 sm:space-y-1.5">
              <Label htmlFor="signup-email" className="text-[11px] font-semibold uppercase tracking-wide text-slate-600 sm:text-sm sm:normal-case sm:tracking-normal sm:text-slate-700">
                Email di login
              </Label>
              <Input
                id="signup-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="mario.rossi@studiorossi.it"
                className="h-9 sm:h-10"
              />
            </div>

            <div className="space-y-1 sm:space-y-1.5">
              <Label htmlFor="signup-pwd" className="text-[11px] font-semibold uppercase tracking-wide text-slate-600 sm:text-sm sm:normal-case sm:tracking-normal sm:text-slate-700">
                Password personale (min 8 caratteri)
              </Label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400 sm:top-3 sm:h-4 sm:w-4" />
                <Input
                  id="signup-pwd"
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-9 pl-8 sm:h-10 sm:pl-9"
                />
              </div>
            </div>

            <div className="space-y-1 sm:space-y-1.5">
              <Label htmlFor="signup-pwd2" className="text-[11px] font-semibold uppercase tracking-wide text-slate-600 sm:text-sm sm:normal-case sm:tracking-normal sm:text-slate-700">
                Conferma password
              </Label>
              <Input
                id="signup-pwd2"
                type="password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="h-9 sm:h-10"
              />
            </div>

            <Button
              type="submit"
              disabled={isSubmitting || !code.trim()}
              className="h-9 w-full rounded-lg bg-primary-600 font-semibold shadow-sm hover:bg-primary-700 sm:h-10 sm:shadow-md"
            >
              {isSubmitting ? "Attivazione in corso..." : "Attiva e Entra nello Studio"}
            </Button>
          </form>

          <div className="mt-4 border-t border-slate-100 pt-3.5 text-center sm:mt-5 sm:pt-4">
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-primary-700"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Hai già le credenziali? Torna al login
            </Link>
          </div>
        </div>

        <p className="mt-4 space-x-3 text-center text-[11px] font-medium text-slate-600 sm:mt-5 sm:text-xs">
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
  );
}
