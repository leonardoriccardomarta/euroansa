"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronUp } from "lucide-react";
import { formatEuro } from "@/lib/economics";

export type EstimatedPayinItem = {
  id: string;
  clientName: string;
  status: string;
  statusLabel: string;
  estimatedRevenue: number;
  brokerName: string;
  loanAmount: number | null;
};

export function EstimatedPayinPanel({
  items,
}: {
  items: EstimatedPayinItem[];
}) {
  const [expanded, setExpanded] = useState(false);

  const totalEstimated = useMemo(
    () => items.reduce((s, i) => s + i.estimatedRevenue, 0),
    [items],
  );

  // Ordina per fatturato decrescente (i più alti per primi)
  const sortedItems = useMemo(() => {
    return [...items].sort((a, b) => {
      if (b.estimatedRevenue !== a.estimatedRevenue) {
        return b.estimatedRevenue - a.estimatedRevenue;
      }
      return a.clientName.localeCompare(b.clientName);
    });
  }, [items]);

  const displayedItems = expanded ? sortedItems : sortedItems.slice(0, 5);

  return (
    <section className="rounded-xl border border-emerald-200 bg-gradient-to-br from-emerald-50/60 to-white p-5 shadow-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-emerald-100 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
            <h2 className="text-lg font-bold text-slate-900">
              Payin Stimato (Fatturato Pratiche Attive)
            </h2>
            {!expanded && items.length > 5 ? (
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                Top 5 pratiche
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Fatturato potenziale stimato delle {items.length} pratiche attive in corso (escluse Rogitate). Quando una pratica viene rogitata, transita automaticamente nella sezione Rogitate.
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Totale Stimato Previsto
          </p>
          <p className="text-2xl font-black text-emerald-800">
            {formatEuro(totalEstimated)}
          </p>
        </div>
      </div>

      {items.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500">
          Nessuna pratica attiva con importi o provvigioni stimate.
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[500px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-500">
                <th className="pb-2">Nome Cliente</th>
                <th className="pb-2">Stato Pratica</th>
                <th className="pb-2">Broker Assegnato</th>
                <th className="pb-2 text-right">Fatturato Stimato Previsto</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {displayedItems.map((item) => (
                <tr key={item.id} className="hover:bg-emerald-50/40 transition-colors">
                  <td className="py-2.5 pr-3">
                    <Link
                      href={`/dashboard/applications/${item.id}`}
                      className="font-semibold text-primary-700 hover:underline"
                    >
                      {item.clientName}
                    </Link>
                  </td>
                  <td className="py-2.5 pr-3">
                    <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
                      {item.statusLabel}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3 text-slate-600">
                    {item.brokerName}
                  </td>
                  <td className="py-2.5 text-right font-bold text-emerald-800">
                    {item.estimatedRevenue > 0
                      ? formatEuro(item.estimatedRevenue)
                      : "Da quantificare"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {items.length > 5 ? (
        <div className="mt-3 flex justify-center border-t border-emerald-100/80 pt-3">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-emerald-800 shadow-sm transition hover:bg-emerald-50 active:scale-95"
          >
            {expanded ? (
              <>
                <span>Mostra solo i primi 5</span>
                <ChevronUp className="h-4 w-4" />
              </>
            ) : (
              <>
                <span>Vedi tutte le pratiche ({items.length})</span>
                <ChevronDown className="h-4 w-4" />
              </>
            )}
          </button>
        </div>
      ) : null}
    </section>
  );
}
