import { redirect } from "next/navigation";
import { getSession, isAdminLike } from "@/lib/auth";
import { updateSettingsAction } from "@/actions/applications";
import { disconnectGoogleAction } from "@/actions/google";
import { getOfficeGoogleHub } from "@/lib/google/auth";
import {
  DEFAULT_EUROANSA_STUDIO_ID,
} from "@/lib/config/studio-config";
import {
  getStudioConfigAndFolder,
  getStudioSettings,
} from "@/lib/studio-context";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  DEFAULT_COLLABORATOR_SHARE,
  DEFAULT_PROVENANCE_OPTIONS,
} from "@/lib/economics";
import { DriveMigrationPanel } from "@/components/dashboard/drive-migration-panel";
import { ChangeOwnPasswordCard } from "@/components/dashboard/change-password-card";

export const dynamic = "force-dynamic";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ google?: string; msg?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!isAdminLike(session.role)) redirect("/dashboard");

  const params = await searchParams;
  const [hub, settings, studioInfo] = await Promise.all([
    getOfficeGoogleHub(session.studioId),
    getStudioSettings(session.studioId),
    getStudioConfigAndFolder(session.studioId),
  ]);

  const googleConnected = Boolean(hub?.googleRefreshToken);
  const connectedByMe = hub?.id === session.id;
  const isDefaultEuroansa = session.studioId === DEFAULT_EUROANSA_STUDIO_ID;

  const sharePct = Math.round(
    (settings?.collaboratorSharePercent ?? DEFAULT_COLLABORATOR_SHARE) * 100,
  );
  const provenances =
    settings?.provenanceOptions?.length
      ? settings.provenanceOptions.join("\n")
      : DEFAULT_PROVENANCE_OPTIONS.join("\n");

  return (
    <div className="mx-auto max-w-lg space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-slate-900">Impostazioni</h1>
        <p className="mt-2 text-slate-600">
          Configurazione studio{" "}
          <span className="font-semibold text-slate-800">
            {studioInfo.studio?.name ?? "Studio"}
          </span>{" "}
          e account.
        </p>
      </div>

      {params.google === "ok" ? (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          Google collegato per l&apos;invio di pacchetti e solleciti di questo studio.
        </p>
      ) : null}
      {params.google === "denied" ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Autorizzazione Google annullata.
        </p>
      ) : null}
      {params.google === "error" ? (
        <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          Errore Google: {params.msg ?? "riprova"}
        </p>
      ) : null}

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
          Invio Email Ufficio (Opzionale)
        </p>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">
          Gmail Studio per Invio Segreteria &amp; Solleciti
        </h2>
        {googleConnected ? (
          <div className="space-y-4">
            <p className="text-sm text-slate-700">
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
            <p className="text-xs text-slate-500">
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
                  className="h-10 rounded-lg"
                >
                  {connectedByMe ? "Ricollega Google" : "Collega questa Google"}
                </Button>
              </a>
              <form action={disconnectGoogleAction}>
                <Button
                  type="submit"
                  variant="outline"
                  className="h-10 rounded-lg border-red-200 text-red-700 hover:bg-red-50"
                >
                  Scollega
                </Button>
              </form>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              Nessuna casella collegata per questo studio. Se vuoi inviare
              pacchetti alla segreteria e solleciti direttamente dall&apos;app,
              autorizza una Gmail di studio (sola autorizzazione invio, nessuna
              lettura delle email in ingresso).
            </p>
            <a href="/api/google/connect">
              <Button
                type="button"
                className="h-10 rounded-lg bg-primary-600 font-semibold shadow-md hover:bg-primary-700"
              >
                Collega Gmail Invio Studio
              </Button>
            </a>
          </div>
        )}
      </div>

      {isDefaultEuroansa ? <DriveMigrationPanel /> : null}

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <p className="mb-4 text-xs font-semibold uppercase tracking-wide text-slate-500">
          Configurazione studio
        </p>
        <form action={updateSettingsAction} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="brokerName" className="font-semibold">
              Firma email di default
            </Label>
            <Input
              id="brokerName"
              name="brokerName"
              defaultValue={settings?.brokerName ?? "Broker"}
              required
              className="h-10 rounded-lg"
            />
            <p className="text-xs text-slate-500">
              Usata in firma se la pratica non ha un broker assegnato. Con
              broker assegnato la mail usa il suo nome profilo.
            </p>
          </div>
          <div className="space-y-2">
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
              className="h-10 rounded-lg"
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              name="autoSendToSecretary"
              defaultChecked={settings?.autoSendToSecretary ?? true}
              className="size-4 rounded border-slate-300"
            />
            Invio automatico a segreteria quando la checklist è completa
          </label>
          <div className="space-y-2">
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
              className="h-10 rounded-lg"
            />
            <p className="text-xs text-slate-500">
              Fallback se un utente non ha ancora la quota in Utenti. Le quote
              si personalizzano nella sezione <strong>Utenti</strong>.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="provenanceOptions" className="font-semibold">
              Provenienze / agenzie (una per riga)
            </Label>
            <textarea
              id="provenanceOptions"
              name="provenanceOptions"
              rows={10}
              defaultValue={provenances}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
            />
            <p className="text-xs text-slate-500">
              Compaiono nella tendina Provenienza di ogni pratica di questo
              studio.
            </p>
          </div>
          <Button
            type="submit"
            className="h-10 rounded-lg bg-primary-600 font-semibold shadow-md hover:bg-primary-700"
          >
            Salva
          </Button>
        </form>
      </div>

      <ChangeOwnPasswordCard />
    </div>
  );
}
