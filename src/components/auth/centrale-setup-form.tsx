"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { bootstrapSuperAdminAction } from "@/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { APP_NAME } from "@/lib/brand";

export function CentraleSetupForm({
  hasExistingSuperAdmin,
}: {
  hasExistingSuperAdmin: boolean;
}) {
  const router = useRouter();
  const [name, setName] = useState("Leonardo Marta");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [masterSecret, setMasterSecret] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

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

    startTransition(async () => {
      const res = await bootstrapSuperAdminAction({
        name,
        email,
        password,
        masterSecret: hasExistingSuperAdmin ? masterSecret : undefined,
      });
      if ("error" in res) {
        setError(res.error);
        toast.error(res.error);
        return;
      }
      toast.success("Centrale Operativa Super-Admin attivata!");
      router.push("/dashboard/centrale");
      router.refresh();
    });
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="mx-auto flex max-w-md flex-col justify-center px-4 py-14">
        <div className="rounded-xl border border-amber-200 bg-white p-7 shadow-lg">
          <div className="flex items-center gap-2 text-amber-800">
            <ShieldCheck className="h-5 w-5" />
            <h1 className="text-xl font-bold text-slate-900">
              Setup Centrale Operativa ({APP_NAME})
            </h1>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            Crea il tuo account personale <strong>Super-Admin</strong> per
            gestire tutti gli studi, i pacchetti documenti e i link di invito.
            L&apos;account storico di Euroansa Inzago resta completamente
            invariato.
          </p>

          {error ? (
            <div className="mt-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Nome proprietario
              </Label>
              <Input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="h-10"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Email proprietario autorizzata
              </Label>
              <Input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="martaleo110@gmail.com"
                className="h-10"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Password (min 8 car.)
                </Label>
                <Input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-10"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Conferma
                </Label>
                <Input
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="h-10"
                />
              </div>
            </div>

            {hasExistingSuperAdmin ? (
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Master Secret (CRON_SECRET o AUTH_SECRET)
                </Label>
                <Input
                  type="password"
                  required
                  value={masterSecret}
                  onChange={(e) => setMasterSecret(e.target.value)}
                  className="h-10 font-mono text-xs"
                />
              </div>
            ) : null}

            <Button
              type="submit"
              disabled={pending}
              className="h-10 w-full bg-slate-900 font-semibold text-white hover:bg-slate-800"
            >
              {pending
                ? "Creazione account..."
                : "Attiva Centrale Operativa"}
            </Button>
          </form>

          <div className="mt-5 border-t border-slate-100 pt-4 text-center">
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Torna al login
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
