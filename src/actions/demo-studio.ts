"use server";

import { randomBytes } from "crypto";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { db } from "@/db";
import {
  applications,
  documents,
  studios,
  users,
  type DocumentType,
  type ExtractedDocumentData,
} from "@/db/schema";
import { createStudioFromCentraleAction } from "@/actions/centrale";
import { getAppBaseUrl } from "@/lib/app-url";
import { hashPassword, requireSuperAdmin } from "@/lib/auth";
import { resolveStudioStorageFolders } from "@/lib/config/studio-config";
import { clearAllGoogleConnections } from "@/lib/google/auth";
import { refreshApplicationState } from "@/lib/pipeline";
import {
  getStudioConfigAndFolder,
  upsertStudioSettings,
} from "@/lib/studio-context";
import {
  practiceStoragePrefix,
  uploadPracticeFile,
  uploadRelazioneFile,
} from "@/lib/storage/blob";
import { TUTORIAL_REQUIRED_DOCS } from "@/lib/tutorial";

const DEMO_STUDIO_NAME = "Studio Demo";
const DEMO_ADMIN_EMAIL = "demo@prontopratica.app";
const DEMO_SECRETARY_EMAIL = "supporto@prontopratica.app";
const DEMO_CLIENT_NAME = "Mario Rossi";
const DEMO_CLIENT_EMAIL = "supporto@prontopratica.app";
/** Codice fiscale di fantasia (non appartiene a una persona reale). */
const DEMO_FISCAL_CODE = "RSSMRA85T10F205Z";

type DemoDoc = {
  type: DocumentType;
  title: string;
  fileName: string;
  lines: string[];
  folder: "persona" | "immobile";
  extracted: ExtractedDocumentData;
};

