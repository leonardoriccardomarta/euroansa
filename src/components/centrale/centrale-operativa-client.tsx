"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  Check,
  CheckSquare,
  Copy,
  CreditCard,
  FileCheck2,
  FolderTree,
  KeyRound,
  Landmark,
  Link2,
  Loader2,
  LogIn,
  Plus,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { switchSuperAdminStudioAction } from "@/actions/auth";
import { createDemoStudioAction } from "@/actions/demo-studio";
import {
  centraleCreateStudioUserAction,
  centraleDeleteUserAction,
  centraleResetUserPasswordAction,
  centraleToggleUserActiveAction,
  createStudioFromCentraleAction,
  createStudioInviteAction,
  deleteStudioFromCentraleAction,
  deleteStudioInviteAction,
  toggleStudioInviteAction,
  updateStudioDetailsAndConfigAction,
} from "@/actions/centrale";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  formatEurFromCents,
  type StudioBillingSnapshot,
} from "@/lib/billing/studio-billing";
import { SHEET_SECTIONS } from "@/lib/config/documents";
import {
  DEFAULT_EUROANSA_STUDIO_ID,
  DEFAULT_STUDIO_COUPLE_TEMPLATE,
  DEFAULT_STUDIO_SINGLE_TEMPLATE,
  resolveStudioOfficeFolderName,
  type StudioCustomConfig,
} from "@/lib/config/studio-config";
import {
  CentraleBankIntelligencePanel,
  type CatalogRecentUpdateItem,
} from "@/components/centrale/centrale-bank-intelligence-panel";
import type {
  DocumentType,
  StudioBillingPaymentMethodMode,
  StudioBillingStatus,
} from "@/db/schema";
import { cn } from "@/lib/utils";

export interface CentraleStudioUserItem {
  id: string;
  name: string;
  email: string;
  role: "SUPER_ADMIN" | "ADMIN" | "BROKER";
  isActive: boolean;
  payoutSharePercent: number;
  createdAtIso: string;
}

export interface CentraleStudioInviteItem {
  id: string;
  code: string;
  role: "SUPER_ADMIN" | "ADMIN" | "BROKER";
  label: string | null;
  maxUses: number;
  usedCount: number;
  isActive: boolean;
  createdAtIso: string;
}

export interface CentraleStudioItem {
  id: string;
  name: string;
  slug: string;
  city: string;
  isActive: boolean;
  maxBrokers: number;
  config: StudioCustomConfig;
  createdAtIso: string;
  secretaryEmail: string;
  brokerCount: number;
  adminCount: number;
  applicationCount: number;
  rogitateCount: number;
  billing: StudioBillingSnapshot;
  users: CentraleStudioUserItem[];
  invites: CentraleStudioInviteItem[];
  activeBankSlugs: string[];
  customBankNames: string[];
}

export interface CentraleSeedBankOption {
  slug: string;
  bankName: string;
}

type StudioConfigTab = "users" | "folders" | "docs" | "banks" | "general";

const UNIQUE_DOC_ITEMS = (() => {
  const seen = new Set<string>();
  const out: Array<{
    primaryType: DocumentType;
    allTypes: DocumentType[];
    defaultLabel: string;
    group: string;
  }> = [];
  for (const sec of SHEET_SECTIONS) {
    const group = sec.subtitle ? `${sec.title} · ${sec.subtitle}` : sec.title;
    for (const item of sec.items) {
      const primary = item.types[0]!;
      if (seen.has(primary)) continue;
      seen.add(primary);
      out.push({
        primaryType: primary,
        allTypes: item.types,
        defaultLabel: item.label,
        group,
      });
    }
  }
  return out;
})();

const ALL_DOC_TYPES = Array.from(
  new Set(UNIQUE_DOC_ITEMS.flatMap((i) => i.allTypes)),
);

