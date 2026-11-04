"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";

const FILTERS = [
  { value: "", label: "Tutti" },
  { value: "IN_ATTESA_RISCONTRO_CLIENTE", label: "In attesa di riscontro cliente" },
  { value: "DOCUMENTI_INCOMPLETI", label: "Documenti incompleti" },
  { value: "COMPLETA_DA_INOLTRARE", label: "Completa da inoltrare" },
  { value: "INVIATA_IN_BANCA", label: "Inviata in banca" },
  { value: "DELIBERATA", label: "Deliberata" },
  { value: "PERIZIA_INCARICATA", label: "Perizia incaricata" },
  { value: "PERIZIA_EFFETTUATA", label: "Perizia effettuata" },
  { value: "DELIBERA_FINALE", label: "Delibera finale" },
  { value: "PREPARAZIONE_ATTO", label: "Preparazione atto" },
  { value: "ROGITATA", label: "Rogitata" },
];

export function StatusFilter({
  current,
  counts,
}: {
  current?: string;
  counts?: Record<string, number>;
}) {
  return (
    <div className="flex w-max min-w-full gap-2 md:w-auto md:flex-wrap">
      {FILTERS.map((f) => {
        const active = (current ?? "") === f.value;
        const count = counts?.[f.value];
        return (
          <Link
            key={f.value || "all"}
            href={f.value ? `/dashboard?status=${f.value}` : "/dashboard"}
            prefetch
            className={cn(
              "inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors active:scale-95",
              active
                ? "bg-primary-600 text-white shadow-sm"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
            )}
          >
            <span>{f.label}</span>
            {count !== undefined ? (
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-xs font-bold",
                  active
                    ? "bg-white/20 text-white"
                    : count > 0
                      ? "bg-primary-50 text-primary-700 border border-primary-200/50"
                      : "bg-slate-100 text-slate-500",
                )}
              >
                ({count})
              </span>
            ) : null}
          </Link>
        );
      })}
    </div>
  );
}
