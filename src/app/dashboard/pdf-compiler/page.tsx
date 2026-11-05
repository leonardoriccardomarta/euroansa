import { Metadata } from "next";
import { requireSession } from "@/lib/auth";
import { PdfCompilerSection } from "@/components/pdf-compiler/PdfCompilerSection";

export const metadata: Metadata = {
  title: "Compilatore Moduli PDF | ProntoPratica Euroansa",
  description: "Workspace autonomo per la compilazione automatica e universale di polizze, modulistica Euroansa e questionari bancari.",
};

export default async function PdfCompilerPage({
  searchParams,
}: {
  searchParams: Promise<{ applicationId?: string }>;
}) {
  await requireSession();
  const { applicationId } = await searchParams;

  return (
    <div className="space-y-6">
      <PdfCompilerSection initialApplicationId={applicationId} />
    </div>
  );
}