const DEMO_DOCS: DemoDoc[] = [
  {
    type: "CARTA_IDENTITA",
    title: "CARTA DI IDENTITA (FAC-SIMILE DEMO)",
    fileName: "ROSSI_CartaIdentita.pdf",
    lines: [
      "Cognome: ROSSI",
      "Nome: MARIO",
      "Luogo e data di nascita: Milano (MI) - 10/12/1985",
      `Codice fiscale: ${DEMO_FISCAL_CODE}`,
      "Residenza: Via Giuseppe Verdi 18, 20121 Milano (MI)",
      "Validita fino al: 10/12/2031",
    ],
    folder: "persona",
    extracted: {
      firstName: "Mario",
      lastName: "Rossi",
      fiscalCode: DEMO_FISCAL_CODE,
      expiryDate: "2031-12-10",
    },
  },
  {
    type: "TESSERA_SANITARIA",
    title: "TESSERA SANITARIA (FAC-SIMILE DEMO)",
    fileName: "ROSSI_TesseraSanitaria.pdf",
    lines: [
      "Cognome: ROSSI",
      "Nome: MARIO",
      `Codice fiscale: ${DEMO_FISCAL_CODE}`,
      "Scadenza tessera: 30/06/2030",
    ],
    folder: "persona",
    extracted: {
      firstName: "Mario",
      lastName: "Rossi",
      fiscalCode: DEMO_FISCAL_CODE,
      expiryDate: "2030-06-30",
    },
  },
  ...([
    ["BUSTA_PAGA_1", "Ottobre 2026", "2026-10", "ROSSI_BustaPaga_10_2026.pdf"],
    ["BUSTA_PAGA_2", "Novembre 2026", "2026-11", "ROSSI_BustaPaga_11_2026.pdf"],
    ["BUSTA_PAGA_3", "Dicembre 2026", "2026-12", "ROSSI_BustaPaga_12_2026.pdf"],
  ] as const).map(
    ([type, label, ref, fileName]): DemoDoc => ({
      type,
      title: `CEDOLINO PAGA - ${label} (DEMO)`,
      fileName,
      lines: [
        "Datore di lavoro: Acme Demo S.r.l. - Milano",
        "Dipendente: ROSSI MARIO - Tempo Indeterminato",
        `Codice fiscale: ${DEMO_FISCAL_CODE}`,
        "Netto in busta: 2.150,00 EUR",
        "Trattenute finanziamenti / cessioni: 0,00 EUR",
      ],
      folder: "persona",
      extracted: {
        firstName: "Mario",
        lastName: "Rossi",
        fiscalCode: DEMO_FISCAL_CODE,
        referenceMonth: ref,
        netSalary: 2150,
        loanDeductions: 0,
      },
    }),
  ),
  {
    type: "MODELLO_CUD",
    title: "CERTIFICAZIONE UNICA 2026 (DEMO)",
    fileName: "ROSSI_Modello_CU.pdf",
    lines: [
      "Percipiente: ROSSI MARIO",
      `Codice fiscale: ${DEMO_FISCAL_CODE}`,
      "Redditi di lavoro dipendente tempo indeterminato: 36.500,00 EUR",
      "Ritenute IRPEF operate: 7.420,00 EUR",
    ],
    folder: "persona",
    extracted: {
      firstName: "Mario",
      lastName: "Rossi",
      fiscalCode: DEMO_FISCAL_CODE,
      grossIncomeAnnual: 36500,
    },
  },
  {
    type: "ESTRATTO_CONTO",
    title: "ESTRATTO CONTO TRIMESTRALE (DEMO)",
    fileName: "ROSSI_EC_BancaDemoItalia.pdf",
    lines: [
      "Istituto: Banca Demo Italia S.p.A.",
      "Intestatario conto: ROSSI MARIO",
      `Codice fiscale: ${DEMO_FISCAL_CODE}`,
      "Saldo finale al 31/12/2026: 24.800,00 EUR",
    ],
    folder: "persona",
    extracted: {
      firstName: "Mario",
      lastName: "Rossi",
      fiscalCode: DEMO_FISCAL_CODE,
      bankName: "Banca Demo Italia",
    },
  },
  {
    type: "LISTA_MOVIMENTI_3_MESI",
    title: "LISTA MOVIMENTI ULTIMI 3 MESI (DEMO)",
    fileName: "ROSSI_ListaMovimenti_BancaDemoItalia.pdf",
    lines: [
      "Istituto: Banca Demo Italia S.p.A.",
      "Intestatario: ROSSI MARIO",
      "Accredito stipendio Ottobre/Novembre/Dicembre: +2.150,00 EUR/mese",
      "Saldo disponibile: 24.800,00 EUR",
    ],
    folder: "persona",
    extracted: {
      firstName: "Mario",
      lastName: "Rossi",
      fiscalCode: DEMO_FISCAL_CODE,
      bankName: "Banca Demo Italia",
    },
  },
  {
    type: "ATTO_IMMOBILE",
    title: "PROPOSTA DI ACQUISTO IMMOBILE (DEMO)",
    fileName: "ROSSI_Atto_Provenienza.pdf",
    lines: [
      "Immobile ad uso abitativo: Via Giuseppe Verdi 18, Milano (MI)",
      "Prezzo di compravendita concordato: 240.000,00 EUR",
      "Importo mutuo richiesto: 180.000,00 EUR (LTV 75%)",
      "Acquirente proponente: ROSSI MARIO",
    ],
    folder: "immobile",
    extracted: {
      firstName: "Mario",
      lastName: "Rossi",
      fiscalCode: DEMO_FISCAL_CODE,
      propertyDetail: "Appartamento Via Giuseppe Verdi 18, Milano",
    },
  },
];

async function makeSimplePdf(title: string, lines: string[]): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595, 842]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  page.drawText(title, { x: 50, y: 780, size: 18, font: bold });
  let y = 735;
  for (const line of lines) {
    page.drawText(line, { x: 50, y, size: 12, font });
    y -= 24;
  }
  page.drawText("DOCUMENTO FAC-SIMILE GENERATO PER AMBIENTE DEMO — DATI DI FANTASIA", {
    x: 50,
    y: 60,
    size: 10,
    font: bold,
    color: rgb(0.65, 0.12, 0.12),
  });
  return Buffer.from(await pdf.save());
}

function randomPassword(): string {
  return `Demo-${randomBytes(6).toString("base64url")}`;
}

