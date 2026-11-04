import Link from "next/link";
import { redirect } from "next/navigation";
import { and, desc, eq, ne, isNotNull } from "drizzle-orm";
import { getSession } from "@/lib/auth";
import { db } from "@/db";
import { applications, systemSettings, users } from "@/db/schema";
import {
  DEFAULT_COLLABORATOR_SHARE,
  calculateClientProfitability,
  calculateLtv,
  collaboratorPayout,
  formatEuro,
  fullPracticeRevenue,
  monthKey,
  monthLabelIt,
} from "@/lib/economics";

export const dynamic = "force-dynamic";

type AppRow = {
  id: string;
  clientName: string;
  provenance: string | null;
  bankName: string | null;
  loanAmount: number | null;
  propertyAmount: number | null;
  commissionClient: number | null;
  commissionBank: number | null;
  commissionPolicy: number | null;
  commissionCqs: number | null;
  commissionLoans: number | null;
  commissionNotary: number | null;
  brokerSharePercent: number | null;
  rogitoAt: Date | null;
  updatedAt: Date;
  brokerId: string | null;
};

export default async function RogitatePage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const [viewer] = await db
    .select({
      id: users.id,
      payoutSharePercent: users.payoutSharePercent,
      overrideOnOthersPercent: users.overrideOnOthersPercent,
    })
    .from(users)
    .where(eq(users.id, session.id))
    .limit(1);

  const myShare = viewer?.payoutSharePercent ?? DEFAULT_COLLABORATOR_SHARE;
  const overrideShare = viewer?.overrideOnOthersPercent ?? 0;
  /** Override/quote personali solo broker — admin non ha partecipazione economica. */
  const canSeeOverride = session.role !== "ADMIN" && overrideShare > 0;

  const ownWhere =
    session.role === "ADMIN"
      ? and(eq(applications.status, "ROGITATA"), eq(applications.isTest, false))
      : and(
          eq(applications.status, "ROGITATA"),
          eq(applications.brokerId, session.id),
          eq(applications.isTest, false),
        );

  const selectCols = {
    id: applications.id,
    clientName: applications.clientName,
    provenance: applications.provenance,
    bankName: applications.bankName,
    loanAmount: applications.loanAmount,
    propertyAmount: applications.propertyAmount,
    commissionClient: applications.commissionClient,
    commissionBank: applications.commissionBank,
    commissionPolicy: applications.commissionPolicy,
    commissionCqs: applications.commissionCqs,
    commissionLoans: applications.commissionLoans,
    commissionNotary: applications.commissionNotary,
    brokerSharePercent: applications.brokerSharePercent,
    rogitoAt: applications.rogitoAt,
    updatedAt: applications.updatedAt,
    brokerId: applications.brokerId,
  };

  const [rows, allUsers, settingsRow, othersRows] = await Promise.all([
    db
      .select(selectCols)
      .from(applications)
      .where(ownWhere)
      .orderBy(desc(applications.rogitoAt), desc(applications.updatedAt)),
    db
      .select({
        id: users.id,
        name: users.name,
        payoutSharePercent: users.payoutSharePercent,
      })
      .from(users),
    db
      .select()
      .from(systemSettings)
      .where(eq(systemSettings.id, "global"))
      .limit(1),
    canSeeOverride
      ? db
          .select(selectCols)
          .from(applications)
          .where(
            and(
              eq(applications.status, "ROGITATA"),
              eq(applications.isTest, false),
              isNotNull(applications.brokerId),
              ne(applications.brokerId, session.id),
            ),
          )
          .orderBy(desc(applications.rogitoAt), desc(applications.updatedAt))
      : Promise.resolve([] as AppRow[]),
  ]);

  const fallbackShare =
    settingsRow[0]?.collaboratorSharePercent ?? DEFAULT_COLLABORATOR_SHARE;

  function shareForBroker(brokerId: string | null): number {
    if (!brokerId) return fallbackShare;
    const u = allUsers.find((x) => x.id === brokerId);
    return u?.payoutSharePercent ?? fallbackShare;
  }

  type RowCalc = AppRow & {
    revenue: number;
    payout: number;
    ltv: number | null;
    clientProfitability: number | null;
    month: string;
    brokerName: string;
    effectiveShare: number;
  };

  function calcRows(
    list: AppRow[],
    payoutShare: (r: AppRow) => number,
  ): RowCalc[] {
    return list.map((r) => {
      // FATTURATO: somma di CLIENTE + BANCA + POLIZZA + CQS + NOTAIO + PRESTITI
      const revenue = fullPracticeRevenue(r);
      const effectiveShare = r.brokerSharePercent ?? payoutShare(r);
      const when = r.rogitoAt ?? r.updatedAt;
      return {
        ...r,
        revenue,
        payout: collaboratorPayout(revenue, effectiveShare),
        ltv: calculateLtv(r.loanAmount, r.propertyAmount),
        clientProfitability: calculateClientProfitability(r.commissionClient, r.loanAmount),
        month: monthKey(when),
        brokerName:
          allUsers.find((u) => u.id === r.brokerId)?.name ?? "n.d.",
        effectiveShare,
      };
    });
  }

  // Admin vede tutte le pratiche con la quota del broker titolare.
  // Broker vede solo le sue con la sua quota.
  const calculated = calcRows(rows as AppRow[], (r) =>
    session.role === "ADMIN" ? shareForBroker(r.brokerId) : myShare,
  );

  const overrideRows = calcRows(othersRows as AppRow[], () => overrideShare);

  const byMonth = new Map<string, RowCalc[]>();
  for (const row of calculated) {
    const list = byMonth.get(row.month) ?? [];
    list.push(row);
    byMonth.set(row.month, list);
  }
  const months = [...byMonth.keys()].sort((a, b) => b.localeCompare(a));

  // Totali complessivi Audit
  const grandRogiti = calculated.length;
  const grandErogato = calculated.reduce((s, r) => s + (r.loanAmount ?? 0), 0);
  const grandCasa = calculated.reduce((s, r) => s + (r.propertyAmount ?? 0), 0);
  const grandLtv = grandCasa > 0 ? (grandErogato / grandCasa) * 100 : null;
  const grandPolizza = calculated.reduce((s, r) => s + (r.commissionPolicy ?? 0), 0);
  const grandBanca = calculated.reduce((s, r) => s + (r.commissionBank ?? 0), 0);
  const grandCliente = calculated.reduce((s, r) => s + (r.commissionClient ?? 0), 0);
  const grandCqs = calculated.reduce((s, r) => s + (r.commissionCqs ?? 0), 0);
  const grandNotaio = calculated.reduce((s, r) => s + (r.commissionNotary ?? 0), 0);
  const grandPrestiti = calculated.reduce((s, r) => s + (r.commissionLoans ?? 0), 0);
  const grandProfitability = grandErogato > 0 ? (grandCliente / grandErogato) * 100 : null;
  const grandRevenue = calculated.reduce((s, r) => s + r.revenue, 0);
  const grandPayout = calculated.reduce((s, r) => s + r.payout, 0);

  const overrideRevenue = overrideRows.reduce((s, r) => s + r.revenue, 0);
  const overridePayout = overrideRows.reduce((s, r) => s + r.payout, 0);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-slate-900">Rogitate</h1>
        <p className="mt-2 text-slate-600">
          Audit gestionale pratiche concluse con metriche finanziarie complete (Erogato, Casa, LTV, Redditività, Provvigioni e Quote).{" "}
          {session.role === "ADMIN" ? (
            <>Quote per broker (impostate in Utenti o nella pratica).</>
          ) : (
            <>
              La tua quota collaboratore{" "}
              <span className="font-semibold">
                {(myShare * 100).toFixed(0)}%
              </span>
              .
            </>
          )}
        </p>
      </div>

      {/* Audit Totali Complessivi */}
      <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-6">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Totale Rogiti
          </p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {grandRogiti}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Totale Erogato
          </p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {formatEuro(grandErogato)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Totale Casa
          </p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {formatEuro(grandCasa)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            LTV Medio Ponderato
          </p>
          <p className="mt-1 text-2xl font-bold text-sky-700">
            {grandLtv == null ? "n.d." : `${grandLtv.toFixed(1)}%`}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            % Redditività Cliente
          </p>
          <p className="mt-1 text-2xl font-bold text-indigo-700">
            {grandProfitability == null ? "n.d." : `${grandProfitability.toFixed(2)}%`}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Fatturato Totale
          </p>
          <p className="mt-1 text-2xl font-bold text-emerald-800">
            {formatEuro(grandRevenue)}
          </p>
        </div>
      </div>

      {/* Ripartizione Commissioni Totali */}
      <div className="grid gap-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-3 md:grid-cols-6 text-slate-600">
        <div>
          <span className="font-semibold text-slate-700">Totale Polizza:</span>{" "}
          {formatEuro(grandPolizza)}
        </div>
        <div>
          <span className="font-semibold text-slate-700">Totale Banca:</span>{" "}
          {formatEuro(grandBanca)}
        </div>
        <div>
          <span className="font-semibold text-slate-700">Totale Cliente:</span>{" "}
          {formatEuro(grandCliente)}
        </div>
        <div>
          <span className="font-semibold text-slate-700">Totale CQS:</span>{" "}
          {formatEuro(grandCqs)}
        </div>
        <div>
          <span className="font-semibold text-slate-700">Totale Notaio:</span>{" "}
          {formatEuro(grandNotaio)}
        </div>
        <div>
          <span className="font-semibold text-slate-700">Totale Prestiti:</span>{" "}
          {formatEuro(grandPrestiti)}
        </div>
      </div>

      {canSeeOverride ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
            Partecipazione riservata ({(overrideShare * 100).toFixed(0)}% su
            pratiche di altri)
          </p>
          <p className="mt-1 text-sm text-amber-900">
            Visibile solo a te. I broker titolari non vedono questa voce.
          </p>
          <div className="mt-3 flex flex-wrap gap-6">
            <div>
              <p className="text-xs text-amber-800">Fatturato altri</p>
              <p className="text-xl font-bold text-amber-950">
                {formatEuro(overrideRevenue)}
              </p>
            </div>
            <div>
              <p className="text-xs text-amber-800">La tua partecipazione</p>
              <p className="text-xl font-bold text-amber-950">
                {formatEuro(overridePayout)}
              </p>
            </div>
            <div>
              <p className="text-xs text-amber-800">Pratiche</p>
              <p className="text-xl font-bold text-amber-950">
                {overrideRows.length}
              </p>
            </div>
          </div>
          {overrideRows.length > 0 ? (
            <ul className="mt-4 max-h-48 space-y-1 overflow-y-auto text-sm text-amber-950">
              {overrideRows.map((r) => (
                <li key={r.id} className="flex justify-between gap-3">
                  <Link
                    href={`/dashboard/applications/${r.id}`}
                    className="font-medium underline"
                  >
                    {r.clientName}
                    <span className="ml-1 text-xs font-normal text-amber-800">
                      ({r.brokerName})
                    </span>
                  </Link>
                  <span>
                    {formatEuro(r.revenue)} → {formatEuro(r.payout)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-amber-800">
              Nessuna rogitata di altri broker ancora.
            </p>
          )}
        </div>
      ) : null}

      {months.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          Nessuna pratica rogitata ancora. Quando imposti lo stato su Rogitata e
          salvi le provvigioni, compaiono qui mese per mese con tutte le metriche finanziarie.
        </div>
      ) : (
        months.map((key) => {
          const list = byMonth.get(key)!;
          const monthRogiti = list.length;
          const monthErogato = list.reduce((s, r) => s + (r.loanAmount ?? 0), 0);
          const monthCasa = list.reduce((s, r) => s + (r.propertyAmount ?? 0), 0);
          const monthLtv = monthCasa > 0 ? (monthErogato / monthCasa) * 100 : null;
          const monthPolizza = list.reduce((s, r) => s + (r.commissionPolicy ?? 0), 0);
          const monthBanca = list.reduce((s, r) => s + (r.commissionBank ?? 0), 0);
          const monthCliente = list.reduce((s, r) => s + (r.commissionClient ?? 0), 0);
          const monthCqs = list.reduce((s, r) => s + (r.commissionCqs ?? 0), 0);
          const monthNotaio = list.reduce((s, r) => s + (r.commissionNotary ?? 0), 0);
          const monthPrestiti = list.reduce((s, r) => s + (r.commissionLoans ?? 0), 0);
          const monthProfitability = monthErogato > 0 ? (monthCliente / monthErogato) * 100 : null;
          const monthRevenue = list.reduce((s, r) => s + r.revenue, 0);
          const monthPayout = list.reduce((s, r) => s + r.payout, 0);

          return (
            <section
              key={key}
              className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
            >
              {/* Header Mese con riepilogo rapido */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50 px-4 py-3 sm:px-5">
                <div>
                  <h2 className="text-lg font-bold capitalize text-slate-900">
                    {monthLabelIt(key)}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {monthRogiti} pratic{monthRogiti === 1 ? "a" : "he"} · Erogato {formatEuro(monthErogato)} · Casa {formatEuro(monthCasa)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-4 text-sm">
                  <div>
                    <span className="text-xs text-slate-500">LTV Ponderato:</span>{" "}
                    <span className="font-semibold text-sky-700">
                      {monthLtv == null ? "n.d." : `${monthLtv.toFixed(1)}%`}
                    </span>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500">% Redd. Cliente:</span>{" "}
                    <span className="font-semibold text-indigo-700">
                      {monthProfitability == null ? "n.d." : `${monthProfitability.toFixed(2)}%`}
                    </span>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500">Fatturato:</span>{" "}
                    <span className="font-bold text-emerald-800">
                      {formatEuro(monthRevenue)}
                    </span>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500">Quota:</span>{" "}
                    <span className="font-semibold text-primary-700">
                      {formatEuro(monthPayout)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[1100px] text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-100/70 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                    <tr>
                      <th className="px-3 py-2.5">Cliente</th>
                      <th className="px-2 py-2.5">Rogito</th>
                      <th className="px-2 py-2.5 text-right">Erogato</th>
                      <th className="px-2 py-2.5 text-right">Casa</th>
                      <th className="px-2 py-2.5 text-right">LTV</th>
                      <th className="px-2 py-2.5 text-right">Polizza €</th>
                      <th className="px-2 py-2.5 text-right">Banca €</th>
                      <th className="px-2 py-2.5 text-right">Cliente €</th>
                      <th className="px-2 py-2.5 text-right">CQS €</th>
                      <th className="px-2 py-2.5 text-right">Notaio €</th>
                      <th className="px-2 py-2.5 text-right">Prestiti €</th>
                      <th className="px-2 py-2.5 text-right">% Cliente</th>
                      <th className="px-2.5 py-2.5 text-right font-bold text-emerald-900">Fatturato</th>
                      <th className="px-2.5 py-2.5 text-right font-bold text-primary-900">Quota Broker</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {list.map((r) => (
                      <tr
                        key={r.id}
                        className="hover:bg-slate-50/80 transition-colors"
                      >
                        <td className="px-3 py-2.5">
                          <Link
                            href={`/dashboard/applications/${r.id}`}
                            className="font-semibold text-primary-700 hover:underline"
                          >
                            {r.clientName}
                          </Link>
                          {r.provenance || r.bankName ? (
                            <p className="text-[10px] text-slate-500">
                              {[r.provenance, r.bankName, r.brokerName !== "n.d." ? `Broker: ${r.brokerName}` : null]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                          ) : null}
                        </td>
                        <td className="px-2 py-2.5 whitespace-nowrap text-slate-600">
                          {r.rogitoAt
                            ? new Date(r.rogitoAt).toLocaleDateString("it-IT")
                            : "n.d."}
                        </td>
                        <td className="px-2 py-2.5 text-right font-medium text-slate-800">
                          {r.loanAmount != null ? formatEuro(r.loanAmount) : "n.d."}
                        </td>
                        <td className="px-2 py-2.5 text-right text-slate-700">
                          {r.propertyAmount != null ? formatEuro(r.propertyAmount) : "n.d."}
                        </td>
                        <td className="px-2 py-2.5 text-right font-semibold text-sky-700">
                          {r.ltv == null ? "-" : `${r.ltv.toFixed(1)}%`}
                        </td>
                        <td className="px-2 py-2.5 text-right text-slate-600">
                          {formatEuro(r.commissionPolicy ?? 0)}
                        </td>
                        <td className="px-2 py-2.5 text-right text-slate-600">
                          {formatEuro(r.commissionBank ?? 0)}
                        </td>
                        <td className="px-2 py-2.5 text-right text-slate-600">
                          {formatEuro(r.commissionClient ?? 0)}
                        </td>
                        <td className="px-2 py-2.5 text-right text-slate-600">
                          {formatEuro(r.commissionCqs ?? 0)}
                        </td>
                        <td className="px-2 py-2.5 text-right text-slate-600">
                          {formatEuro(r.commissionNotary ?? 0)}
                        </td>
                        <td className="px-2 py-2.5 text-right text-slate-600">
                          {formatEuro(r.commissionLoans ?? 0)}
                        </td>
                        <td className="px-2 py-2.5 text-right font-medium text-indigo-700">
                          {r.clientProfitability == null ? "-" : `${r.clientProfitability.toFixed(2)}%`}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-bold text-emerald-800">
                          {formatEuro(r.revenue)}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-semibold text-primary-700">
                          {formatEuro(r.payout)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-semibold text-slate-800">
                    <tr>
                      <td className="px-3 py-2.5">
                        Totale {monthLabelIt(key)} ({monthRogiti})
                      </td>
                      <td className="px-2 py-2.5 text-slate-400">—</td>
                      <td className="px-2 py-2.5 text-right text-slate-900">
                        {formatEuro(monthErogato)}
                      </td>
                      <td className="px-2 py-2.5 text-right text-slate-900">
                        {formatEuro(monthCasa)}
                      </td>
                      <td className="px-2 py-2.5 text-right text-sky-800">
                        {monthLtv == null ? "-" : `${monthLtv.toFixed(1)}%`}
                      </td>
                      <td className="px-2 py-2.5 text-right">
                        {formatEuro(monthPolizza)}
                      </td>
                      <td className="px-2 py-2.5 text-right">
                        {formatEuro(monthBanca)}
                      </td>
                      <td className="px-2 py-2.5 text-right">
                        {formatEuro(monthCliente)}
                      </td>
                      <td className="px-2 py-2.5 text-right">
                        {formatEuro(monthCqs)}
                      </td>
                      <td className="px-2 py-2.5 text-right">
                        {formatEuro(monthNotaio)}
                      </td>
                      <td className="px-2 py-2.5 text-right">
                        {formatEuro(monthPrestiti)}
                      </td>
                      <td className="px-2 py-2.5 text-right text-indigo-800">
                        {monthProfitability == null ? "-" : `${monthProfitability.toFixed(2)}%`}
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-bold text-emerald-800">
                        {formatEuro(monthRevenue)}
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-bold text-primary-700">
                        {formatEuro(monthPayout)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          );
        })
      )}
    </div>
  );
}
