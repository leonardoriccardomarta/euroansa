import { Metadata } from "next";
import {
  getClientFoldersForCompilerAction,
  getPracticeDossierAction,
} from "@/actions/pdf-compiler";
import { PdfCompilerSection } from "@/components/pdf-compiler/PdfCompilerSection";
import { DEFAULT_EUROANSA_STUDIO_ID } from "@/lib/config/studio-config";
import { requireSession } from "@/lib/auth";
import { getStudioConfigAndFolder } from "@/lib/studio-context";
import type { PracticeMasterDossier } from "@/lib/pdf/dossier-aggregator";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Compila documenti",
  description:
    "Compila automaticamente i moduli PDF della pratica con i dati del cliente e salva il documento nella cartella dedicata.",
};

export default async function PdfCompilerPage({
  searchParams,
}: {
  searchParams: Promise<{ applicationId?: string }>;
}) {
  const session = await requireSession();
  const { applicationId } = await searchParams;

  const [initialClients, studioCfg] = await Promise.all([
    getClientFoldersForCompilerAction(),
    getStudioConfigAndFolder(session.studioId),
  ]);

  const selectedId =
    (applicationId &&
      initialClients.find((c) => c.id === applicationId)?.id) ||
    initialClients[0]?.id ||
    "";

  let initialDossier: PracticeMasterDossier | null = null;
  if (selectedId) {
    const dossierRes = await getPracticeDossierAction(selectedId, false, true);
    if (dossierRes.ok) {
      initialDossier = dossierRes.dossier;
    }
  }

  return (
    <div className="space-y-6">
      <PdfCompilerSection
        initialApplicationId={selectedId || applicationId}
        initialClients={initialClients}
        initialDossier={initialDossier}
        defaultOfficeFolder={studioCfg.officeFolderName}
        signaturesEnabled={session.studioId === DEFAULT_EUROANSA_STUDIO_ID}
      />
    </div>
  );
}
