import { redirect } from "next/navigation";
import { getSession, isAdminLike } from "@/lib/auth";
import { updateSettingsAction } from "@/actions/applications";
import { syncStripeCheckoutReturnIfPresent } from "@/actions/billing";
import { disconnectGoogleAction } from "@/actions/google";
import { StudioBillingSettingsCard } from "@/components/billing/studio-billing-settings-card";
import { isStripeConfigured } from "@/lib/billing/stripe-api";
import { evaluateStudioBilling } from "@/lib/billing/studio-billing";
import { getOfficeGoogleHub } from "@/lib/google/auth";
import {
  getStudioConfigAndFolder,
  getStudioSettings,
} from "@/lib/studio-context";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  DEFAULT_COLLABORATOR_SHARE,
  defaultProvenancesForStudio,
} from "@/lib/economics";
import { ChangeOwnPasswordCard } from "@/components/dashboard/change-password-card";

export const dynamic = "force-dynamic";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{
    google?: string;
    msg?: string;
    billing?: string;
    session_id?: string;
  }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!isAdminLike(session.role)) redirect("/dashboard");

  const params = await searchParams;
  if (params.billing === "success" && params.session_id) {
    await syncStripeCheckoutReturnIfPresent(
      session.studioId,
      params.session_id,
    );
  }

  const [hub, settings, studioInfo] = await Promise.all([
    getOfficeGoogleHub(session.studioId),
    getStudioSettings(session.studioId),
    getStudioConfigAndFolder(session.studioId),
  ]);

  const billingSnapshot = studioInfo.studio
    ? evaluateStudioBilling(studioInfo.studio)
    : null;
  const stripeReady = isStripeConfigured();

  const googleConnected = Boolean(hub?.googleRefreshToken);
  const connectedByMe = hub?.id === session.id;

  const sharePct = Math.round(
    (settings?.collaboratorSharePercent ?? DEFAULT_COLLABORATOR_SHARE) * 100,
  );
  const provenances =
    settings?.provenanceOptions?.length
      ? settings.provenanceOptions.join("\n")
      : defaultProvenancesForStudio(session.studioId).join("\n");

  return (
    <div className="mx-auto max-w-lg space-y-5 sm:space-y-8">
      <div>
        <h1 className="text-xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">
          Impostazioni
        </h1>
        <p className="mt-1 text-xs text-slate-600 sm:mt-2 sm:text-sm">
          Configurazione studio{" "}
          <span className="font-semibold text-slate-800">
            {studioInfo.studio?.name ?? "Studio"}
          </span>{" "}
          e account.
        </p>
      </div>

      {billingSnapshot ? (
        <StudioBillingSettingsCard
          studioName={studioInfo.studio?.name ?? "Studio"}
          billing={billingSnapshot}
          stripeConfigured={stripeReady}
          billingQueryState={params.billing}
        />
      ) : null}

      {params.google === "ok" ? (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 sm:px-4 sm:py-3 sm:text-sm">
          Google collegato per l&apos;invio di pacchetti e solleciti di questo studio.
        </p>
      ) : null}
      {params.google === "denied" ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 sm:px-4 sm:py-3 sm:text-sm">
          Autorizzazione Google annullata.
        </p>
      ) : null}
      {params.google === "error" ? (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 sm:px-4 sm:py-3 sm:text-sm">
          Errore Google: {params.msg ?? "riprova"}
        </p>
      ) : null}

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500 sm:text-xs">
          Invio Email Ufficio (Opzionale)
        </p>
        <h2 className="mb-2.5 text-base font-bold text-slate-900 sm:mb-3 sm:text-lg">
          Gmail Studio per Invio Segreteria &amp; Solleciti
        </h2>
        {googleConnected ? (
          <div className="space-y-3 sm:space-y-4">
            <p className="text-xs text-slate-700 sm:text-sm">
              Collegato come{" "}
              <span className="font-semibold">
                {hub?.googleEmail ?? "account Google"}
              </span>
              {hub?.googleConnectedAt ? (
                <span className="text-slate-500">
                  {" "}
                  {new Date(hub.googleConnectedAt).toLocaleString("it-IT")}
                </span>
              ) : null}
            </p>
            <p className="text-xs leading-relaxed text-slate-500">
              Gestita da <span className="font-medium">{hub?.email}</span>
              {connectedByMe ? " (tu)" : ""}. Questo account viene usato{" "}
              <strong>solo per inviare</strong> pacchetti alla segreteria,
              notifiche interne e solleciti ai clienti: la lettura automatica
              della posta in arrivo è disattivata.
            </p>
            <div className="flex flex-wrap gap-2">
              <a href="/api/google/connect">
                <Button
                  type="button"
                  variant="outline"
                  className="h-9 rounded-lg sm:h-10"
                >
                  {connectedByMe ? "Ricollega Google" : "Collega questa Google"}
                </Button>
              </a>
              <form action={disconnectGoogleAction}>
                <Button
                  type="submit"
                  variant="outline"
                  className="h-9 rounded-lg border-red-200 text-red-700 hover:bg-red-50 sm:h-10"
                >
                  Scollega
                </Button>
              </form>
            </div>
          </div>
        ) : (
          <div className="space-y-3 sm:space-y-4">
            <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
              Nessuna casella collegata per questo studio. Se vuoi inviare
              pacchetti alla segreteria e solleciti direttamente dall&apos;app,
              autorizza una Gmail di studio (sola autorizzazione invio, nessuna
              lettura delle email in ingresso).
            </p>
            <a href="/api/google/connect">
              <Button
                type="button"
                className="h-9 rounded-lg bg-primary-600 font-semibold shadow-sm hover:bg-primary-700 sm:h-10 sm:shadow-md"
              >
                Collega Gmail Invio Studio
              </Button>
            </a>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <p className="mb-3 text-[10px] font-semibold uppercase tracking-wide text-slate-500 sm:mb-4 sm:text-xs">
          Configurazione studio
        </p>
        <form action={updateSettingsAction} className="space-y-3.5 sm:space-y-4">
          <div className="space-y-1.5 sm:space-y-2">
            <Label htmlFor="brokerName" className="font-semibold">
              Firma email di default
            </Label>
            <Input
              id="brokerName"
              name="brokerName"
              defaultValue={settings?.brokerName ?? "Broker"}
              required
              className="h-9 rounded-lg sm:h-10"
            />
            <p className="text-[11px] text-slate-500 sm:text-xs">
              Usata in firma se la pratica non ha un broker assegnato. Con
              broker assegnato la mail usa il suo nome profilo.
            </p>
          </div>
          <div className="space-y-1.5 sm:space-y-2">
            <Label htmlFor="secretaryEmail" className="font-semibold">
              Email segreteria
            </Label>
            <Input
              id="secretaryEmail"
              name="secretaryEmail"
              type="email"
              defaultValue={
                settings?.secretaryEmail ??
                process.env.SECRETARY_EMAIL_DEFAULT ??
                ""
              }
              required
              className="h-9 rounded-lg sm:h-10"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 sm:text-sm">
            <input
              type="checkbox"
              name="autoSendToSecretary"
              defaultChecked={settings?.autoSendToSecretary ?? true}
              className="size-4 rounded border-slate-300"
            />
            Invio automatico a segreteria quando la checklist è completa
          </label>
          <div className="space-y-1.5 sm:space-y-2">
            <Label htmlFor="collaboratorSharePercent" className="font-semibold">
              Quota default nuovi broker (%)
            </Label>
            <Input
              id="collaboratorSharePercent"
              name="collaboratorSharePercent"
              type="number"
              min={0}
              max={100}
              step={1}
              defaultValue={sharePct}
              className="h-9 rounded-lg sm:h-10"
            />
            <p className="text-[11px] text-slate-500 sm:text-xs">
              Fallback se un utente non ha ancora la quota in Utenti. Le quote
              si personalizzano nella sezione <strong>Utenti</strong>.
            </p>
          </div>
          <div className="space-y-1.5 sm:space-y-2">
            <Label htmlFor="provenanceOptions" className="font-semibold">
              Provenienze / agenzie (una per riga)
            </Label>
            <textarea
              id="provenanceOptions"
              name="provenanceOptions"
              rows={8}
              defaultValue={provenances}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm"
            />
            <p className="text-[11px] text-slate-500 sm:text-xs">
              Compaiono nella tendina Provenienza di ogni pratica di questo
              studio.
            </p>
          </div>
          <Button
            type="submit"
            className="h-9 rounded-lg bg-primary-600 font-semibold shadow-sm hover:bg-primary-700 sm:h-10 sm:shadow-md"
          >
            Salva
          </Button>
        </form>
      </div>

      <ChangeOwnPasswordCard />
    </div>
  );
}