function parseLines(raw: string): string[] {
  return raw
    .split(/\r?\n|,/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function CentraleOperativaClient({
  activeStudioId,
  baseUrl,
  stripeConfigured = false,
  studios,
  seedBanks,
  recentBankUpdates = [],
}: {
  activeStudioId: string;
  baseUrl: string;
  stripeConfigured?: boolean;
  studios: CentraleStudioItem[];
  seedBanks: CentraleSeedBankOption[];
  recentBankUpdates?: CatalogRecentUpdateItem[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  // Creazione Nuovo Studio
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newCity, setNewCity] = useState("Milano");
  const [newMaxBrokers, setNewMaxBrokers] = useState(5);
  const [newSecretaryEmail, setNewSecretaryEmail] = useState("");
  const [newTrialDays, setNewTrialDays] = useState(0);
  const [newSetupFeeEur, setNewSetupFeeEur] = useState(2000);
  const [newMonthlyFeeEur, setNewMonthlyFeeEur] = useState(300);
  const [newPaymentMethodMode, setNewPaymentMethodMode] =
    useState<StudioBillingPaymentMethodMode>("sepa_only");
  const [newOfficeFolder, setNewOfficeFolder] = useState("MODULI STUDIO");
  const [newSingleTplText, setNewSingleTplText] = useState(
    DEFAULT_STUDIO_SINGLE_TEMPLATE.join("\n"),
  );
  const [newCoupleTplText, setNewCoupleTplText] = useState(
    DEFAULT_STUDIO_COUPLE_TEMPLATE.join("\n"),
  );
  const [newSelectedDocTypes, setNewSelectedDocTypes] = useState<
    DocumentType[]
  >(ALL_DOC_TYPES);
  const [newSelectedBanks, setNewSelectedBanks] = useState<string[]>(
    seedBanks.map((b) => b.slug),
  );
  const [newCustomBanksText, setNewCustomBanksText] = useState("");
  const [newCreateDirectAdmin, setNewCreateDirectAdmin] = useState(false);
  const [newAdminName, setNewAdminName] = useState("");
  const [newAdminEmail, setNewAdminEmail] = useState("");
  const [newAdminPassword, setNewAdminPassword] = useState("");
  const [newGenerateInvite, setNewGenerateInvite] = useState(true);
  const [creatingDemo, setCreatingDemo] = useState(false);
  const [createdBanner, setCreatedBanner] = useState<{
    studioName: string;
    inviteUrl: string | null;
    adminEmail: string | null;
    adminPassword?: string | null;
    demoStudioId?: string | null;
  } | null>(null);

  // Pannello modifica studio esistente
  const [editingStudioId, setEditingStudioId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<StudioConfigTab>("users");
  const [studioToDelete, setStudioToDelete] =
    useState<CentraleStudioItem | null>(null);

  // Stati form di modifica studio
  const [editName, setEditName] = useState("");
  const [editCity, setEditCity] = useState("");
  const [editIsActive, setEditIsActive] = useState(true);
  const [editMaxBrokers, setEditMaxBrokers] = useState(5);
  const [editSecretaryEmail, setEditSecretaryEmail] = useState("");
  const [editTrialDays, setEditTrialDays] = useState(0);
  const [editSetupFeeEur, setEditSetupFeeEur] = useState(2000);
  const [editMonthlyFeeEur, setEditMonthlyFeeEur] = useState(300);
  const [editPaymentMethodMode, setEditPaymentMethodMode] =
    useState<StudioBillingPaymentMethodMode>("sepa_only");
  const [editBillingStatus, setEditBillingStatus] =
    useState<StudioBillingStatus>("trialing");
  const [editOfficeFolder, setEditOfficeFolder] = useState("");
  const [editSingleTplText, setEditSingleTplText] = useState("");
  const [editCoupleTplText, setEditCoupleTplText] = useState("");
  const [editDocTypes, setEditDocTypes] = useState<DocumentType[]>([]);
  const [editDocLabels, setEditDocLabels] = useState<
    Partial<Record<DocumentType, string>>
  >({});
  const [editBankSlugs, setEditBankSlugs] = useState<string[]>([]);
  const [editCustomBanksText, setEditCustomBanksText] = useState("");

  // Creazione utente / invito nello studio aperto
  const [uName, setUName] = useState("");
  const [uEmail, setUEmail] = useState("");
  const [uPassword, setUPassword] = useState("");
  const [uRole, setURole] = useState<"ADMIN" | "BROKER">("ADMIN");
  const [uShare, setUShare] = useState(30);
  const [resetPwdUserId, setResetPwdUserId] = useState<string | null>(null);
  const [resetPwdValue, setResetPwdValue] = useState("");
  const [invRole, setInvRole] = useState<"ADMIN" | "BROKER">("ADMIN");
  const [invLabel, setInvLabel] = useState("");
  const [invMaxUses, setInvMaxUses] = useState(1);

  const editingStudio = studios.find((s) => s.id === editingStudioId) ?? null;

  const totalStudios = studios.length;
  const activeStudiosCount = studios.filter((s) => s.isActive).length;
  const totalBrokers = studios.reduce((acc, s) => acc + s.brokerCount, 0);
  const totalApps = studios.reduce((acc, s) => acc + s.applicationCount, 0);
  const totalRogitate = studios.reduce((acc, s) => acc + s.rogitateCount, 0);
  const activeMrrCents = studios.reduce((acc, s) => {
    if (
      s.billing.status === "active" ||
      s.billing.status === "sepa_processing"
    ) {
      return acc + s.billing.monthlyFeeCents;
    }
    return acc;
  }, 0);
  const paidStudiosCount = studios.filter(
    (s) =>
      s.billing.status === "active" || s.billing.status === "sepa_processing",
  ).length;

  function inviteLinkForCode(code: string): string {
    const origin =
      typeof window !== "undefined" ? window.location.origin : baseUrl;
    return `${origin.replace(/\/$/, "")}/signup?code=${encodeURIComponent(code)}`;
  }

  function copyText(text: string, label: string) {
    navigator.clipboard
      .writeText(text)
      .then(() => toast.success(`${label} copiato negli appunti!`))
      .catch(() => toast.error("Impossibile copiare negli appunti"));
  }

  function openStudioEditor(studio: CentraleStudioItem, tab: StudioConfigTab = "users") {
    const isDefaultEuro = studio.id === DEFAULT_EUROANSA_STUDIO_ID;
    const cfg = studio.config ?? {};
    setEditingStudioId(studio.id);
    setActiveTab(tab);
    setEditName(studio.name);
    setEditCity(studio.city);
    setEditIsActive(studio.isActive);
    setEditMaxBrokers(studio.maxBrokers);
    setEditSecretaryEmail(studio.secretaryEmail);
    setEditTrialDays(studio.billing.trialDays);
    setEditSetupFeeEur(studio.billing.setupFeeEur);
    setEditMonthlyFeeEur(studio.billing.monthlyFeeEur);
    setEditPaymentMethodMode(studio.billing.paymentMethodMode);
    setEditBillingStatus(studio.billing.status);
    setEditOfficeFolder(resolveStudioOfficeFolderName(cfg, isDefaultEuro));
    setEditSingleTplText(
      (cfg.singleSubfoldersTemplate && cfg.singleSubfoldersTemplate.length > 0
        ? cfg.singleSubfoldersTemplate
        : isDefaultEuro
          ? ["{COGNOME} DOC", "BANCA", "IMMOBILE", "EUROANSA"]
          : DEFAULT_STUDIO_SINGLE_TEMPLATE
      ).join("\n"),
    );
    setEditCoupleTplText(
      (cfg.coupleSubfoldersTemplate && cfg.coupleSubfoldersTemplate.length > 0
        ? cfg.coupleSubfoldersTemplate
        : isDefaultEuro
          ? ["{COGNOME_1} DOC", "{COGNOME_2} DOC", "BANCA", "IMMOBILE", "EUROANSA"]
          : DEFAULT_STUDIO_COUPLE_TEMPLATE
      ).join("\n"),
    );
    setEditDocTypes(
      cfg.enabledDocumentTypes && cfg.enabledDocumentTypes.length > 0
        ? cfg.enabledDocumentTypes
        : ALL_DOC_TYPES,
    );
    setEditDocLabels(cfg.customDocumentLabels ?? {});
    setEditBankSlugs(
      studio.activeBankSlugs.length > 0
        ? studio.activeBankSlugs
        : seedBanks.map((b) => b.slug),
    );
    setEditCustomBanksText(studio.customBankNames.join("\n"));
    setResetPwdUserId(null);
    setResetPwdValue("");
  }

  function handleEnterStudio(studioId: string, studioName: string) {
    startTransition(async () => {
      const res = await switchSuperAdminStudioAction(studioId);
      if ("error" in res && res.error) {
        toast.error(res.error);
        return;
      }
      toast.success(`Contesto attivo su "${studioName}"`);
      router.push("/dashboard");
      router.refresh();
    });
  }

  function handleCreateStudio(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await createStudioFromCentraleAction({
        name: newName,
        city: newCity,
        maxBrokers: newMaxBrokers,
        secretaryEmail: newSecretaryEmail,
        trialDays: newTrialDays,
        setupFeeEur: newSetupFeeEur,
        monthlyFeeEur: newMonthlyFeeEur,
        billingPaymentMethodMode: newPaymentMethodMode,
        officeFolderName: newOfficeFolder,
        singleSubfolders: parseLines(newSingleTplText),
        coupleSubfolders: parseLines(newCoupleTplText),
        enabledDocumentTypes:
          newSelectedDocTypes.length === ALL_DOC_TYPES.length
            ? []
            : newSelectedDocTypes,
        enabledBankSlugs: newSelectedBanks,
        customBankNames: parseLines(newCustomBanksText),
        generateAdminInvite: newGenerateInvite,
        ...(newCreateDirectAdmin
          ? {
              adminName: newAdminName,
              adminEmail: newAdminEmail,
              adminPassword: newAdminPassword,
            }
          : {}),
      });

      if ("error" in res) {
        toast.error(res.error);
        return;
      }

      setCreatedBanner({
        studioName: newName.trim(),
        inviteUrl: res.inviteCode ? inviteLinkForCode(res.inviteCode) : null,
        adminEmail: res.adminCreatedEmail,
      });
      setCreateOpen(false);
      setNewName("");
      setNewAdminName("");
      setNewAdminEmail("");
      setNewAdminPassword("");
      toast.success("Nuovo studio creato e configurato!");
      router.refresh();
    });
  }

  function handleCreateDemoStudio() {
    setCreatingDemo(true);
    startTransition(async () => {
      try {
        const res = await createDemoStudioAction();
        if ("error" in res) {
          toast.error(res.error);
          return;
        }
        setCreatedBanner({
          studioName: res.studioName,
          inviteUrl: null,
          adminEmail: res.adminEmail,
          adminPassword: res.adminPassword,
          demoStudioId: res.studioId,
        });
        toast.success(
          "Studio Demo pronto con pratica finta Mario Rossi (9 PDF + Relazione)!",
        );
        router.refresh();
      } finally {
        setCreatingDemo(false);
      }
    });
  }

  function handleSaveStudioConfig() {
    if (!editingStudio) return;
    startTransition(async () => {
      const res = await updateStudioDetailsAndConfigAction({
        studioId: editingStudio.id,
        name: editName,
        city: editCity,
        isActive: editIsActive,
        maxBrokers: editMaxBrokers,
        secretaryEmail: editSecretaryEmail,
        trialDays: editTrialDays,
        setupFeeEur: editSetupFeeEur,
        monthlyFeeEur: editMonthlyFeeEur,
        billingPaymentMethodMode: editPaymentMethodMode,
        billingStatus: editBillingStatus,
        officeFolderName: editOfficeFolder,
        singleSubfolders: parseLines(editSingleTplText),
        coupleSubfolders: parseLines(editCoupleTplText),
        enabledDocumentTypes:
          editDocTypes.length === ALL_DOC_TYPES.length ? [] : editDocTypes,
        customDocumentLabels: editDocLabels,
        enabledBankSlugs: editBankSlugs,
        customBankNames: parseLines(editCustomBanksText),
      });
      if ("error" in res) {
        toast.error(res.error);
        return;
      }
      toast.success(`Configurazione "${editName}" salvata!`);
      router.refresh();
    });
  }

  function handleConfirmDeleteStudio() {
    if (!studioToDelete) return;
    const target = studioToDelete;
    startTransition(async () => {
      const res = await deleteStudioFromCentraleAction({
        studioId: target.id,
      });
      if ("error" in res) {
        toast.error(res.error);
        return;
      }
      if (editingStudioId === target.id) {
        setEditingStudioId(null);
      }
      setStudioToDelete(null);
      toast.success(`Studio "${res.deletedName}" eliminato definitivamente.`);
      router.refresh();
    });
  }

  function toggleDocItem(
    allTypes: DocumentType[],
    list: DocumentType[],
    setter: (next: DocumentType[]) => void,
  ) {
    const isOn = allTypes.some((t) => list.includes(t));
    if (isOn) {
      setter(list.filter((t) => !allTypes.includes(t)));
    } else {
      setter(Array.from(new Set([...list, ...allTypes])));
    }
  }

  return (
    <div className="space-y-8">
      {/* Header Centrale Operativa */}
      <div className="flex flex-col gap-3.5 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:rounded-2xl sm:p-6">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[10px] font-bold text-indigo-800 sm:gap-2 sm:px-3 sm:py-1 sm:text-xs">
            <ShieldCheck className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
            Centrale Operativa Super-Admin · Multi-Studio SRLS
          </div>
          <h1 className="mt-1.5 text-xl font-extrabold tracking-tight text-slate-950 sm:mt-2 sm:text-3xl">
            Gestione Studi, Inviti &amp; Personalizzazioni
          </h1>
          <p className="mt-1 text-xs text-slate-600 sm:text-sm">
            Crea nuovi studi con link di invito o account Admin pronti, personalizza
            sottocartelle, checklist documenti, banche e limiti broker senza toccare i
            dati esistenti di Euroansa Inzago.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
          <Button
            type="button"
            variant="outline"
            disabled={pending || creatingDemo}
            onClick={handleCreateDemoStudio}
            className="h-9 flex-1 gap-1.5 rounded-xl border-amber-300 bg-amber-50 px-3 font-bold text-amber-900 hover:bg-amber-100 sm:h-11 sm:flex-none sm:gap-2 sm:px-4"
          >
            {creatingDemo ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin sm:h-4 sm:w-4" />
            ) : (
              <Sparkles className="h-3.5 w-3.5 text-amber-600 sm:h-4 sm:w-4" />
            )}
            {creatingDemo ? "Creazione Demo..." : "Crea Studio Demo"}
          </Button>

          <Button
            type="button"
            onClick={() => setCreateOpen((prev) => !prev)}
            className="h-9 flex-1 gap-1.5 rounded-xl bg-primary-600 px-3.5 font-bold text-white shadow-sm hover:bg-primary-700 sm:h-11 sm:flex-none sm:gap-2 sm:px-5 sm:shadow-md"
          >
            <Plus className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            {createOpen ? "Chiudi Nuovo Studio" : "Nuovo Studio"}
          </Button>
        </div>
      </div>

      {/* KPI globali + MRR Stripe */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-4">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 sm:text-xs">
            Studi Attivi
          </p>
          <p className="mt-1 text-lg font-extrabold text-slate-900 sm:text-2xl">
            {activeStudiosCount}{" "}
            <span className="text-xs font-medium text-slate-500 sm:text-sm">
              / {totalStudios}
            </span>
          </p>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 shadow-xs sm:p-4">
          <div className="flex items-center justify-between gap-1">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-800 sm:text-xs">
              MRR Netto ({paidStudiosCount} paganti)
            </p>
            <span
              className={cn(
                "h-2 w-2 rounded-full",
                stripeConfigured ? "bg-emerald-500" : "bg-amber-400",
              )}
              title={
                stripeConfigured
                  ? "Stripe collegato"
                  : "STRIPE_SECRET_KEY da inserire su Vercel"
              }
            />
          </div>
          <p className="mt-1 text-lg font-extrabold text-emerald-900 sm:text-2xl">
            {formatEurFromCents(activeMrrCents)}
            <span className="text-xs font-medium text-emerald-700">
              /mese + IVA
            </span>
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-4">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 sm:text-xs">
            Totale Broker Piattaforma
          </p>
          <p className="mt-1 text-lg font-extrabold text-slate-900 sm:text-2xl">
            {totalBrokers}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-4">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 sm:text-xs">
            Pratiche Totali
          </p>
          <p className="mt-1 text-lg font-extrabold text-slate-900 sm:text-2xl">
            {totalApps}
          </p>
        </div>
        <div className="col-span-2 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-4 lg:col-span-1">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 sm:text-xs">
            Pratiche Rogitate
          </p>
          <p className="mt-1 text-lg font-extrabold text-emerald-700 sm:text-2xl">
            {totalRogitate}
          </p>
        </div>
      </div>

      {/* Motore Aggiornamento Intelligente Policy & Pre-scoring Banche */}
      <CentraleBankIntelligencePanel recentUpdates={recentBankUpdates} />

      {/* Banner riepilogo appena creato */}
      {createdBanner ? (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-5 shadow-xs">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-2">
              <p className="text-sm font-bold text-emerald-900">
                Studio &ldquo;{createdBanner.studioName}&rdquo; pronto!
              </p>
              {createdBanner.adminEmail ? (
                <p className="text-xs text-emerald-800">
                  Email Admin: <strong>{createdBanner.adminEmail}</strong>
                </p>
              ) : null}
              {createdBanner.adminPassword ? (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-xs text-emerald-800">Password Admin:</span>
                  <code className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-xs font-bold text-emerald-950">
                    {createdBanner.adminPassword}
                  </code>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      copyText(
                        `${createdBanner.adminEmail}\n${createdBanner.adminPassword}`,
                        "Credenziali Studio Demo",
                      )
                    }
                    className="gap-1.5 border-emerald-300 bg-white text-emerald-900"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copia Credenziali
                  </Button>
                  {createdBanner.demoStudioId ? (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() =>
                        handleEnterStudio(
                          createdBanner.demoStudioId!,
                          createdBanner.studioName,
                        )
                      }
                      className="gap-1.5 bg-emerald-700 text-white hover:bg-emerald-800"
                    >
                      <LogIn className="h-3.5 w-3.5" />
                      Entra nello Studio Demo
                    </Button>
                  ) : null}
                </div>
              ) : null}
              {createdBanner.demoStudioId ? (
                <p className="text-xs text-emerald-800">
                  Pratica fac-simile <strong>Mario Rossi</strong> già creata con 9 PDF finti e Relazione Broker allegata (pronta per collegare Google e cliccare &ldquo;Invia a segreteria&rdquo; nel video).
                </p>
              ) : null}
              {createdBanner.inviteUrl ? (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <code className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-emerald-950">
                    {createdBanner.inviteUrl}
                  </code>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      copyText(createdBanner.inviteUrl!, "Link invito")
                    }
                    className="gap-1.5 border-emerald-300 bg-white text-emerald-900"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copia Link Invito
                  </Button>
                </div>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => setCreatedBanner(null)}
              className="rounded-lg p-1 text-emerald-700 hover:bg-emerald-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : null}

      {/* Form Creazione Nuovo Studio */}
      {createOpen ? (
        <form
          onSubmit={handleCreateStudio}
          className="space-y-6 rounded-2xl border-2 border-primary-200 bg-white p-6 shadow-md"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-lg font-bold text-slate-900">
              Crea &amp; Personalizza Nuovo Studio
            </h2>
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase text-slate-600">
                Nome Studio *
              </Label>
              <Input
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Es. Studio Credito Milano"
                className="h-10"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase text-slate-600">
                Città (default luogo PDF)
              </Label>
              <Input
                value={newCity}
                onChange={(e) => setNewCity(e.target.value)}
                placeholder="Milano"
                className="h-10"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase text-slate-600">
                Max Broker inclusi
              </Label>
              <Input
                type="number"
                min={1}
                max={500}
                value={newMaxBrokers}
                onChange={(e) => setNewMaxBrokers(Number(e.target.value) || 5)}
                className="h-10"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase text-slate-600">
                Email segreteria studio
              </Label>
              <Input
                type="email"
                value={newSecretaryEmail}
                onChange={(e) => setNewSecretaryEmail(e.target.value)}
                placeholder="segreteria@studio.it"
                className="h-10"
              />
            </div>
          </div>

          {/* Piano Economico Dinamico Stripe & Giorni di Prova */}
          <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold uppercase text-emerald-900">
                <CreditCard className="h-4 w-4 text-emerald-600" />
                Prezzi Dinamici Stripe (Netti + IVA 22% Auto) &amp; Giorni di
                Prova
              </div>
              <span className="text-[11px] font-medium text-emerald-800">
                Inserisci prezzi netti: Stripe aggiunge +22% IVA al Checkout a 0€
                di commissioni extra
              </span>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-800">
                  Giorni di prova (0 = paga subito)
                </Label>
                <Input
                  type="number"
                  min={0}
                  max={365}
                  value={newTrialDays}
                  onChange={(e) =>
                    setNewTrialDays(Math.max(0, Number(e.target.value) || 0))
                  }
                  className="h-9 bg-white"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-800">
                  Setup Netto (€ + IVA · 1° mese incl.)
                </Label>
                <Input
                  type="number"
                  min={0}
                  step={50}
                  value={newSetupFeeEur}
                  onChange={(e) =>
                    setNewSetupFeeEur(Math.max(0, Number(e.target.value) || 0))
                  }
                  className="h-9 bg-white"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-800">
                  Canone Netto dal 2° mese (€/mese + IVA)
                </Label>
                <Input
                  type="number"
                  min={0}
                  step={10}
                  value={newMonthlyFeeEur}
                  onChange={(e) =>
                    setNewMonthlyFeeEur(
                      Math.max(0, Number(e.target.value) || 0),
                    )
                  }
                  className="h-9 bg-white"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-800">
                  Metodo Pagamento Stripe
                </Label>
                <select
                  value={newPaymentMethodMode}
                  onChange={(e) =>
                    setNewPaymentMethodMode(
                      e.target.value === "sepa_and_card"
                        ? "sepa_and_card"
                        : "sepa_only",
                    )
                  }
                  className="h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800"
                >
                  <option value="sepa_only">
                    Solo Addebito SEPA / IBAN (~5€ comm.)
                  </option>
                  <option value="sepa_and_card">
                    Addebito SEPA (IBAN) + Carta
                  </option>
                </select>
              </div>
            </div>
          </div>

          {/* Sezione sottocartelle */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase text-slate-700">
              <FolderTree className="h-4 w-4 text-primary-600" />
              Struttura Sottocartelle Pratica
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">
                  Nome cartella moduli studio (placeholder {"{STUDIO}"})
                </Label>
                <Input
                  value={newOfficeFolder}
                  onChange={(e) => setNewOfficeFolder(e.target.value)}
                  placeholder="MODULI STUDIO"
                  className="h-9 bg-white"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">
                  Sottocartelle Pratica Singola (1 per riga)
                </Label>
                <textarea
                  rows={4}
                  value={newSingleTplText}
                  onChange={(e) => setNewSingleTplText(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white p-2 font-mono text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">
                  Sottocartelle Pratica Coppia (1 per riga)
                </Label>
                <textarea
                  rows={4}
                  value={newCoupleTplText}
                  onChange={(e) => setNewCoupleTplText(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white p-2 font-mono text-xs"
                />
              </div>
            </div>
          </div>

          {/* Documenti & Banche rapidi */}
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-bold uppercase text-slate-700">
                  <CheckSquare className="h-4 w-4 text-primary-600" />
                  Documenti Checklist ({newSelectedDocTypes.length}/{ALL_DOC_TYPES.length})
                </span>
                <div className="flex gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setNewSelectedDocTypes(ALL_DOC_TYPES)}
                    className="font-semibold text-primary-700 hover:underline"
                  >
                    Tutti
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewSelectedDocTypes(["CARTA_IDENTITA", "TESSERA_SANITARIA"])}
                    className="font-semibold text-slate-600 hover:underline"
                  >
                    Solo Base
                  </button>
                </div>
              </div>
              <div className="max-h-52 space-y-1 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2.5">
                {UNIQUE_DOC_ITEMS.map((item) => {
                  const active = item.allTypes.some((t) =>
                    newSelectedDocTypes.includes(t),
                  );
                  return (
                    <label
                      key={item.primaryType}
                      className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs hover:bg-slate-50"
                    >
                      <input
                        type="checkbox"
                        checked={active}
                        onChange={() =>
                          toggleDocItem(
                            item.allTypes,
                            newSelectedDocTypes,
                            setNewSelectedDocTypes,
                          )
                        }
                        className="h-3.5 w-3.5 accent-primary-600"
                      />
                      <span className="flex-1 truncate font-medium text-slate-800">
                        {item.defaultLabel}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {item.group.split("·")[1]?.trim() || "Anagrafica/Extra"}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-bold uppercase text-slate-700">
                  <Landmark className="h-4 w-4 text-primary-600" />
                  Banche Convenzionate ({newSelectedBanks.length}/{seedBanks.length})
                </span>
                <div className="flex gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setNewSelectedBanks(seedBanks.map((b) => b.slug))}
                    className="font-semibold text-primary-700 hover:underline"
                  >
                    Tutte
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewSelectedBanks([])}
                    className="font-semibold text-slate-600 hover:underline"
                  >
                    Nessuna
                  </button>
                </div>
              </div>
              <div className="grid max-h-36 grid-cols-2 gap-1.5 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2.5 sm:grid-cols-3">
                {seedBanks.map((bank) => {
                  const checked = newSelectedBanks.includes(bank.slug);
                  return (
                    <label
                      key={bank.slug}
                      className="flex cursor-pointer items-center gap-1.5 rounded px-1 py-0.5 text-xs hover:bg-slate-50"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setNewSelectedBanks((prev) =>
                            checked
                              ? prev.filter((s) => s !== bank.slug)
                              : [...prev, bank.slug],
                          )
                        }
                        className="h-3.5 w-3.5 accent-primary-600"
                      />
                      <span className="truncate font-medium text-slate-800">
                        {bank.bankName}
                      </span>
                    </label>
                  );
                })}
              </div>
              <Input
                value={newCustomBanksText}
                onChange={(e) => setNewCustomBanksText(e.target.value)}
                placeholder="Banche extra personalizzate separate da virgola (es. Banca Sella, Fineco)"
                className="h-9 bg-white text-xs"
              />
            </div>
          </div>

          {/* Accesso Admin: Link Invito e/o Credenziali Dirette */}
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase text-indigo-900">
                <Link2 className="h-4 w-4 text-indigo-600" />
                Accesso Admin Studio
              </div>
              <div className="flex flex-wrap gap-4 text-xs font-semibold text-slate-700">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newGenerateInvite}
                    onChange={(e) => setNewGenerateInvite(e.target.checked)}
                    className="h-3.5 w-3.5 accent-indigo-600"
                  />
                  Genera Link di Invito (/signup)
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newCreateDirectAdmin}
                    onChange={(e) => setNewCreateDirectAdmin(e.target.checked)}
                    className="h-3.5 w-3.5 accent-indigo-600"
                  />
                  Crea anche Account Admin subito
                </label>
              </div>
            </div>

            {newCreateDirectAdmin ? (
              <div className="grid gap-3 pt-1 sm:grid-cols-3">
                <Input
                  required={newCreateDirectAdmin}
                  value={newAdminName}
                  onChange={(e) => setNewAdminName(e.target.value)}
                  placeholder="Nome Admin Studio *"
                  className="h-9 bg-white text-xs"
                />
                <Input
                  required={newCreateDirectAdmin}
                  type="email"
                  value={newAdminEmail}
                  onChange={(e) => setNewAdminEmail(e.target.value)}
                  placeholder="admin@studio.it *"
                  className="h-9 bg-white text-xs"
                />
                <Input
                  required={newCreateDirectAdmin}
                  type="password"
                  minLength={8}
                  value={newAdminPassword}
                  onChange={(e) => setNewAdminPassword(e.target.value)}
                  placeholder="Password provvisoria (min 8 car.) *"
                  className="h-9 bg-white text-xs"
                />
              </div>
            ) : null}
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCreateOpen(false)}
            >
              Annulla
            </Button>
            <Button
              type="submit"
              disabled={pending}
              className="gap-2 bg-primary-600 font-bold hover:bg-primary-700"
            >
              <Check className="h-4 w-4" />
              {pending ? "Creazione in corso..." : "Crea Studio e Genera Accesso"}
            </Button>
          </div>
        </form>
      ) : null}

      {/* Elenco Studi */}
      <div className="space-y-4">
        {studios.map((studio) => {
          const isDefaultEuro = studio.id === DEFAULT_EUROANSA_STUDIO_ID;
          const isCurrentContext = studio.id === activeStudioId;
          const isExpanded = editingStudioId === studio.id;
          const latestActiveInvite = studio.invites.find(
            (i) => i.isActive && i.usedCount < i.maxUses,
          );

          return (
            <div
              key={studio.id}
              className={cn(
                "rounded-2xl border bg-white p-5 shadow-xs transition",
                isCurrentContext
                  ? "border-primary-400 ring-2 ring-primary-100"
                  : "border-slate-200",
              )}
            >
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Building2 className="h-5 w-5 text-primary-600" />
                    <h3 className="text-lg font-extrabold text-slate-900">
                      {studio.name}
                    </h3>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                      {studio.city}
                    </span>
                    {isDefaultEuro ? (
                      <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                        Studio Storico · Dati preservati
                      </span>
                    ) : null}
                    {isCurrentContext ? (
                      <span className="rounded-full border border-primary-200 bg-primary-50 px-2.5 py-0.5 text-[11px] font-bold text-primary-800">
                        Contesto attivo ora
                      </span>
                    ) : null}
                    <span
                      className={cn(
                        "rounded-full px-2.5 py-0.5 text-[11px] font-bold",
                        studio.isActive
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-red-100 text-red-800",
                      )}
                    >
                      {studio.isActive ? "Attivo" : "Sospeso"}
                    </span>
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold",
                        studio.billing.badgeTone === "emerald"
                          ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                          : studio.billing.badgeTone === "indigo"
                            ? "border-indigo-300 bg-indigo-50 text-indigo-800"
                            : studio.billing.badgeTone === "red"
                              ? "border-red-300 bg-red-50 text-red-800"
                              : studio.billing.badgeTone === "slate"
                                ? "border-slate-200 bg-slate-100 text-slate-700"
                                : "border-amber-300 bg-amber-50 text-amber-900",
                      )}
                    >
                      <CreditCard className="h-3 w-3" />
                      {studio.billing.badgeLabel}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
                    <span className="flex items-center gap-1">
                      <Users className="h-3.5 w-3.5 text-slate-400" />
                      Admin: <strong>{studio.adminCount}</strong> · Broker:{" "}
                      <strong>
                        {studio.brokerCount} / {studio.maxBrokers}
                      </strong>
                    </span>
                    <span className="flex items-center gap-1">
                      <FileCheck2 className="h-3.5 w-3.5 text-slate-400" />
                      Pratiche: <strong>{studio.applicationCount}</strong> (
                      {studio.rogitateCount} rogitate)
                    </span>
                    <span className="flex items-center gap-1">
                      <Landmark className="h-3.5 w-3.5 text-slate-400" />
                      Banche:{" "}
                      <strong>
                        {studio.activeBankSlugs.length +
                          studio.customBankNames.length || seedBanks.length}
                      </strong>
                    </span>
                    {studio.billing.status !== "exempt" ? (
                      <span className="flex items-center gap-1 font-medium text-slate-700">
                        <CreditCard className="h-3.5 w-3.5 text-emerald-600" />
                        Setup:{" "}
                        <strong>
                          {formatEurFromCents(studio.billing.setupFeeCents)} +
                          IVA
                        </strong>{" "}
                        · Mensile:{" "}
                        <strong>
                          {formatEurFromCents(studio.billing.monthlyFeeCents)}
                          /mese + IVA
                        </strong>
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {latestActiveInvite ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        copyText(
                          inviteLinkForCode(latestActiveInvite.code),
                          `Link invito (${latestActiveInvite.code})`,
                        )
                      }
                      className="h-9 gap-1.5 rounded-lg border-indigo-200 bg-indigo-50/50 text-xs font-semibold text-indigo-800 hover:bg-indigo-100"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Copia Link Invito
                    </Button>
                  ) : null}

                  {!isDefaultEuro ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => openStudioEditor(studio, "general")}
                      className="h-9 gap-1.5 rounded-lg border-emerald-200 bg-emerald-50/40 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
                    >
                      <CreditCard className="h-3.5 w-3.5 text-emerald-700" />
                      Prezzi &amp; Prova
                    </Button>
                  ) : null}

                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      isExpanded
                        ? setEditingStudioId(null)
                        : openStudioEditor(studio, "users")
                    }
                    className="h-9 gap-1.5 rounded-lg text-xs font-semibold"
                  >
                    <Settings2 className="h-3.5 w-3.5" />
                    {isExpanded ? "Chiudi Configurazione" : "Personalizza & Utenti"}
                  </Button>

                  <Button
                    type="button"
                    size="sm"
                    disabled={pending}
                    onClick={() => handleEnterStudio(studio.id, studio.name)}
                    className="h-9 gap-1.5 rounded-lg bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    Entra nello Studio
                  </Button>

                  {!isDefaultEuro ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={pending}
                      onClick={() => setStudioToDelete(studio)}
                      title={`Elimina definitivamente lo studio ${studio.name}`}
                      className="h-9 gap-1 rounded-lg border-red-200 px-2.5 text-xs font-semibold text-red-600 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Elimina
                    </Button>
                  ) : null}
                </div>
              </div>

              {/* Pannello espandibile configurazione & gestione */}
              {isExpanded && editingStudio ? (
                <div className="mt-5 space-y-5 border-t border-slate-200 pt-5">
                  <div className="flex flex-wrap gap-1.5 border-b border-slate-100 pb-3">
                    {(
                      [
                        ["users", "Admin, Broker & Inviti", Users],
                        ["folders", "Sottocartelle", FolderTree],
                        ["docs", "Documenti Checklist", CheckSquare],
                        ["banks", "Banche Studio", Landmark],
                        ["general", "Piano, Billing & Prova", CreditCard],
                      ] as const
                    ).map(([tabKey, tabLabel, Icon]) => (
                      <button
                        key={tabKey}
                        type="button"
                        onClick={() => setActiveTab(tabKey)}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition",
                          activeTab === tabKey
                            ? "bg-primary-600 text-white"
                            : "bg-slate-100 text-slate-700 hover:bg-slate-200",
                        )}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        {tabLabel}
                      </button>
                    ))}
                  </div>

                  {/* TAB 1: UTENTI & INVITI */}
                  {activeTab === "users" ? (
                    <div className="grid gap-6 lg:grid-cols-2">
                      {/* Utenti esistenti + crea utente */}
                      <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                        <p className="text-xs font-bold uppercase text-slate-700">
                          Utenti dello Studio ({editingStudio.users.length})
                        </p>

                        <div className="max-h-72 space-y-2 overflow-y-auto">
                          {editingStudio.users.map((u) => (
                            <div
                              key={u.id}
                              className="space-y-2 rounded-lg border border-slate-200 bg-white p-3 text-xs"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="font-bold text-slate-900">
                                    {u.name}{" "}
                                    <span
                                      className={cn(
                                        "ml-1 rounded px-1.5 py-0.5 text-[10px] font-bold",
                                        u.role === "ADMIN"
                                          ? "bg-indigo-100 text-indigo-800"
                                          : u.role === "SUPER_ADMIN"
                                            ? "bg-amber-100 text-amber-800"
                                            : "bg-slate-100 text-slate-700",
                                      )}
                                    >
                                      {u.role}
                                    </span>
                                  </p>
                                  <p className="truncate text-slate-500">
                                    {u.email}
                                    {!u.isActive ? " · SOSPESO" : ""}
                                  </p>
                                </div>

                                {u.role !== "SUPER_ADMIN" ? (
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setResetPwdUserId(
                                          resetPwdUserId === u.id ? null : u.id,
                                        );
                                        setResetPwdValue("");
                                      }}
                                      className="rounded border border-slate-200 px-2 py-1 text-[11px] font-semibold hover:bg-slate-50"
                                    >
                                      <KeyRound className="inline h-3 w-3 mr-1" />
                                      Password
                                    </button>
                                    <button
                                      type="button"
                                      disabled={pending}
                                      onClick={() => {
                                        startTransition(async () => {
                                          const r =
                                            await centraleToggleUserActiveAction(
                                              {
                                                userId: u.id,
                                                isActive: !u.isActive,
                                              },
                                            );
                                          if ("error" in r) toast.error(r.error);
                                          else {
                                            toast.success(
                                              u.isActive
                                                ? "Utente sospeso"
                                                : "Utente riattivato",
                                            );
                                            router.refresh();
                                          }
                                        });
                                      }}
                                      className="rounded border border-slate-200 px-2 py-1 text-[11px] font-semibold hover:bg-slate-50"
                                    >
                                      {u.isActive ? "Sospendi" : "Riattiva"}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={pending}
                                      onClick={() => {
                                        startTransition(async () => {
                                          const r =
                                            await centraleDeleteUserAction({
                                              userId: u.id,
                                            });
                                          if ("error" in r) toast.error(r.error);
                                          else {
                                            toast.success("Utente eliminato");
                                            router.refresh();
                                          }
                                        });
                                      }}
                                      className="rounded border border-red-200 p-1 text-red-600 hover:bg-red-50"
                                      title="Elimina utente"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                ) : null}
                              </div>

                              {resetPwdUserId === u.id ? (
                                <div className="flex items-center gap-2 border-t border-slate-100 pt-2">
                                  <Input
                                    type="password"
                                    minLength={6}
                                    value={resetPwdValue}
                                    onChange={(e) =>
                                      setResetPwdValue(e.target.value)
                                    }
                                    placeholder="Nuova password (min 6 car.)"
                                    className="h-8 text-xs"
                                  />
                                  <Button
                                    type="button"
                                    size="sm"
                                    disabled={pending || resetPwdValue.length < 6}
                                    onClick={() => {
                                      startTransition(async () => {
                                        const r =
                                          await centraleResetUserPasswordAction({
                                            userId: u.id,
                                            newPassword: resetPwdValue,
                                          });
                                        if ("error" in r) toast.error(r.error);
                                        else {
                                          toast.success("Password aggiornata!");
                                          setResetPwdUserId(null);
                                          setResetPwdValue("");
                                        }
                                      });
                                    }}
                                    className="h-8 text-xs"
                                  >
                                    Salva
                                  </Button>
                                </div>
                              ) : null}
                            </div>
                          ))}
                        </div>

                        {/* Crea utente diretto in questo studio */}
                        <div className="space-y-2 border-t border-slate-200 pt-3">
                          <p className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                            <UserPlus className="h-3.5 w-3.5 text-primary-600" />
                            Crea Admin o Broker direttamente
                          </p>
                          <div className="grid gap-2 sm:grid-cols-2">
                            <Input
                              value={uName}
                              onChange={(e) => setUName(e.target.value)}
                              placeholder="Nome e Cognome"
                              className="h-9 bg-white text-xs"
                            />
                            <Input
                              type="email"
                              value={uEmail}
                              onChange={(e) => setUEmail(e.target.value)}
                              placeholder="Email login"
                              className="h-9 bg-white text-xs"
                            />
                            <Input
                              type="password"
                              value={uPassword}
                              onChange={(e) => setUPassword(e.target.value)}
                              placeholder="Password (min 6 car.)"
                              className="h-9 bg-white text-xs"
                            />
                            <div className="flex gap-2">
                              <select
                                value={uRole}
                                onChange={(e) =>
                                  setURole(
                                    e.target.value === "BROKER"
                                      ? "BROKER"
                                      : "ADMIN",
                                  )
                                }
                                className="h-9 flex-1 rounded-md border border-slate-200 bg-white px-2 text-xs font-semibold"
                              >
                                <option value="ADMIN">ADMIN Studio</option>
                                <option value="BROKER">BROKER</option>
                              </select>
                              {uRole === "BROKER" ? (
                                <Input
                                  type="number"
                                  min={0}
                                  max={100}
                                  value={uShare}
                                  onChange={(e) =>
                                    setUShare(Number(e.target.value) || 30)
                                  }
                                  className="h-9 w-16 bg-white text-xs"
                                  title="Quota %"
                                />
                              ) : null}
                            </div>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            disabled={pending}
                            onClick={() => {
                              startTransition(async () => {
                                const r = await centraleCreateStudioUserAction({
                                  studioId: editingStudio.id,
                                  name: uName,
                                  email: uEmail,
                                  password: uPassword,
                                  role: uRole,
                                  payoutSharePercent: uShare,
                                });
                                if ("error" in r) toast.error(r.error);
                                else {
                                  toast.success("Utente creato nello studio!");
                                  setUName("");
                                  setUEmail("");
                                  setUPassword("");
                                  router.refresh();
                                }
                              });
                            }}
                            className="h-8 bg-primary-600 text-xs font-bold hover:bg-primary-700"
                          >
                            Aggiungi Utente
                          </Button>
                        </div>
                      </div>

                      {/* Codici e Link Invito stile notary */}
                      <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                        <p className="flex items-center gap-1.5 text-xs font-bold uppercase text-slate-700">
                          <Link2 className="h-3.5 w-3.5 text-indigo-600" />
                          Link &amp; Codici Invito (/signup)
                        </p>

                        <div className="max-h-72 space-y-2 overflow-y-auto">
                          {editingStudio.invites.length === 0 ? (
                            <p className="rounded-lg border border-dashed border-slate-300 bg-white p-4 text-center text-xs text-slate-500">
                              Nessun link invito ancora generato.
                            </p>
                          ) : (
                            editingStudio.invites.map((inv) => {
                              const url = inviteLinkForCode(inv.code);
                              return (
                                <div
                                  key={inv.id}
                                  className="space-y-1.5 rounded-lg border border-slate-200 bg-white p-3 text-xs"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                      <code className="font-mono font-bold text-slate-900">
                                        {inv.code}
                                      </code>
                                      <span className="ml-2 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
                                        {inv.role}
                                      </span>
                                      <span className="ml-2 text-slate-500">
                                        Usi: {inv.usedCount}/{inv.maxUses}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => copyText(url, "Link invito")}
                                        className="rounded border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-100"
                                      >
                                        <Copy className="inline h-3 w-3 mr-1" />
                                        Copia Link
                                      </button>
                                      <button
                                        type="button"
                                        disabled={pending}
                                        onClick={() => {
                                          startTransition(async () => {
                                            await toggleStudioInviteAction(
                                              inv.id,
                                              !inv.isActive,
                                            );
                                            router.refresh();
                                          });
                                        }}
                                        className="rounded border border-slate-200 px-2 py-1 text-[11px] font-semibold"
                                      >
                                        {inv.isActive ? "Disattiva" : "Attiva"}
                                      </button>
                                      <button
                                        type="button"
                                        disabled={pending}
                                        onClick={() => {
                                          startTransition(async () => {
                                            await deleteStudioInviteAction(inv.id);
                                            router.refresh();
                                          });
                                        }}
                                        className="rounded border border-red-200 p-1 text-red-600 hover:bg-red-50"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                  {inv.label ? (
                                    <p className="text-[11px] text-slate-500">
                                      {inv.label}
                                    </p>
                                  ) : null}
                                </div>
                              );
                            })
                          )}
                        </div>

                        <div className="space-y-2 border-t border-slate-200 pt-3">
                          <p className="text-xs font-bold text-slate-800">
                            Genera Nuovo Link Invito
                          </p>
                          <div className="grid gap-2 sm:grid-cols-3">
                            <select
                              value={invRole}
                              onChange={(e) =>
                                setInvRole(
                                  e.target.value === "BROKER" ? "BROKER" : "ADMIN",
                                )
                              }
                              className="h-9 rounded-md border border-slate-200 bg-white px-2 text-xs font-semibold"
                            >
                              <option value="ADMIN">ADMIN Studio</option>
                              <option value="BROKER">BROKER Studio</option>
                            </select>
                            <Input
                              value={invLabel}
                              onChange={(e) => setInvLabel(e.target.value)}
                              placeholder="Etichetta (opzionale)"
                              className="h-9 bg-white text-xs"
                            />
                            <Input
                              type="number"
                              min={1}
                              max={50}
                              value={invMaxUses}
                              onChange={(e) =>
                                setInvMaxUses(Number(e.target.value) || 1)
                              }
                              title="Numero massimo utilizzi"
                              className="h-9 bg-white text-xs"
                            />
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            disabled={pending}
                            onClick={() => {
                              startTransition(async () => {
                                const r = await createStudioInviteAction({
                                  studioId: editingStudio.id,
                                  role: invRole,
                                  label: invLabel,
                                  maxUses: invMaxUses,
                                });
                                if ("error" in r && r.error) toast.error(r.error);
                                else if ("invite" in r && r.invite) {
                                  const link = inviteLinkForCode(r.invite.code);
                                  copyText(link, "Nuovo link invito");
                                  setInvLabel("");
                                  router.refresh();
                                }
                              });
                            }}
                            className="h-8 bg-indigo-600 text-xs font-bold hover:bg-indigo-700"
                          >
                            Genera &amp; Copia Link
                          </Button>
                        </div>
                      </div>
                    </div>
                  ) : null}

                  {/* TAB 2: SOTTOCARTELLE */}
                  {activeTab === "folders" ? (
                    <div className="space-y-4">
                      <p className="text-xs text-slate-600">
                        Placeholder disponibili:{" "}
                        <code className="rounded bg-slate-100 px-1">{"{COGNOME}"}</code>,{" "}
                        <code className="rounded bg-slate-100 px-1">{"{COGNOME_1}"}</code>,{" "}
                        <code className="rounded bg-slate-100 px-1">{"{COGNOME_2}"}</code>,{" "}
                        <code className="rounded bg-slate-100 px-1">{"{STUDIO}"}</code>.
                        Le modifiche si applicano alle nuove pratiche create nello studio.
                      </p>
                      <div className="grid gap-4 md:grid-cols-3">
                        <div className="space-y-1.5">
                          <Label className="text-xs font-bold">
                            Nome cartella moduli studio
                          </Label>
                          <Input
                            value={editOfficeFolder}
                            onChange={(e) => setEditOfficeFolder(e.target.value)}
                            className="h-10"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-xs font-bold">
                            Sottocartelle Pratica Singola (1 per riga)
                          </Label>
                          <textarea
                            rows={5}
                            value={editSingleTplText}
                            onChange={(e) => setEditSingleTplText(e.target.value)}
                            className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 font-mono text-xs"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-xs font-bold">
                            Sottocartelle Pratica Coppia (1 per riga)
                          </Label>
                          <textarea
                            rows={5}
                            value={editCoupleTplText}
                            onChange={(e) => setEditCoupleTplText(e.target.value)}
                            className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 font-mono text-xs"
                          />
                        </div>
                      </div>
                    </div>
                  ) : null}

                  {/* TAB 3: DOCUMENTI CHECKLIST */}
                  {activeTab === "docs" ? (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs text-slate-600">
                          Scegli quali documenti compaiono nella checklist di questo studio
                          e personalizza eventuali nomi.
                        </p>
                        <div className="flex gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => setEditDocTypes(ALL_DOC_TYPES)}
                            className="font-bold text-primary-700 hover:underline"
                          >
                            Seleziona Tutti
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setEditDocTypes([
                                "CARTA_IDENTITA",
                                "TESSERA_SANITARIA",
                              ])
                            }
                            className="font-bold text-slate-600 hover:underline"
                          >
                            Solo Anagrafica Base
                          </button>
                        </div>
                      </div>
                      <div className="grid max-h-96 gap-2 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
                        {UNIQUE_DOC_ITEMS.map((item) => {
                          const checked = item.allTypes.some((t) =>
                            editDocTypes.includes(t),
                          );
                          const customLbl = editDocLabels[item.primaryType] ?? "";
                          return (
                            <div
                              key={item.primaryType}
                              className="space-y-1.5 rounded-lg border border-slate-200 bg-white p-2.5 text-xs"
                            >
                              <label className="flex cursor-pointer items-center gap-2 font-semibold text-slate-800">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    toggleDocItem(
                                      item.allTypes,
                                      editDocTypes,
                                      setEditDocTypes,
                                    )
                                  }
                                  className="h-3.5 w-3.5 accent-primary-600"
                                />
                                <span className="truncate">{item.defaultLabel}</span>
                              </label>
                              {checked ? (
                                <Input
                                  value={customLbl}
                                  onChange={(e) =>
                                    setEditDocLabels((prev) => ({
                                      ...prev,
                                      [item.primaryType]: e.target.value,
                                    }))
                                  }
                                  placeholder="Etichetta custom (opzionale)"
                                  className="h-7 text-[11px]"
                                />
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}

                  {/* TAB 4: BANCHE STUDIO */}
                  {activeTab === "banks" ? (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs text-slate-600">
                          Scegli gli istituti bancari visibili nella scheda Banche di{" "}
                          <strong>{editingStudio.name}</strong>.
                        </p>
                        <div className="flex gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() =>
                              setEditBankSlugs(seedBanks.map((b) => b.slug))
                            }
                            className="font-bold text-primary-700 hover:underline"
                          >
                            Tutte ({seedBanks.length})
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditBankSlugs([])}
                            className="font-bold text-slate-600 hover:underline"
                          >
                            Nessuna
                          </button>
                        </div>
                      </div>
                      <div className="grid max-h-60 grid-cols-2 gap-2 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-4">
                        {seedBanks.map((bank) => {
                          const checked = editBankSlugs.includes(bank.slug);
                          return (
                            <label
                              key={bank.slug}
                              className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium hover:bg-slate-50"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setEditBankSlugs((prev) =>
                                    checked
                                      ? prev.filter((s) => s !== bank.slug)
                                      : [...prev, bank.slug],
                                  )
                                }
                                className="h-3.5 w-3.5 accent-primary-600"
                              />
                              <span className="truncate">{bank.bankName}</span>
                            </label>
                          );
                        })}
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-bold">
                          Banche personalizzate extra (una per riga)
                        </Label>
                        <textarea
                          rows={3}
                          value={editCustomBanksText}
                          onChange={(e) => setEditCustomBanksText(e.target.value)}
                          placeholder="Es. Banca Sella&#10;Fineco Bank"
                          className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs"
                        />
                      </div>
                    </div>
                  ) : null}

                  {/* TAB 5: PIANO, BILLING STRIPE & IMPOSTAZIONI STUDIO */}
                  {activeTab === "general" ? (
                    <div className="space-y-5">
                      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        <div className="space-y-1.5">
                          <Label className="text-xs font-bold">Nome Studio</Label>
                          <Input
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="h-10"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-xs font-bold">Città</Label>
                          <Input
                            value={editCity}
                            onChange={(e) => setEditCity(e.target.value)}
                            className="h-10"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-xs font-bold">
                            Limite Massimo Broker
                          </Label>
                          <Input
                            type="number"
                            min={1}
                            max={500}
                            value={editMaxBrokers}
                            onChange={(e) =>
                              setEditMaxBrokers(Number(e.target.value) || 5)
                            }
                            className="h-10"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-xs font-bold">
                            Email Segreteria Studio
                          </Label>
                          <Input
                            type="email"
                            value={editSecretaryEmail}
                            onChange={(e) =>
                              setEditSecretaryEmail(e.target.value)
                            }
                            className="h-10"
                          />
                        </div>
                      </div>

                      {!isDefaultEuro ? (
                        <div className="space-y-4 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="flex items-center gap-2 text-xs font-bold uppercase text-emerald-950">
                              <CreditCard className="h-4 w-4 text-emerald-600" />
                              Prezzi Dinamici Stripe (Netti + IVA 22% Auto) &amp;
                              Stato Abbonamento
                            </p>
                            {editingStudio.billing.stripeCustomerId ? (
                              <code className="rounded bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                                Stripe: {editingStudio.billing.stripeCustomerId}
                              </code>
                            ) : null}
                          </div>

                          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                            <div className="space-y-1.5">
                              <Label className="text-xs font-bold text-slate-800">
                                Giorni totali di prova (0 = termina ora)
                              </Label>
                              <Input
                                type="number"
                                min={0}
                                max={365}
                                value={editTrialDays}
                                onChange={(e) =>
                                  setEditTrialDays(
                                    Math.max(
                                      0,
                                      Math.round(Number(e.target.value) || 0),
                                    ),
                                  )
                                }
                                className="h-9 bg-white"
                              />
                              <div className="flex flex-wrap gap-1 pt-0.5">
                                <button
                                  type="button"
                                  onClick={() => setEditTrialDays(0)}
                                  className="rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-900 hover:bg-amber-100"
                                >
                                  0 gg (Termina ora)
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditTrialDays(7)}
                                  className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100"
                                >
                                  7 gg
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditTrialDays((d) => Math.max(0, d + 1))
                                  }
                                  className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100"
                                >
                                  +1 gg
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditTrialDays((d) => Math.max(0, d + 7))
                                  }
                                  className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100"
                                >
                                  +7 gg
                                </button>
                              </div>
                            </div>

                            <div className="space-y-1.5">
                              <Label className="text-xs font-bold text-slate-800">
                                Setup Netto (€ + IVA · 1° mese incl.)
                              </Label>
                              <Input
                                type="number"
                                min={0}
                                step={50}
                                value={editSetupFeeEur}
                                onChange={(e) =>
                                  setEditSetupFeeEur(
                                    Math.max(0, Number(e.target.value) || 0),
                                  )
                                }
                                className="h-9 bg-white"
                              />
                            </div>

                            <div className="space-y-1.5">
                              <Label className="text-xs font-bold text-slate-800">
                                Canone Netto dal 2° mese (€/mese + IVA)
                              </Label>
                              <Input
                                type="number"
                                min={0}
                                step={10}
                                value={editMonthlyFeeEur}
                                onChange={(e) =>
                                  setEditMonthlyFeeEur(
                                    Math.max(0, Number(e.target.value) || 0),
                                  )
                                }
                                className="h-9 bg-white"
                              />
                            </div>

                            <div className="space-y-1.5">
                              <Label className="text-xs font-bold text-slate-800">
                                Metodo Pagamento Checkout
                              </Label>
                              <select
                                value={editPaymentMethodMode}
                                onChange={(e) =>
                                  setEditPaymentMethodMode(
                                    e.target.value === "sepa_and_card"
                                      ? "sepa_and_card"
                                      : "sepa_only",
                                  )
                                }
                                className="h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800"
                              >
                                <option value="sepa_only">
                                  Solo Addebito SEPA / IBAN (~5€ comm.)
                                </option>
                                <option value="sepa_and_card">
                                  Addebito SEPA (IBAN) + Carta
                                </option>
                              </select>
                            </div>
                          </div>

                          {/* Calcolo live senza reset di trialStartedAt + stato manuale */}
                          {(() => {
                            const startMs = new Date(
                              editingStudio.billing.trialStartedAtIso,
                            ).getTime();
                            const endMs =
                              startMs + Math.max(0, editTrialDays) * 86_400_000;
                            const nowMs = Date.now();
                            const previewRemaining =
                              editTrialDays > 0 && nowMs < endMs
                                ? Math.max(
                                    0,
                                    Math.ceil((endMs - nowMs) / 86_400_000),
                                  )
                                : 0;

                            return (
                              <div className="grid gap-3 border-t border-emerald-200/70 pt-3 sm:grid-cols-2 sm:items-center">
                                <p className="text-xs text-slate-700">
                                  Trascorsi dalla creazione:{" "}
                                  <strong>
                                    {editingStudio.billing.elapsedTrialDays} gg
                                  </strong>{" "}
                                  (mai resettati) · Rimangono:{" "}
                                  <strong
                                    className={
                                      previewRemaining > 0
                                        ? "text-indigo-700"
                                        : "text-amber-800"
                                    }
                                  >
                                    {previewRemaining} gg
                                  </strong>
                                  {previewRemaining === 0
                                    ? " (vede subito il bottone di pagamento in Impostazioni)"
                                    : ""}
                                </p>

                                <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                                  <Label className="text-xs font-bold text-slate-700">
                                    Stato Billing:
                                  </Label>
                                  <select
                                    value={editBillingStatus}
                                    onChange={(e) =>
                                      setEditBillingStatus(
                                        e.target.value as StudioBillingStatus,
                                      )
                                    }
                                    className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-800"
                                  >
                                    <option value="trialing">
                                      In prova / Da pagare su Stripe
                                    </option>
                                    <option value="active">
                                      Pagato · Attivo
                                    </option>
                                    <option value="sepa_processing">
                                      SEPA firmato · In incasso
                                    </option>
                                    <option value="past_due">
                                      Pagamento in ritardo (Giallo)
                                    </option>
                                    <option value="canceled">
                                      Disdetto / Bloccato (Rosso)
                                    </option>
                                    <option value="exempt">
                                      Esente / Uso interno
                                    </option>
                                  </select>
                                </div>
                              </div>
                            );
                          })()}
                        </div>
                      ) : null}

                      {!isDefaultEuro ? (
                        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                          <label className="flex items-center gap-2 text-xs font-bold text-slate-700">
                            <input
                              type="checkbox"
                              checked={editIsActive}
                              onChange={(e) =>
                                setEditIsActive(e.target.checked)
                              }
                              className="h-4 w-4 accent-primary-600"
                            />
                            Login studio abilitato (togli la spunta per bloccare
                            anche il login allo studio)
                          </label>

                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={pending}
                            onClick={() => setStudioToDelete(editingStudio)}
                            className="h-8 gap-1.5 border-red-200 text-xs font-semibold text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Elimina definitivamente lo studio
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {activeTab !== "users" ? (
                    <div className="flex justify-end border-t border-slate-100 pt-3">
                      <Button
                        type="button"
                        disabled={pending}
                        onClick={handleSaveStudioConfig}
                        className="gap-2 bg-primary-600 font-bold hover:bg-primary-700"
                      >
                        <Check className="h-4 w-4" />
                        {pending ? "Salvataggio..." : "Salva Configurazione Studio"}
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {/* Modale conferma eliminazione definitiva studio */}
      <ConfirmDialog
        open={Boolean(studioToDelete)}
        onOpenChange={(open) => {
          if (!open) setStudioToDelete(null);
        }}
        title={
          studioToDelete
            ? `Eliminare definitivamente "${studioToDelete.name}"?`
            : "Eliminare lo studio?"
        }
        description={
          studioToDelete
            ? `Verranno rimossi definitivamente lo studio "${studioToDelete.name}", i suoi ${studioToDelete.users.length} account utente, le ${studioToDelete.applicationCount} pratiche con i relativi file su storage e l'eventuale abbonamento Stripe collegato. Lo studio storico Euroansa Inzago non viene mai toccato.`
            : ""
        }
        confirmLabel={pending ? "Eliminazione..." : "Sì, elimina studio"}
        cancelLabel="Annulla"
        destructive
        pending={pending}
        onConfirm={handleConfirmDeleteStudio}
      />
    </div>
  );
}
