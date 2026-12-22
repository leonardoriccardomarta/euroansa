"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Info,
  Sparkles,
  X,
} from "lucide-react";
import {
  ensureTutorialPracticeAction,
  markTutorialCompleteAction,
  resetTutorialAction,
} from "@/actions/tutorial";
import { Button } from "@/components/ui/button";
import { APP_NAME } from "@/lib/brand";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

type TourStep = {
  id: string;
  title: string;
  body: string;
  /** Box “in produzione vs demo” */
  callout?: string;
  anchor?: string;
  path?: string;
  /** Porta alla pratica Guida (dettaglio), non a File */
  goDemo?: boolean;
  /** Mostra CTA “Apri pratica Guida” */
  showDemoCta?: boolean;
  primaryLabel?: string;
};

function stepsForRole(isAdmin: boolean): TourStep[] {
  const start: TourStep[] = [
    {
      id: "welcome",
      title: `Come si lavora con ${APP_NAME}`,
      body: "Segui il flusso dello studio: apri una cartella cliente → carica i PDF → l'AI li classifica e verifica la checklist → compila i moduli e invia in segreteria.",
      path: "/dashboard",
    },
    {
      id: "auto",
      title: "1. Carica i documenti nella pratica",
      body: "Dalla sezione File o direttamente dentro la pratica carichi i PDF (singoli o in blocco). L'AI li legge, li rinomina e aggiorna automaticamente la checklist.",
      callout:
        "La pratica «Guida Cliente Demo» è vuota di proposito (0/9): è un banco prova per testare checklist e compilazione moduli.",
      path: "/dashboard",
      showDemoCta: true,
    },
    {
      id: "pratiche",
      title: "2. Elenco Pratiche",
      body: isAdmin
        ? "Qui vedi tutte le pratiche dello studio. Filtra per stato (incompleti, da inoltrare, in banca, rogitata…). Ogni card ha stato e assegnazione Broker."
        : "Qui vedi solo le pratiche assegnate a te o create da te.",
      anchor: "nav-pratiche",
      path: "/dashboard",
    },
  ];

  const adminMiddle: TourStep[] = [
    {
      id: "assign",
      title: "3. Assegna il broker",
      body: "Sulla card (menu Broker) scegli il collega. Se lo studio ha collegato l'email di invio in Impostazioni, il broker riceve il link diretto alla pratica.",
      callout: "Provalo sulla card Guida: assegna un broker e poi togli l'assegnazione se era solo prova.",
      anchor: "tour-broker-assign",
      path: "/dashboard",
      showDemoCta: true,
    },
    {
      id: "users-settings",
      title: "Utenti e Impostazioni",
      body: "In Utenti crei i login dei tuoi broker in autonomia. In Impostazioni configuri i dati dello studio, l'email di segreteria e le provenienze.",
      anchor: "nav-settings",
      path: "/dashboard/settings",
    },
  ];

  const brokerMiddle: TourStep[] = [
    {
      id: "notify",
      title: "3. Le tue pratiche",
      body: "Apri Pratiche per vedere le pratiche assegnate o create da te e gestire checklist, relazione e compilazione moduli PDF.",
      path: "/dashboard",
    },
  ];

  const practiceSteps: TourStep[] = [
    {
      id: "open-demo",
      title: "4. Apri la pratica Guida",
      body: "Ora entriamo nel dettaglio di una pratica di prova. Serve a toccare checklist, upload, Compila PDF e relazione senza rischiare dati reali.",
      callout:
        "Ricorda: la pratica guida parte vuota apposta per farti provare l'upload dei documenti.",
      goDemo: true,
      showDemoCta: true,
      primaryLabel: "Apri e continua",
    },
    {
      id: "checklist",
      title: "Checklist documenti",
      body: "Qui segni cosa serve per la banca scelta (i preset dipendente/autonomo/pensionato velocizzano la selezione).",
      callout: "Puoi togliere/aggiungere voci: è sicuro, è la pratica Guida.",
      anchor: "tour-checklist",
      goDemo: true,
    },
    {
      id: "upload",
      title: "Documenti e classificazione AI",
      body: "Carica qui o nelle sottocartelle i PDF del cliente. L'AI li classifica, li rinomina e compila i dati anagrafici per moduli PDF.",
      callout:
        "Nella demo non ci sono file: prova a caricare un PDF qualsiasi, oppure vai avanti senza.",
      anchor: "tour-upload",
      goDemo: true,
    },
    {
      id: "relazione-send",
      title: "Compila PDF, Relazione e invio",
      body: "Dal tasto «Compila PDF» compili automaticamente i moduli banca/privacy con i dati della pratica. Carica la relazione PDF e usa «Invia a segreteria».",
      anchor: "tour-relazione",
      goDemo: true,
    },
    {
      id: "files-alt",
      title: "File e creazione cartelle",
      body: "In File crei subito una nuova cartella cliente (singola o coppia) con le sottocartelle personalizzate del tuo studio.",
      anchor: "tour-create-folder",
      path: "/dashboard/files",
    },
    {
      id: "done",
      title: "Fatto",
      body: isAdmin
        ? "Flusso pronto: crea cartella → carica PDF → assegna broker → Compila PDF & Relazione → invia in segreteria. Riapri la guida quando vuoi dal pulsante Guida."
        : "Flusso pronto: apri o crea cartella → carica PDF → Compila PDF & Relazione → invia in segreteria. Riapri la guida quando vuoi.",
      path: "/dashboard",
      primaryLabel: "Ho capito",
    },
  ];

  return isAdmin
    ? [...start, ...adminMiddle, ...practiceSteps]
    : [...start, ...brokerMiddle, ...practiceSteps];
}