/**
 * Crea (o rigenera) lo "Studio Demo" per il video di verifica Google OAuth:
 * - Studio isolato senza dati reali
 * - Account Admin pronto (demo@prontopratica.app + password generata)
 * - Pratica completa "Mario Rossi" con cartelle, 9 PDF fac-simile e Relazione Broker già allegata
 *   così il flusso OAuth `gmail.send` ("Invia a segreteria") è testabile subito in 1 click.
 */
export async function createDemoStudioAction(): Promise<
  | {
      ok: true;
      studioId: string;
      studioName: string;
      adminEmail: string;
      adminPassword: string;
      applicationId: string;
    }
  | { error: string }
> {
  await requireSuperAdmin();

  const password = randomPassword();

  let [studio] = await db
    .select()
    .from(studios)
    .where(eq(studios.name, DEMO_STUDIO_NAME))
    .limit(1);

  if (!studio) {
    const created = await createStudioFromCentraleAction({
      name: DEMO_STUDIO_NAME,
      city: "Milano",
      maxBrokers: 3,
      secretaryEmail: DEMO_SECRETARY_EMAIL,
      billingStatus: "exempt",
      generateAdminInvite: false,
      adminName: "Demo Admin",
      adminEmail: DEMO_ADMIN_EMAIL,
      adminPassword: password,
    });
    if ("error" in created) return { error: created.error };
    [studio] = await db
      .select()
      .from(studios)
      .where(eq(studios.id, created.studioId))
      .limit(1);
  } else if (studio.billingStatus !== "exempt") {
    await db
      .update(studios)
      .set({ billingStatus: "exempt", updatedAt: new Date() })
      .where(eq(studios.id, studio.id));
  }
  if (!studio) return { error: "Studio demo non trovato dopo la creazione." };

  // Imposta autoSendToSecretary=false così la pratica resta pronta da inviare manualmente nel video
  await upsertStudioSettings(studio.id, {
    secretaryEmail: DEMO_SECRETARY_EMAIL,
    brokerName: DEMO_STUDIO_NAME,
    autoSendToSecretary: false,
    collaboratorSharePercent: 0.35,
  });

  // Assicura account Admin con password fresca e guida iniziale già completata (nessun popup di blocco per i reviewer)
  const passwordHash = await hashPassword(password);
  const now = new Date();
  const [admin] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.email, DEMO_ADMIN_EMAIL), eq(users.studioId, studio.id)))
    .limit(1);
  let adminId: string;
  if (admin) {
    await db
      .update(users)
      .set({ passwordHash, isActive: true, tutorialCompletedAt: now })
      .where(eq(users.id, admin.id));
    adminId = admin.id;
  } else {
    const [clash] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, DEMO_ADMIN_EMAIL))
      .limit(1);
    if (clash) {
      return { error: `L'email ${DEMO_ADMIN_EMAIL} è già usata da un altro studio.` };
    }
    const [insertedAdmin] = await db
      .insert(users)
      .values({
        studioId: studio.id,
        email: DEMO_ADMIN_EMAIL,
        name: "Demo Admin",
        passwordHash,
        role: "ADMIN",
        isActive: true,
        payoutSharePercent: 0.3,
        overrideOnOthersPercent: 0,
        tutorialCompletedAt: now,
      })
      .returning({ id: users.id });
    if (!insertedAdmin) return { error: "Creazione admin demo fallita." };
    adminId = insertedAdmin.id;
  }

  // Pulisce eventuale collegamento Google precedente dello Studio Demo così il flusso OAuth parte pulito
  await clearAllGoogleConnections(studio.id);

  // Rimuove eventuali vecchie pratiche demo nello Studio Demo
  await db
    .delete(applications)
    .where(
      and(
        eq(applications.studioId, studio.id),
        eq(applications.clientName, DEMO_CLIENT_NAME),
      ),
    );

  const studioCfg = await getStudioConfigAndFolder(studio.id);
  const folders = resolveStudioStorageFolders({
    config: studioCfg.config,
    isDefaultEuroansa: false,
    clientName: DEMO_CLIENT_NAME,
  });
  const personFolder =
    folders.find((f) => /DOC/i.test(f)) ?? folders[0] ?? "ROSSI DOC";
  const propertyFolder =
    folders.find((f) => /IMMOBILE/i.test(f)) ?? personFolder;

  const [app] = await db
    .insert(applications)
    .values({
      clientName: DEMO_CLIENT_NAME,
      clientEmail: DEMO_CLIENT_EMAIL,
      clientFiscalCode: DEMO_FISCAL_CODE,
      applicantFiscalCodes: [DEMO_FISCAL_CODE],
      employmentType: "DIPENDENTE_INDETERMINATO",
      status: "COMPLETA_DA_INOLTRARE",
      requiredDocumentTypes: TUTORIAL_REQUIRED_DOCS,
      storageFolders: folders,
      brokerId: adminId,
      studioId: studio.id,
      isTest: false,
      driveFolderUrl: null,
      driveFolderId: null,
    })
    .returning({ id: applications.id });
  if (!app) return { error: "Creazione pratica demo fallita." };

  await db
    .update(applications)
    .set({
      driveFolderId: practiceStoragePrefix(app.id),
      driveFolderUrl: `${getAppBaseUrl()}/dashboard/files/${app.id}`,
    })
    .where(eq(applications.id, app.id));

  const errors: string[] = [];
  for (const d of DEMO_DOCS) {
    const subfolder = d.folder === "immobile" ? propertyFolder : personFolder;
    try {
      const buffer = await makeSimplePdf(d.title, d.lines);
      const uploaded = await uploadPracticeFile({
        applicationId: app.id,
        subfolder,
        fileName: d.fileName,
        mimeType: "application/pdf",
        buffer,
      });
      const [row] = await db
        .insert(documents)
        .values({
          applicationId: app.id,
          rawFileName: d.fileName,
          renamedFileName: d.fileName,
          documentType: d.type,
          driveFileId: uploaded.pathname,
          storageSubfolder: subfolder,
          isValid: true,
          analysisStatus: "done",
          fileSize: buffer.length,
          extractedData: d.extracted,
          validationIssues: [],
        })
        .returning({ id: documents.id });
      if (row) {
        await db
          .update(documents)
          .set({ driveFileUrl: `/api/files/${row.id}` })
          .where(eq(documents.id, row.id));
      }
    } catch (err) {
      errors.push(`${d.fileName}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  if (errors.length === DEMO_DOCS.length) {
    return { error: `Upload file demo fallito: ${errors[0]}` };
  }

  // Allega anche la Relazione Broker fac-simile così "Invia a segreteria" è subito sbloccato
  try {
    const relBuffer = await makeSimplePdf(
      "RELAZIONE ISTRUTTORIA BROKER (DEMO)",
      [
        "Studio: Studio Demo - Milano",
        "Richiedente: ROSSI MARIO (CF: RSSMRA85T10F205Z)",
        "Inquadramento: Dipendente a tempo indeterminato - Netto mensile 2.150,00 EUR",
        "Operazione: Acquisto prima casa a Milano - Prezzo 240.000 EUR - Mutuo 180.000 EUR (LTV 75%)",
        "Esito pre-valutazione: pratica completa e regolare per invio in segreteria.",
      ],
    );
    const relUploaded = await uploadRelazioneFile({
      applicationId: app.id,
      clientName: DEMO_CLIENT_NAME,
      fileName: "Relazione_Broker_Mario_Rossi_Demo.pdf",
      mimeType: "application/pdf",
      buffer: relBuffer,
    });
    await db
      .update(applications)
      .set({
        relazioneStorageKey: relUploaded.pathname,
        relazioneFileName:
          relUploaded.pathname.split("/").pop() ??
          "Relazione_Broker_Mario_Rossi_Demo.pdf",
        relazioneUploadedAt: new Date(),
      })
      .where(eq(applications.id, app.id));
  } catch (err) {
    console.error("demo relazione upload failed", err);
  }

  await refreshApplicationState(app.id);

  revalidatePath("/dashboard/centrale");
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/files");
  return {
    ok: true,
    studioId: studio.id,
    studioName: DEMO_STUDIO_NAME,
    adminEmail: DEMO_ADMIN_EMAIL,
    adminPassword: password,
    applicationId: app.id,
  };
}
