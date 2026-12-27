"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  KeyRound,
  Plus,
  Shield,
  Trash2,
  UserCheck,
} from "lucide-react";
import { toast } from "sonner";
import {
  createStudioBrokerAction,
  deleteUserAction,
  studioAdminUpdateBrokerAction,
  updateUserSharesAction,
} from "@/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

export interface StudioUserRow {
  id: string;
  name: string;
  email: string;
  role: "SUPER_ADMIN" | "ADMIN" | "BROKER";
  isActive: boolean;
  payoutSharePercent: number;
  overrideOnOthersPercent: number;
}

export function StudioUsersClient({
  studioName,
  maxBrokers,
  isSuperAdmin,
  users,
}: {
  studioName: string;
  maxBrokers: number;
  isSuperAdmin: boolean;
  users: StudioUserRow[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const admins = users.filter((u) => u.role === "ADMIN");
  const brokers = users.filter((u) => u.role === "BROKER");
  const atLimit = !isSuperAdmin && brokers.length >= maxBrokers;

  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newShare, setNewShare] = useState(30);

  const [editingBrokerId, setEditingBrokerId] = useState<string | null>(null);
  const [editEmail, setEditEmail] = useState("");
  const [editPassword, setEditPassword] = useState("");

  function handleCreateBroker(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const fd = new FormData();
      fd.set("name", newName);
      fd.set("email", newEmail);
      fd.set("password", newPassword);
      fd.set("payoutSharePercent", String(newShare));

      const res = await createStudioBrokerAction(fd);
      if ("error" in res) {
        toast.error(res.error);
        return;
      }
      setNewName("");
      setNewEmail("");
      setNewPassword("");
      toast.success("Broker creato! Può accedere subito con email e password impostate.");
      router.refresh();
    });
  }

  function handleUpdateBrokerCreds(userId: string) {
    startTransition(async () => {
      const res = await studioAdminUpdateBrokerAction({
        userId,
        email: editEmail,
        ...(editPassword.trim() ? { newPassword: editPassword.trim() } : {}),
      });
      if ("error" in res) {
        toast.error(res.error);
        return;
      }
      setEditingBrokerId(null);
      setEditPassword("");
      toast.success("Credenziali broker aggiornate!");
      router.refresh();
    });
  }

  return (
    <div className="space-y-5 sm:space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-3 sm:gap-4">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">
            Utenti Studio
          </h1>
          <p className="mt-1 text-xs text-slate-600 sm:mt-1.5 sm:text-sm">
            Crea e gestisci in autonomia i broker di{" "}
            <strong className="text-slate-900">{studioName}</strong> (email,
            password personale e quote collaboratore).
          </p>
        </div>

        <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800 shadow-xs sm:gap-2 sm:px-4 sm:py-2.5 sm:text-sm">
          <UserCheck className="h-3.5 w-3.5 text-primary-600 sm:h-4 sm:w-4" />
          Broker attivi: {brokers.length} / {maxBrokers}
        </div>
      </div>

      {/* Amministratori Studio */}
      {admins.length > 0 ? (
        <div className="space-y-2">
          {admins.map((admin) => (
            <div
              key={admin.id}
              className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-primary-200 bg-primary-50/50 p-3.5 sm:gap-3 sm:p-4"
            >
              <div>
                <p className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-primary-700 sm:text-xs">
                  <Shield className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                  Admin Studio · {studioName}
                </p>
                <p className="mt-0.5 text-xs font-semibold text-slate-900 sm:mt-1 sm:text-sm">{admin.name}</p>
                <p className="text-xs text-slate-600 sm:text-sm">{admin.email}</p>
              </div>
              <span className="inline-flex items-center gap-1 rounded-lg border border-primary-100 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 sm:px-3 sm:text-xs">
                <Building2 className="h-3 w-3 text-primary-600 sm:h-3.5 sm:w-3.5" />
                Gestore Pratiche &amp; Broker
              </span>
            </div>
          ))}
        </div>
      ) : null}

      {/* Form Nuovo Broker */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <p className="mb-3 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500 sm:mb-4 sm:gap-2 sm:text-xs">
          <Plus className="h-3.5 w-3.5 text-primary-600" />
          Nuovo broker dello studio
        </p>

        {atLimit ? (
          <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900 sm:mb-4 sm:p-3 sm:text-sm">
            Hai raggiunto il numero massimo di broker previsti dal piano (
            <strong>
              {brokers.length}/{maxBrokers}
            </strong>
            ). Per aggiungere altri account contatta l&apos;assistenza ProntoPratica.
          </div>
        ) : null}

        <form onSubmit={handleCreateBroker} className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="b-name" className="font-semibold">
              Nome e Cognome
            </Label>
            <Input
              id="b-name"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Es. Marco Bianchi"
              className="h-10 rounded-lg"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="b-email" className="font-semibold">
              Email login (qualsiasi dominio)
            </Label>
            <Input
              id="b-email"
              type="email"
              required
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="marco@studio.it"
              className="h-10 rounded-lg"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="b-pwd" className="font-semibold">
              Password decisa da te (min 6 caratteri)
            </Label>
            <Input
              id="b-pwd"
              type="password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="h-10 rounded-lg"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="b-share" className="font-semibold">
              Quota collaboratore %
            </Label>
            <Input
              id="b-share"
              type="number"
              step="1"
              min="0"
              max="100"
              value={newShare}
              onChange={(e) => setNewShare(Number(e.target.value) || 30)}
              className="h-10 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2">
            <Button
              type="submit"
              disabled={pending || atLimit}
              className="h-10 rounded-lg bg-primary-600 font-semibold shadow-md hover:bg-primary-700 disabled:opacity-50"
            >
              {pending ? "Creazione..." : "Crea broker"}
            </Button>
          </div>
        </form>
      </div>

      {/* Lista Broker */}
      <section className="space-y-3">
        <h2 className="text-xl font-bold text-slate-900">
          Broker di {studioName} ({brokers.length})
        </h2>
        {brokers.length === 0 ? (
          <p className="text-sm text-slate-500">
            Nessun broker ancora creato. Usa il modulo sopra per generare i primi
            accessi.
          </p>
        ) : (
          brokers.map((u) => {
            const isEditingCreds = editingBrokerId === u.id;
            return (
              <div
                key={u.id}
                className={cn(
                  "space-y-4 rounded-xl border bg-white p-5 shadow-sm",
                  u.isActive ? "border-slate-200" : "border-amber-200 bg-amber-50/30",
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-slate-900">
                      {u.name}
                      {!u.isActive ? (
                        <span className="ml-2 rounded bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                          Sospeso
                        </span>
                      ) : null}
                    </p>
                    <p className="text-sm text-slate-500">{u.email}, BROKER</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        if (isEditingCreds) {
                          setEditingBrokerId(null);
                        } else {
                          setEditingBrokerId(u.id);
                          setEditEmail(u.email);
                          setEditPassword("");
                        }
                      }}
                      className="gap-1.5 text-xs"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      {isEditingCreds ? "Chiudi" : "Email / Password"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={pending}
                      onClick={() => {
                        startTransition(async () => {
                          const r = await studioAdminUpdateBrokerAction({
                            userId: u.id,
                            isActive: !u.isActive,
                          });
                          if ("error" in r) toast.error(r.error);
                          else {
                            toast.success(
                              u.isActive ? "Broker sospeso" : "Broker riattivato",
                            );
                            router.refresh();
                          }
                        });
                      }}
                      className="text-xs"
                    >
                      {u.isActive ? "Sospendi" : "Riattiva"}
                    </Button>
                    <form
                      action={deleteUserAction}
                      onSubmit={(e) => {
                        if (
                          !window.confirm(
                            `Eliminare l'utente "${u.name || u.email}" dallo studio?`,
                          )
                        ) {
                          e.preventDefault();
                        }
                      }}
                    >
                      <input type="hidden" name="userId" value={u.id} />
                      <Button
                        type="submit"
                        variant="outline"
                        size="sm"
                        className="border-red-200 text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5 mr-1" />
                        Elimina
                      </Button>
                    </form>
                  </div>
                </div>

                {isEditingCreds ? (
                  <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-3">
                    <Input
                      type="email"
                      value={editEmail}
                      onChange={(e) => setEditEmail(e.target.value)}
                      placeholder="Email login"
                      className="h-9 bg-white text-xs"
                    />
                    <Input
                      type="password"
                      value={editPassword}
                      onChange={(e) => setEditPassword(e.target.value)}
                      placeholder="Nuova password (lascia vuoto per non cambiare)"
                      className="h-9 bg-white text-xs"
                    />
                    <Button
                      type="button"
                      disabled={pending}
                      onClick={() => handleUpdateBrokerCreds(u.id)}
                      className="h-9 bg-primary-600 text-xs font-bold hover:bg-primary-700"
                    >
                      Salva Credenziali
                    </Button>
                  </div>
                ) : null}

                <form
                  action={updateUserSharesAction}
                  className="grid gap-3 sm:grid-cols-3"
                >
                  <input type="hidden" name="userId" value={u.id} />
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold uppercase text-slate-500">
                      Quota sue pratiche %
                    </Label>
                    <Input
                      name="payoutSharePercent"
                      type="number"
                      step="1"
                      min="0"
                      max="100"
                      defaultValue={Math.round((u.payoutSharePercent ?? 0.3) * 100)}
                      className="h-10"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold uppercase text-slate-500">
                      Override su altri % (riservato)
                    </Label>
                    <Input
                      name="overrideOnOthersPercent"
                      type="number"
                      step="1"
                      min="0"
                      max="100"
                      defaultValue={Math.round(
                        (u.overrideOnOthersPercent ?? 0) * 100,
                      )}
                      className="h-10"
                    />
                  </div>
                  <div className="flex items-end">
                    <Button
                      type="submit"
                      variant="outline"
                      className="h-10 w-full sm:w-auto"
                    >
                      Salva quote
                    </Button>
                  </div>
                </form>
              </div>
            );
          })
        )}
      </section>
    </div>
  );
}