export function AppTour({
  isAdmin,
  tutorialDone,
}: {
  isAdmin: boolean;
  tutorialDone: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const forceOpen = searchParams.get("tour") === "1";

  const steps = useMemo(() => stepsForRole(isAdmin), [isAdmin]);
  const [open, setOpen] = useState(!tutorialDone || forceOpen);
  const [index, setIndex] = useState(0);
  const [pending, startTransition] = useTransition();
  const [highlight, setHighlight] = useState<DOMRect | null>(null);

  const step = steps[index]!;
  const isLast = index === steps.length - 1;
  const progress = ((index + 1) / steps.length) * 100;

  const finish = useCallback(() => {
    startTransition(async () => {
      await markTutorialCompleteAction();
      setOpen(false);
      const url = new URL(window.location.href);
      if (url.searchParams.has("tour")) {
        url.searchParams.delete("tour");
        router.replace(url.pathname + url.search);
      }
      router.refresh();
    });
  }, [router]);

  const ensureDemoAndGo = useCallback(() => {
    return new Promise<string | null>((resolve) => {
      startTransition(async () => {
        const res = await ensureTutorialPracticeAction();
        if ("error" in res && res.error) {
          toast.error(res.error);
          resolve(null);
          return;
        }
        if (res.ok && res.applicationId) {
          router.push(`/dashboard/applications/${res.applicationId}`);
          router.refresh();
          resolve(res.applicationId);
          return;
        }
        resolve(null);
      });
    });
  }, [router]);

  const openDemo = useCallback(() => {
    void ensureDemoAndGo().then((id) => {
      if (id) toast.message("Pratica Guida è incompleta di proposito");
    });
  }, [ensureDemoAndGo]);

  const goNext = useCallback(() => {
    if (isLast) {
      finish();
      return;
    }
    const next = steps[index + 1];
    setIndex((i) => Math.min(i + 1, steps.length - 1));
    if (!next) return;

    if (next.goDemo) {
      void ensureDemoAndGo();
      return;
    }
    if (next.path && next.path !== pathname) {
      router.push(next.path);
    }
  }, [ensureDemoAndGo, finish, index, isLast, pathname, router, steps]);

  const goPrev = useCallback(() => {
    const prev = steps[index - 1];
    setIndex((i) => Math.max(i - 1, 0));
    if (!prev) return;
    if (prev.goDemo) {
      void ensureDemoAndGo();
      return;
    }
    if (prev.path && prev.path !== pathname) {
      router.push(prev.path);
    }
  }, [ensureDemoAndGo, index, pathname, router, steps]);

  useEffect(() => {
    if (forceOpen) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setOpen(true);
      setIndex(0);
    }
  }, [forceOpen]);

  useEffect(() => {
    if (!open || !step.anchor) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setHighlight(null);
      return;
    }
    const nodes = document.querySelectorAll<HTMLElement>(
      `[data-tour="${step.anchor}"]`,
    );
    let el: HTMLElement | null = null;
    for (const node of nodes) {
      const rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        el = node;
        break;
      }
    }
    if (!el) {
      setHighlight(null);
      return;
    }
    const update = () => setHighlight(el!.getBoundingClientRect());
    update();
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open, step.anchor, pathname, index]);

  if (!open) {
    return (
      <button
        type="button"
        data-tour="tour-reopen"
        onClick={() => {
          startTransition(async () => {
            await resetTutorialAction();
            setIndex(0);
            setOpen(true);
            router.refresh();
          });
        }}
        className="fixed bottom-20 right-4 z-50 inline-flex min-h-11 items-center gap-2 rounded-full border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-800 shadow-lg transition hover:bg-slate-50 active:scale-95 md:bottom-6"
        aria-label="Apri guida"
      >
        <BookOpen className="h-4 w-4 text-primary-600" />
        Guida
      </button>
    );
  }

  return (
    <>
      {/* Overlay non blocca i click: puoi usare l’app mentre leggi */}
      <div
        className="pointer-events-none fixed inset-0 z-[60] bg-slate-900/35"
        aria-hidden
      />

      {highlight ? (
        <div
          className="pointer-events-none fixed z-[65] rounded-xl ring-4 ring-primary-400 ring-offset-2 ring-offset-transparent transition-all"
          style={{
            top: highlight.top - 6,
            left: highlight.left - 6,
            width: highlight.width + 12,
            height: highlight.height + 12,
          }}
        />
      ) : null}

      <div
        role="dialog"
        aria-modal="false"
        aria-labelledby="tour-title"
        className="fixed inset-x-4 bottom-4 z-[70] mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:inset-x-auto sm:bottom-8 sm:right-8 sm:p-6"
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="flex items-center gap-2 text-primary-700">
            <Sparkles className="h-5 w-5" />
            <span className="text-xs font-semibold uppercase tracking-wide">
              Guida · {index + 1}/{steps.length}
            </span>
          </div>
          <button
            type="button"
            onClick={finish}
            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
            aria-label="Chiudi guida"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-primary-600 transition-all"
            style={{ width: `${progress}%` }}
          />
        </div>

        <h2
          id="tour-title"
          className="text-xl font-bold text-slate-900 sm:text-2xl"
        >
          {step.title}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          {step.body}
        </p>

        {step.callout ? (
          <div className="mt-3 flex gap-2 rounded-xl border border-sky-100 bg-sky-50 px-3 py-2.5 text-sm text-sky-950">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
            <p>{step.callout}</p>
          </div>
        ) : null}

        <p className="mt-3 text-xs text-slate-500">
          Puoi cliccare l’app dietro questa scheda mentre segui la guida.
        </p>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          {step.showDemoCta ? (
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={openDemo}
              className="min-h-10"
            >
              Apri pratica Guida
            </Button>
          ) : null}
          <div className="ml-auto flex gap-2">
            <Button
              type="button"
              variant="ghost"
              disabled={index === 0 || pending}
              onClick={goPrev}
              className="min-h-10"
            >
              <ChevronLeft className="h-4 w-4" />
              Indietro
            </Button>
            <Button
              type="button"
              disabled={pending}
              onClick={() => {
                if (step.id === "open-demo") {
                  void ensureDemoAndGo().then(() => {
                    if (!isLast) setIndex((i) => i + 1);
                  });
                  return;
                }
                goNext();
              }}
              className={cn("min-h-10 bg-primary-600 hover:bg-primary-700")}
            >
              {step.primaryLabel ?? (isLast ? "Fine" : "Avanti")}
              {!isLast && !step.primaryLabel ? (
                <ChevronRight className="h-4 w-4" />
              ) : null}
            </Button>
          </div>
        </div>

        <button
          type="button"
          onClick={finish}
          className="mt-3 text-xs font-medium text-slate-500 underline-offset-2 hover:underline"
        >
          Salta e non mostrare più
        </button>
      </div>
    </>
  );
}
