"use client";

import { useState, useTransition } from "react";
import { Mail, Copy, Check, Send } from "lucide-react";
import { toast } from "sonner";
import { sendSollecitoEmailAction } from "@/actions/applications";
import { Button } from "@/components/ui/button";

export function SollecitoDialog({
  open,
  onOpenChange,
  applicationId,
  clientName,
  initialEmail,
  initialText,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  applicationId: string;
  clientName: string;
  initialEmail: string;
  initialText: string;
}) {
  const [email, setEmail] = useState(initialEmail);
  const [text, setText] = useState(initialText);
  const [prevInitial, setPrevInitial] = useState({
    initialEmail,
    initialText,
  });
  const [copied, setCopied] = useState(false);
  const [isPending, startTransition] = useTransition();

  if (
    prevInitial.initialEmail !== initialEmail ||
    prevInitial.initialText !== initialText
  ) {
    setPrevInitial({ initialEmail, initialText });
    setEmail(initialEmail);
    setText(initialText);
  }

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success("Testo sollecito copiato negli appunti");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Impossibile copiare il testo");
    }
  };

  const handleSendEmail = () => {
    const to = email.trim();
    if (!to || !to.includes("@")) {
      toast.error("Inserisci un indirizzo email valido");
      return;
    }
    if (!text.trim()) {
      toast.error("Il testo del sollecito non può essere vuoto");
      return;
    }

    startTransition(async () => {
      try {
        const res = await sendSollecitoEmailAction(applicationId, to, text);
        if (res && "error" in res && res.error) {
          toast.error(res.error);
        } else {
          toast.success("Email inviata con successo al cliente");
          onOpenChange(false);
        }
      } catch {
        toast.error("Errore durante l'invio dell'email");
      }
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 backdrop-blur-sm sm:p-4">
      <div
        className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-4 shadow-2xl animate-in fade-in-0 zoom-in-95 sm:rounded-2xl sm:p-6"
        role="dialog"
        aria-modal="true"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-2.5 sm:pb-3">
          <div className="flex items-center gap-2">
            <Mail className="h-4 w-4 text-primary-600 sm:h-5 sm:w-5" />
            <h3 className="text-sm font-bold text-slate-900 sm:text-lg">
              Sollecito Documenti
            </h3>
          </div>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            ✕
          </button>
        </div>

        <div className="mt-3 space-y-3 sm:mt-4 sm:space-y-4">
          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-600 sm:text-xs">
              Email Destinatario Cliente
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="cliente@email.com"
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-xs text-slate-900 shadow-xs focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 sm:h-10 sm:text-sm"
            />
            <p className="mt-1 text-[11px] text-slate-500 sm:text-xs">
              Precompilata con l&apos;email del cliente (modificabile prima dell&apos;invio).
            </p>
          </div>

          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-600 sm:text-xs">
              Testo Messaggio
            </label>
            <textarea
              rows={7}
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 font-mono text-xs text-slate-800 shadow-xs focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 sm:p-3"
            />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 sm:mt-6 sm:pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={handleCopy}
              className="gap-1.5 text-xs font-medium"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4 text-emerald-600" />
                  Copiato!
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4 text-slate-500" />
                  Copia Testo
                </>
              )}
            </Button>
            <a
              href={`mailto:${encodeURIComponent(email.trim())}?subject=${encodeURIComponent(`Sollecito documenti per pratica mutuo - ${clientName}`)}&body=${encodeURIComponent(text)}`}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 shadow-2xs transition hover:bg-slate-50"
            >
              <Mail className="h-3.5 w-3.5 text-primary-600" />
              Apri App Mail
            </a>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
              className="text-xs"
            >
              Chiudi
            </Button>
            <Button
              type="button"
              disabled={isPending}
              onClick={handleSendEmail}
              className="gap-1.5 bg-primary-600 text-xs font-semibold text-white hover:bg-primary-700"
            >
              <Send className="h-4 w-4" />
              {isPending ? "Invio in corso..." : "Invia via Gmail"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
