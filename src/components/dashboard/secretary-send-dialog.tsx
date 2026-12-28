"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, ExternalLink, Link2, Send } from "lucide-react";
import {
  prepareManualSecretaryPackageAction,
  sendToSecretaryAction,
} from "@/actions/applications";
import { buildSecretaryEmailDraft } from "@/lib/google/secretary-sender-draft";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

export type SecretarySendDocOption = {
  id: string;
  label: string;
  folder: string | null;
};

export function SecretarySendDialog({
  open,
  onOpenChange,
  applicationId,
  clientName,
  signature,
  docs,
  isResend,
  hasRelazione = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  applicationId: string;
  clientName: string;
  signature: string;
  docs: SecretarySendDocOption[];
  isResend: boolean;
  hasRelazione?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const draft = useMemo(
    () =>
      buildSecretaryEmailDraft({
        clientName,
        signature,
        packageUrl: "{{PACKAGE_URL}}",
      }),
    [clientName, signature],
  );
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(docs.map((d) => d.id)),
  );
  const [subject, setSubject] = useState(draft.subject);
  const [bodyText, setBodyText] = useState(draft.bodyText);
  const [manualResult, setManualResult] = useState<{
    packageUrl: string;
    secretaryEmail: string;
    subject: string;
    bodyText: string;
  } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSelected(new Set(docs.map((d) => d.id)));
    setSubject(draft.subject);
    setBodyText(draft.bodyText);
    setManualResult(null);
    setCopiedLink(false);
  }, [open, docs, draft.subject, draft.bodyText]);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectAll(on: boolean) {
    setSelected(on ? new Set(docs.map((d) => d.id)) : new Set());
  }

  const mailtoHref = manualResult
    ? `mailto:${encodeURIComponent(manualResult.secretaryEmail || "")}?subject=${encodeURIComponent(manualResult.subject)}&body=${encodeURIComponent(manualResult.bodyText)}`
    : "#";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] max-w-lg flex-col gap-0 overflow-hidden p-0 sm:max-w-xl">
        <DialogHeader className="border-b border-slate-100 px-5 py-4">
          <DialogTitle>
            {isResend ? "Reinvia a segreteria" : "Invia a segreteria"}
          </DialogTitle>
          <DialogDescription>
            Invia direttamente via Gmail di studio oppure genera il link
            pacchetto protetto (valido 7 giorni) per Outlook, Aruba, PEC o
            WhatsApp.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {manualResult ? (
            <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
              <p className="text-sm font-semibold text-emerald-950">
                Pacchetto pronto e registrato (valido 7 giorni)
              </p>
              <div className="flex items-center gap-2">
                <Input
                  readOnly
                  value={manualResult.packageUrl}
                  className="bg-white font-mono text-xs"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="shrink-0 gap-1.5 bg-white"
                  onClick={async () => {
                    await navigator.clipboard
                      .writeText(manualResult.packageUrl)
                      .catch(() => {});
                    setCopiedLink(true);
                    toast.success("Link pacchetto copiato");
                    setTimeout(() => setCopiedLink(false), 2000);
                  }}
                >
                  {copiedLink ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  Link
                </Button>
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href={mailtoHref}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary-600 px-3 text-xs font-semibold text-white shadow-2xs transition hover:bg-primary-700"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Apri nel tuo Client Email
                </a>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-9 gap-1.5 bg-white text-xs"
                  onClick={async () => {
                    await navigator.clipboard
                      .writeText(
                        `Oggetto: ${manualResult.subject}\n\n${manualResult.bodyText}`,
                      )
                      .catch(() => {});
                    toast.success("Oggetto e testo con link copiati");
                  }}
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copia Mail completa
                </Button>
              </div>
            </div>
          ) : null}

          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                File ({selected.size}/{docs.length})
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="text-xs font-medium text-primary-700 hover:underline"
                  onClick={() => selectAll(true)}
                >
                  Tutti
                </button>
                <button
                  type="button"
                  className="text-xs font-medium text-slate-600 hover:underline"
                  onClick={() => selectAll(false)}
                >
                  Nessuno
                </button>
              </div>
            </div>
            {docs.length === 0 ? (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                Nessun documento valido pronto per l&apos;invio. Carica o classifica i documenti.
              </p>
            ) : (
              <ul className="max-h-48 space-y-1.5 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-2">
                {docs.map((doc) => {
                  const on = selected.has(doc.id);
                  return (
                    <li key={doc.id}>
                      <label className="flex cursor-pointer items-start gap-2.5 rounded-md px-2 py-1.5 hover:bg-white">
                        <input
                          type="checkbox"
                          className="mt-1 h-4 w-4 accent-primary-600"
                          checked={on}
                          onChange={() => toggle(doc.id)}
                        />
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium text-slate-800">
                            {doc.label}
                          </span>
                          {doc.folder ? (
                            <span className="block truncate text-[11px] text-slate-500">
                              {doc.folder}
                            </span>
                          ) : null}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="mt-2 text-[11px] text-slate-500">
              {hasRelazione
                ? "+ Relazione inclusa automaticamente · eventuale preventivo se presente"
                : "Invio attivo anche senza Relazione · eventuale preventivo incluso se presente"}
            </p>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Anteprima mail
            </p>
            <Input
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Oggetto"
              className="rounded-lg"
            />
            <Textarea
              value={bodyText}
              onChange={(e) => setBodyText(e.target.value)}
              rows={9}
              className="rounded-lg font-mono text-xs"
            />
            <p className="text-[11px] text-slate-500">
              Lascia <code className="rounded bg-slate-100 px-1">{"{{PACKAGE_URL}}"}</code>{" "}
              dove vuoi il link, oppure verrà aggiunto in fondo.
            </p>
          </div>
        </div>

        <DialogFooter className="mx-0 mb-0 flex-wrap gap-2 rounded-none border-t border-slate-100 bg-white px-5 py-4">
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            className="rounded-lg"
            onClick={() => onOpenChange(false)}
          >
            Chiudi
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={pending || selected.size === 0}
            className="gap-1.5 rounded-lg border-slate-300 font-medium"
            onClick={() => {
              const ids = [...selected];
              startTransition(async () => {
                const res = await prepareManualSecretaryPackageAction(
                  applicationId,
                  {
                    documentIds: ids,
                    subject,
                    bodyText,
                  },
                );
                if (res && "error" in res && res.error) {
                  toast.error(res.error);
                  return;
                }
                if (res && "ok" in res && res.ok) {
                  setManualResult({
                    packageUrl: res.packageUrl,
                    secretaryEmail: res.secretaryEmail,
                    subject: res.subject,
                    bodyText: res.bodyText,
                  });
                  setBodyText(res.bodyText);
                  await navigator.clipboard
                    .writeText(res.packageUrl)
                    .catch(() => {});
                  toast.success(
                    "Link pacchetto generato e copiato negli appunti!",
                  );
                  router.refresh();
                }
              });
            }}
          >
            <Link2 className="h-4 w-4 text-primary-600" />
            Genera link / Client Mail
          </Button>
          <Button
            type="button"
            disabled={pending || selected.size === 0}
            className="gap-1.5 rounded-lg bg-primary-600 font-semibold hover:bg-primary-700"
            onClick={() => {
              const ids = [...selected];
              startTransition(async () => {
                const res = await sendToSecretaryAction(applicationId, {
                  documentIds: ids,
                  subject,
                  bodyText,
                });
                if (res && "error" in res && res.error) {
                  toast.error(res.error);
                  router.refresh();
                  return;
                }
                if (res && "legacySkipped" in res && res.legacySkipped) {
                  toast.message(
                    `${res.legacySkipped} documenti meno recenti esclusi: ricaricali nella pratica`,
                  );
                }
                toast.success(
                  isResend
                    ? `Reinviata (${"documents" in res ? res.documents : ids.length} file)`
                    : `Inviata (${"documents" in res ? res.documents : ids.length} file)`,
                );
                onOpenChange(false);
                router.refresh();
              });
            }}
          >
            <Send className="h-3.5 w-3.5" />
            {pending ? "Invio..." : isResend ? "Reinvia via Gmail" : "Invia via Gmail"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
