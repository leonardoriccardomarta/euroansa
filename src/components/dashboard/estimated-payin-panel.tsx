import Link from "next/link";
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
  const totalEstimated = items.reduce((s, i) => s + i.estimatedRevenue, 0);

  return (
    <section className="rounded-xl border border-emerald-200 bg-gradient-to-br from-emerald-50/60 to-white p-5 shadow-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-emerald-100 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
            <h2 className="text-lg font-bold text-slate-900">
              Payin Stimato (Fatturato Pratiche Attive)
            </h2>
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
              {items.map((item) => (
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
    </section>
  );
}
