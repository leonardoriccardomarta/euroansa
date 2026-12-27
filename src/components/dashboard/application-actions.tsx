"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { FilePenLine } from "lucide-react";
import {
  deleteApplicationAction,
  getSollecitoTextAction,
  regeneratePackageLinkAction,
} from "@/actions/applications";
import type { ApplicationStatus } from "@/db/schema";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  SecretarySendDialog,
  type SecretarySendDocOption,
} from "@/components/dashboard/secretary-send-dialog";
import { SollecitoDialog } from "@/components/dashboard/sollecito-dialog";
import { toast } from "sonner";

export function ApplicationActions({
  applicationId,
  status,
  isAdmin = false,
  clientName,
  clientEmail = "",
  hasRelazione = false,
  hasPackageLink = false,
  signature = "Broker",
  sendDocs = [],
}: {
  applicationId: string;
  status: ApplicationStatus;
  isAdmin?: boolean;
  isTest?: boolean;
  clientName?: string;
  clientEmail?: string;
  hasRelazione?: boolean;
  hasPackageLink?: boolean;
  signature?: string;
  sendDocs?: SecretarySendDocOption[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [sollecitoOpen, setSollecitoOpen] = useState(false);
  const [sollecitoText, setSollecitoText] = useState("");
  const [sollecitoEmail, setSollecitoEmail] = useState(clientEmail || "");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);

  const canSendToSecretary =
    status === "DOCUMENTI_INCOMPLETI" ||
    status === "COMPLETA_DA_INOLTRARE" ||
    status === "INVIATA_IN_BANCA" ||
    status === "INVIATA_A_SEGRETERIA";

  const isResend =
    status === "INVIATA_IN_BANCA" || status === "INVIATA_A_SEGRETERIA";

  return (
    <div
      data-tour="tour-actions"
      className="flex w-full flex-col gap-2 sm:w-auto sm:items-end"
    >
      <div className="flex w-full flex-wrap gap-1.5 sm:w-auto sm:gap-2">
        {canSendToSecretary ? (
          <Button
            disabled={pending || !hasRelazione}
            title={
              !hasRelazione
                ? "Carica prima la relazione PDF"
                : "Scegli file e invia link pacchetto a segreteria"
            }
            className="min-h-9 flex-1 rounded-lg bg-primary-600 font-semibold shadow-sm active:scale-95 hover:bg-primary-700 disabled:opacity-50 sm:min-h-10 sm:flex-none sm:shadow-md"
            onClick={() => setSendOpen(true)}
          >
            {isResend ? "Reinvia a segreteria" : "Invia ora a segreteria"}
          </Button>
        ) : null}
        {hasPackageLink ||
        status === "INVIATA_IN_BANCA" ||
        status === "INVIATA_A_SEGRETERIA" ? (
          <Button
            variant="outline"
            disabled={pending}
            className="min-h-9 flex-1 rounded-lg active:scale-95 sm:min-h-10 sm:flex-none"
            onClick={() => {
              startTransition(async () => {
                const res = await regeneratePackageLinkAction(applicationId);
                if (res && "error" in res && res.error) {
                  toast.error(res.error);
                  return;
                }
                if (res && "packageUrl" in res && res.packageUrl) {
                  await navigator.clipboard.writeText(res.packageUrl);
                  toast.success("Nuovo link copiato (valido 7 giorni)");
                  router.refresh();
                }
              });
            }}
          >
            Rigenera link
          </Button>
        ) : null}
        <Link
          href={`/dashboard/pdf-compiler?applicationId=${encodeURIComponent(applicationId)}`}
          className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 shadow-2xs transition hover:bg-slate-50 active:scale-95 sm:min-h-10 sm:flex-none sm:px-3.5 sm:text-sm"
        >
          <FilePenLine className="h-3.5 w-3.5 text-primary-600 sm:h-4 sm:w-4" />
          Compila documenti
        </Link>
        <Button
          variant="outline"
          disabled={pending}
          className="min-h-9 flex-1 rounded-lg active:scale-95 sm:min-h-10 sm:flex-none"
          onClick={() => {
            startTransition(async () => {
              const res = await getSollecitoTextAction(applicationId);
              if ("text" in res && res.text) {
                setSollecitoText(res.text);
                setSollecitoEmail(res.clientEmail || clientEmail || "");
                setSollecitoOpen(true);
                await navigator.clipboard.writeText(res.text).catch(() => {});
                toast.success("Sollecito pronto");
              }
            });
          }}
        >
          Sollecito
        </Button>
        {isAdmin ? (
          <Button
            variant="outline"
            disabled={pending}
            className="min-h-9 flex-1 rounded-lg border-red-200 text-red-700 hover:bg-red-50 active:scale-95 sm:min-h-10 sm:flex-none"
            onClick={() => setConfirmDelete(true)}
          >
            Elimina pratica
          </Button>
        ) : null}
      </div>

      {canSendToSecretary && !hasRelazione ? (
        <p className="text-xs text-amber-700">
          Carica la relazione per abilitare l&apos;invio.
        </p>
      ) : null}

      <SollecitoDialog
        open={sollecitoOpen}
        onOpenChange={setSollecitoOpen}
        applicationId={applicationId}
        clientName={clientName || "Cliente"}
        initialEmail={sollecitoEmail}
        initialText={sollecitoText}
      />

      {clientName ? (
        <SecretarySendDialog
          open={sendOpen}
          onOpenChange={setSendOpen}
          applicationId={applicationId}
          clientName={clientName}
          signature={signature}
          docs={sendDocs}
          isResend={isResend}
        />
      ) : null}

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Eliminare la pratica?"
        description={
          clientName
            ? `Stai per eliminare "${clientName}". Documenti e file nello storage verranno rimossi.`
            : "Documenti e file nello storage verranno rimossi."
        }
        confirmLabel="Elimina"
        destructive
        pending={pending}
        onConfirm={() => {
          startTransition(async () => {
            try {
              const res = await deleteApplicationAction(applicationId);
              if (res && "error" in res && res.error) {
                toast.error(res.error);
                return;
              }
              setConfirmDelete(false);
              toast.success("Pratica eliminata");
              router.push("/dashboard");
              router.refresh();
            } catch {
              toast.error("Eliminazione fallita");
            }
          });
        }}
      />
    </div>
  );
}
