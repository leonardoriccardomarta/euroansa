import { Metadata } from "next";
import {
  getClientFoldersForCompilerAction,
  getPracticeDossierAction,
} from "@/actions/pdf-compiler";
import { PdfCompilerSection } from "@/components/pdf-compiler/PdfCompilerSection";
import { DEFAULT_EUROANSA_STUDIO_ID } from "@/lib/config/studio-config";
import { requireSession } from "@/lib/auth";
import type { PracticeMasterDossier } from "@/lib/pdf/dossier-aggregator";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Compilazione documenti | ProntoPratica",
  description:
    "Compilazione automatica di moduli PDF (AcroForm e scansioni) con rilevamento spazi firma e scontorno automatico foto firma cliente.",
};

export default async function PdfCompilerPage({
  searchParams,
}: {
  searchParams: Promise<{ applicationId?: string }>;
}) {
  const session = await requireSession();
  const { applicationId } = await searchParams;

  const initialClients = await getClientFoldersForCompilerAction();
  const selectedId =
    (applicationId &&
      initialClients.find((c) => c.id === applicationId)?.id) ||
    initialClients[0]?.id ||
    "";

  let initialDossier: PracticeMasterDossier | null = null;
  if (selectedId) {
    const dossierRes = await getPracticeDossierAction(selectedId);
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
        signaturesEnabled={session.studioId === DEFAULT_EUROANSA_STUDIO_ID}
      />
    </div>
  );
}
