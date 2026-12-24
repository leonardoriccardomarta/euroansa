"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Info,
  X,
} from "lucide-react";
import {
  ensureTutorialPracticeAction,
  markTutorialCompleteAction,
} from "@/actions/tutorial";
import { Button } from "@/components/ui/button";
import { APP_NAME } from "@/lib/brand";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

type TourStep = {
  id: string;
  title: string;
  body: string;
  callout?: string;
  anchor?: string;
  path?: string;
  goDemo?: boolean;
  showDemoCta?: boolean;
  primaryLabel?: string;
};

function stepsForRole(isAdmin: boolean): TourStep[] {
  const start: TourStep[] = [
    {
      id: "welcome",
      title: `Come si lavora con ${APP_NAME}`,
      body: "Segui il flusso dello studio: crea una cartella cliente, carica i documenti, controlla la checklist, compila i moduli PDF e invia il fascicolo in segreteria.",
      path: "/dashboard",
    },
    {
      id: "files-alt",
      title: "1. Crea la cartella cliente",
      body: "Dalla sezione File crei subito una nuova pratica (singola o coppia cointestata) con le sottocartelle già pronte per il tuo studio.",
      anchor: "tour-create-folder",
      path: "/dashboard/files",
    },
    {
      id: "pratiche",
      title: "2. Elenco Pratiche",
      body: isAdmin
        ? "Qui trovi tutte le pratiche dello studio. Filtra per stato (incompleti, da inoltrare, in banca, rogitata…) e assegna ogni pratica al broker di riferimento."
        : "Qui trovi le pratiche assegnate a te o create da te, con avanzamento checklist e stato.",
      anchor: "nav-pratiche",
      path: "/dashboard",
      showDemoCta: true,
    },
  ];

  const adminMiddle: TourStep[] = [
    {
      id: "users-settings",
      title: "3. Utenti e Impostazioni",
      body: "In Utenti crei gli accessi dei tuoi broker e imposti le quote. In Impostazioni configuri la firma email, l'indirizzo segreteria, l'eventuale Gmail di invio e le provenienze.",
      anchor: "nav-settings",
      path: "/dashboard/settings",
    },
  ];

  const practiceSteps: TourStep[] = [
    {
      id: "open-demo",
      title: isAdmin ? "4. Apri la pratica Guida" : "3. Apri la pratica Guida",
      body: "Entriamo in una pratica di prova per vedere da vicino checklist, caricamento documenti, compilazione moduli e invio in segreteria senza toccare dati reali.",
      callout:
        "La pratica guida parte vuota di proposito per farti provare liberamente il caricamento dei file.",
      goDemo: true,
      showDemoCta: true,
      primaryLabel: "Apri pratica Guida",
    },
    {
      id: "checklist",
      title: "Checklist documenti",
      body: "Seleziona i documenti richiesti per questa pratica (i profili dipendente, autonomo e pensionato velocizzano la scelta).",
      callout: "Puoi aggiungere o togliere voci liberamente: è la pratica Guida.",
      anchor: "tour-checklist",
      goDemo: true,
    },
    {
      id: "upload",
      title: "Caricamento e rinomina documenti",
      body: "Trascina i PDF o le foto dei documenti qui o nelle singole sottocartelle: vengono riconosciuti, rinominati secondo lo standard dello studio e abbinati alla checklist.",
      anchor: "tour-upload",
      goDemo: true,
    },
    {
      id: "relazione-send",
      title: "Compila documenti, Relazione e invio",
      body: "Usa «Compila documenti» per compilare i moduli PDF con i dati della pratica, carica la Relazione Broker e clicca «Invia ora a segreteria».",
      anchor: "tour-relazione",
      goDemo: true,
    },
    {
      id: "done",
      title: "Tutto pronto",
      body: "Puoi riaprire questa guida in qualsiasi momento cliccando «Guida» in alto a destra accanto al tuo profilo.",
      path: "/dashboard",
      primaryLabel: "Inizia a lavorare",
    },
  ];

  return isAdmin
    ? [...start, ...adminMiddle, ...practiceSteps]
    : [...start, ...practiceSteps];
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

  const step = steps[index] ?? steps[0]!;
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
      if (id) toast.message("La pratica Guida è incompleta di proposito");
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
      if (!pathname.startsWith("/dashboard/applications/")) {
        void ensureDemoAndGo();
      }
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
      if (!pathname.startsWith("/dashboard/applications/")) {
        void ensureDemoAndGo();
      }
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

    let activeEl: HTMLElement | null = null;
    const findTarget = (): HTMLElement | null => {
      const nodes = document.querySelectorAll<HTMLElement>(
        `[data-tour="${step.anchor}"]`,
      );
      for (const node of nodes) {
        const rect = node.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) return node;
      }
      return null;
    };

    const syncHighlight = () => {
      if (!activeEl) activeEl = findTarget();
      if (!activeEl) {
        setHighlight(null);
        return;
      }
      setHighlight(activeEl.getBoundingClientRect());
    };

    const attach = () => {
      activeEl = findTarget();
      if (activeEl) {
        activeEl.scrollIntoView({ behavior: "smooth", block: "center" });
        syncHighlight();
      } else {
        setHighlight(null);
      }
    };

    attach();
    const t1 = window.setTimeout(attach, 180);
    const t2 = window.setTimeout(attach, 480);

    window.addEventListener("resize", syncHighlight);
    window.addEventListener("scroll", syncHighlight, true);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener("resize", syncHighlight);
      window.removeEventListener("scroll", syncHighlight, true);
    };
  }, [open, step.anchor, pathname, index]);

  if (!open) {
    return null;
  }

  return (
    <>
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
        className="fixed inset-x-3 bottom-20 z-[70] mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:inset-x-auto sm:bottom-8 sm:right-8 sm:p-6"
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="flex items-center gap-2 text-primary-700">
            <BookOpen className="h-4 w-4" />
            <span className="text-xs font-semibold uppercase tracking-wide">
              Guida rapida · {index + 1}/{steps.length}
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
          Puoi usare liberamente la pagina dietro questa scheda mentre segui la guida.
        </p>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          {step.showDemoCta && step.id !== "open-demo" ? (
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
          Chiudi guida
        </button>
      </div>
    </>
  );
}
