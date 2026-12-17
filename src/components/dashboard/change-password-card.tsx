"use client";

import { useState, useTransition } from "react";
import { KeyRound } from "lucide-react";
import { toast } from "sonner";
import { changeOwnPasswordAction } from "@/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ChangeOwnPasswordCard() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error("La nuova password deve avere almeno 8 caratteri.");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("Le nuove password non coincidono.");
      return;
    }

    startTransition(async () => {
      const res = await changeOwnPasswordAction({
        currentPassword,
        newPassword,
      });
      if ("error" in res) {
        toast.error(res.error);
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast.success("Password aggiornata con successo.");
    });
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="mb-4 flex items-center gap-2">
        <KeyRound className="h-4 w-4 text-primary-600" />
        <h2 className="text-lg font-semibold text-slate-900">
          Sicurezza & Cambio Password
        </h2>
      </div>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="cur-pwd" className="font-semibold">
            Password attuale
          </Label>
          <Input
            id="cur-pwd"
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="h-10 rounded-lg"
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="new-pwd" className="font-semibold">
              Nuova password (min 8 caratteri)
            </Label>
            <Input
              id="new-pwd"
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="h-10 rounded-lg"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="conf-pwd" className="font-semibold">
              Conferma password
            </Label>
            <Input
              id="conf-pwd"
              type="password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="h-10 rounded-lg"
            />
          </div>
        </div>
        <Button
          type="submit"
          disabled={pending}
          variant="outline"
          className="h-10 rounded-lg font-semibold"
        >
          {pending ? "Salvataggio..." : "Aggiorna password"}
        </Button>
      </form>
    </div>
  );
}
