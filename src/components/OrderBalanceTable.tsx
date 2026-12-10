import { useMemo, useState } from 'react';
import {
  Search,
  Download,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Filter,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import type { TyreMasterDto } from '../lib/tyreMatcher';
import type { WorkOrderDto } from '../lib/api';

interface OrderBalanceTableProps {
  tyres: TyreMasterDto[];
  workOrders: WorkOrderDto[];
  activeMonth: string;
  isAdmin: boolean;
  onEditTyre: (tyre: TyreMasterDto) => void;
}

const CATEGORIES = ['ALL', 'SRT', 'POB', 'SKS', 'PBB', 'APW', 'TLH', 'SS'];
const PAGE_SIZE = 100;

export function OrderBalanceTable({
  tyres,
  workOrders,
  activeMonth,
  isAdmin,
  onEditTyre,
}: OrderBalanceTableProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('ALL');
  const [onlyOrdered, setOnlyOrdered] = useState(false);
  const [woMonthFilter, setWoMonthFilter] = useState('ALL');
  const [page, setPage] = useState(1);

  // Filter visible Work Order columns if user filters WO columns by month
  const visibleWOs = useMemo(() => {
    if (woMonthFilter === 'ALL') return workOrders;
    return workOrders.filter((w) => w.month === woMonthFilter);
  }, [workOrders, woMonthFilter]);

  const woMonthsPresent = useMemo(() => {
    return Array.from(new Set(workOrders.map((w) => w.month))).sort();
  }, [workOrders]);

  // Build fast lookup: tyreId -> { totalQty, thisMonthQty, byWoId: Record<string, number> }
  const { tyreTotalsMap, woColumnTotals, grandTotals } = useMemo(() => {
    const map = new Map<
      string,
      { totalQty: number; thisMonthQty: number; byWoId: Record<string, number> }
    >();
    const woColSum: Record<string, number> = {};

    for (const wo of workOrders) {
      let woSum = 0;
      const isThisMonth = wo.month === activeMonth;
      for (const item of wo.items) {
        const tid = String(item.tyreMasterId);
        let entry = map.get(tid);
        if (!entry) {
          entry = { totalQty: 0, thisMonthQty: 0, byWoId: {} };
          map.set(tid, entry);
        }
        entry.totalQty += item.qty;
        if (isThisMonth) {
          entry.thisMonthQty += item.qty;
        }
        entry.byWoId[wo._id] = (entry.byWoId[wo._id] || 0) + item.qty;
        woSum += item.qty;
      }
      woColSum[wo._id] = woSum;
    }

    let totalReqPcs = 0;
    let thisMonthReqPcs = 0;
    let totalReqWeight = 0;
    let thisMonthReqWeight = 0;

    for (const t of tyres) {
      const stats = map.get(t._id);
      if (!stats) continue;
      totalReqPcs += stats.totalQty;
      thisMonthReqPcs += stats.thisMonthQty;
      totalReqWeight += stats.totalQty * (t.greenTyreWeight || 0);
      thisMonthReqWeight += stats.thisMonthQty * (t.greenTyreWeight || 0);
    }

    return {
      tyreTotalsMap: map,
      woColumnTotals: woColSum,
      grandTotals: {
        totalReqPcs,
        thisMonthReqPcs,
        totalReqWeight,
        thisMonthReqWeight,
      },
    };
  }, [tyres, workOrders, activeMonth]);

  const filteredTyres = useMemo(() => {
    const q = search.trim().toUpperCase();
    const tokens = q ? q.split(/\s+/).filter(Boolean) : [];

    return tyres.filter((t) => {
      if (category !== 'ALL' && t.category !== category) return false;
      if (onlyOrdered) {
        const stats = tyreTotalsMap.get(t._id);
        if (!stats || stats.totalQty <= 0) return false;
      }
      if (tokens.length > 0) {
        const hay = `${t.pid} ${t.pid2} ${t.tyreName} ${t.comType} ${t.category}`.toUpperCase();
        if (!tokens.every((tok) => hay.includes(tok))) return false;
      }
      return true;
    });
  }, [tyres, category, onlyOrdered, search, tyreTotalsMap]);

  const totalPages = Math.max(1, Math.ceil(filteredTyres.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredTyres.slice(start, start + PAGE_SIZE);
  }, [filteredTyres, safePage]);

  function handleExportExcel() {
    const header = [
      'PID',
      'SRT/POB',
      'Green Tyre Weight',
      'Curing Time',
      'Com Type',
      'Tyre Name',
      'Total Requirement PCS',
      `This Month (${activeMonth}) PCS`,
      'Total Requirement Weight (kg)',
      `This Month (${activeMonth}) Weight (kg)`,
      ...visibleWOs.map((wo) => `${wo.month} | ${wo.woNo} (REV ${wo.revNo}) - ${wo.customerName}`),
    ];

    const body = filteredTyres.map((t) => {
      const stats = tyreTotalsMap.get(t._id);
      const totPcs = stats?.totalQty || 0;
      const monPcs = stats?.thisMonthQty || 0;
      const wt = t.greenTyreWeight || 0;
      return [
        t.pid,
        t.category,
        wt,
        t.curingTime,
        t.comType,
        t.tyreName,
        totPcs,
        monPcs,
        Number((totPcs * wt).toFixed(2)),
        Number((monPcs * wt).toFixed(2)),
        ...visibleWOs.map((wo) => stats?.byWoId[wo._id] || ''),
      ];
    });

    const ws = XLSX.utils.aoa_to_sheet([header, ...body]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'ORDER BALANCE');
    XLSX.writeFile(wb, `SLTL_ORDER_BALANCE_${activeMonth}.xlsx`);
  }

  return (
    <div className="space-y-4">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-xs">
          <div className="text-xs font-semibold uppercase text-slate-500">Master Tyres</div>
          <div className="text-2xl font-bold text-slate-900 mt-1">
            {tyres.length.toLocaleString()}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">{workOrders.length} Work Orders</div>
        </div>
        <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-xs">
          <div className="text-xs font-semibold uppercase text-slate-500">Total Req PCS</div>
          <div className="text-2xl font-bold text-blue-700 mt-1">
            {grandTotals.totalReqPcs.toLocaleString()}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">Across all Work Orders</div>
        </div>
        <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-4 shadow-xs">
          <div className="text-xs font-semibold uppercase text-emerald-800">
            This Month ({activeMonth}) PCS
          </div>
          <div className="text-2xl font-bold text-emerald-700 mt-1">
            {grandTotals.thisMonthReqPcs.toLocaleString()}
          </div>
          <div className="text-xs text-emerald-700/80 mt-0.5">Selected active month</div>
        </div>
        <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-xs">
          <div className="text-xs font-semibold uppercase text-slate-500">Total Req Weight</div>
          <div className="text-2xl font-bold text-slate-900 mt-1">
            {grandTotals.totalReqWeight.toLocaleString(undefined, { maximumFractionDigits: 1 })}{' '}
            <span className="text-sm font-medium text-slate-500">kg</span>
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            {(grandTotals.totalReqWeight / 1000).toFixed(2)} MT
          </div>
        </div>
        <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-4 shadow-xs">
          <div className="text-xs font-semibold uppercase text-amber-900">
            This Month ({activeMonth}) Wt
          </div>
          <div className="text-2xl font-bold text-amber-800 mt-1">
            {grandTotals.thisMonthReqWeight.toLocaleString(undefined, {
              maximumFractionDigits: 1,
            })}{' '}
            <span className="text-sm font-medium text-amber-700">kg</span>
          </div>
          <div className="text-xs text-amber-800/80 mt-0.5">
            {(grandTotals.thisMonthReqWeight / 1000).toFixed(2)} MT
          </div>
        </div>
      </div>

      {/* Filter & Actions Bar */}
      <div className="rounded-xl bg-white border border-slate-200 p-3.5 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search PID, Tyre Name, Com Type..."
              className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>

          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c === 'ALL' ? 'All Categories' : c}
              </option>
            ))}
          </select>

          {woMonthsPresent.length > 0 && (
            <div className="flex items-center gap-1.5">
              <Filter className="w-4 h-4 text-slate-400" />
              <select
                value={woMonthFilter}
                onChange={(e) => setWoMonthFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
              >
                <option value="ALL">All WO Months ({workOrders.length})</option>
                {woMonthsPresent.map((m) => (
                  <option key={m} value={m}>
                    WO Month: {m}
                  </option>
                ))}
              </select>
            </div>
          )}

          <label className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 cursor-pointer hover:bg-slate-50 select-none">
            <input
              type="checkbox"
              checked={onlyOrdered}
              onChange={(e) => {
                setOnlyOrdered(e.target.checked);
                setPage(1);
              }}
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
            />
            Active Orders Only (&gt; 0)
          </label>
        </div>

        <button
          type="button"
          onClick={handleExportExcel}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          <Download className="w-4 h-4 text-emerald-600" />
          Export Excel
        </button>
      </div>

      {/* Main Matrix Table */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="overflow-auto table-scroll max-h-[68vh]">
          <table className="w-max min-w-full border-collapse text-xs">
            <thead className="sticky top-0 z-20 bg-slate-900 text-white">
              <tr>
                <th className="sticky left-0 z-30 bg-slate-900 px-3 py-2.5 text-left font-semibold border-r border-slate-700 min-w-[90px]">
                  PID
                </th>
                <th className="px-2.5 py-2.5 text-right font-semibold border-r border-slate-700 min-w-[78px]">
                  Green Wt
                </th>
                <th className="px-2.5 py-2.5 text-center font-semibold border-r border-slate-700 min-w-[92px]">
                  Curing Time
                </th>
                <th className="px-2.5 py-2.5 text-center font-semibold border-r border-slate-700 min-w-[70px]">
                  Com Type
                </th>
                <th className="sticky left-[90px] z-30 bg-slate-900 px-3 py-2.5 text-left font-semibold border-r border-slate-700 min-w-[280px] max-w-[340px]">
                  Tyre Name
                </th>
                <th className="bg-blue-950 px-3 py-2.5 text-right font-semibold border-r border-slate-700 min-w-[85px]">
                  Total Req PCS
                </th>
                <th className="bg-emerald-950 px-3 py-2.5 text-right font-semibold border-r border-slate-700 min-w-[95px]">
                  {activeMonth} PCS
                </th>
                <th className="bg-blue-950 px-3 py-2.5 text-right font-semibold border-r border-slate-700 min-w-[98px]">
                  Total Req Wt
                </th>
                <th className="bg-emerald-950 px-3 py-2.5 text-right font-semibold border-r border-slate-700 min-w-[105px]">
                  {activeMonth} Wt
                </th>

                {visibleWOs.map((wo) => (
                  <th
                    key={wo._id}
                    className="px-3 py-2 text-center border-r border-slate-700 min-w-[155px] max-w-[190px] align-top bg-slate-800"
                  >
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          wo.month === activeMonth
                            ? 'bg-emerald-500 text-white'
                            : 'bg-slate-700 text-slate-200'
                        }`}
                      >
                        {wo.month}
                      </span>
                      <span className="text-[10px] text-slate-300 font-medium">
                        REV {wo.revNo}
                      </span>
                    </div>
                    <div className="text-xs font-bold text-amber-300 truncate" title={wo.woNo}>
                      {wo.woNo}
                    </div>
                    <div
                      className="text-[11px] font-medium text-slate-200 truncate mt-0.5"
                      title={wo.customerName}
                    >
                      {wo.customerName}
                    </div>
                    <div className="text-[10px] text-blue-300 font-semibold mt-1 border-t border-slate-700 pt-0.5">
                      Sum: {woColumnTotals[wo._id] || 0} pcs
                    </div>
                  </th>
                ))}
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {pageRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={9 + visibleWOs.length}
                    className="py-12 text-center text-sm text-slate-500"
                  >
                    No matching tyres found.
                  </td>
                </tr>
              ) : (
                pageRows.map((t) => {
                  const stats = tyreTotalsMap.get(t._id);
                  const totPcs = stats?.totalQty || 0;
                  const monPcs = stats?.thisMonthQty || 0;
                  const wt = t.greenTyreWeight || 0;
                  const totWt = totPcs * wt;
                  const monWt = monPcs * wt;
                  const hasOrder = totPcs > 0;

                  return (
                    <tr
                      key={t._id}
                      className={`hover:bg-blue-50/50 transition ${
                        hasOrder ? 'bg-white' : 'bg-slate-50/40'
                      }`}
                    >
                      <td className="sticky left-0 z-10 bg-inherit px-3 py-2 font-mono text-slate-700 border-r border-slate-200 whitespace-nowrap">
                        {t.pid || '-'}
                      </td>
                      <td className="px-2.5 py-2 text-right font-medium text-slate-700 border-r border-slate-100 tabular-nums">
                        {wt ? wt.toFixed(2).replace(/\.00$/, '') : '-'}
                      </td>
                      <td className="px-2.5 py-2 text-center text-slate-600 border-r border-slate-100 whitespace-nowrap">
                        {t.curingTime || '-'}
                      </td>
                      <td className="px-2.5 py-2 text-center font-semibold text-slate-700 border-r border-slate-100 whitespace-nowrap">
                        {t.comType || '-'}
                      </td>
                      <td className="sticky left-[90px] z-10 bg-inherit px-3 py-2 font-medium text-slate-900 border-r border-slate-200 max-w-[340px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate" title={t.tyreName}>
                            {t.tyreName}
                          </span>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => onEditTyre(t)}
                              title="Edit Master Tyre"
                              className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700 shrink-0"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </td>

                      <td
                        className={`px-3 py-2 text-right font-bold border-r border-slate-100 tabular-nums ${
                          totPcs > 0 ? 'bg-blue-50/60 text-blue-800' : 'text-slate-300'
                        }`}
                      >
                        {totPcs > 0 ? totPcs : '-'}
                      </td>
                      <td
                        className={`px-3 py-2 text-right font-bold border-r border-slate-100 tabular-nums ${
                          monPcs > 0 ? 'bg-emerald-50/70 text-emerald-800' : 'text-slate-300'
                        }`}
                      >
                        {monPcs > 0 ? monPcs : '-'}
                      </td>
                      <td
                        className={`px-3 py-2 text-right font-semibold border-r border-slate-100 tabular-nums ${
                          totWt > 0 ? 'bg-blue-50/40 text-slate-800' : 'text-slate-300'
                        }`}
                      >
                        {totWt > 0 ? totWt.toFixed(2) : '-'}
                      </td>
                      <td
                        className={`px-3 py-2 text-right font-semibold border-r border-slate-200 tabular-nums ${
                          monWt > 0 ? 'bg-emerald-50/50 text-slate-800' : 'text-slate-300'
                        }`}
                      >
                        {monWt > 0 ? monWt.toFixed(2) : '-'}
                      </td>

                      {visibleWOs.map((wo) => {
                        const qty = stats?.byWoId[wo._id] || 0;
                        return (
                          <td
                            key={wo._id}
                            className={`px-3 py-2 text-center border-r border-slate-100 tabular-nums ${
                              qty > 0
                                ? wo.month === activeMonth
                                  ? 'bg-emerald-50 font-bold text-emerald-800'
                                  : 'bg-amber-50/70 font-bold text-amber-900'
                                : 'text-slate-300'
                            }`}
                          >
                            {qty > 0 ? qty : ''}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-slate-50 border-t border-slate-200 text-xs text-slate-600">
          <div>
            Showing{' '}
            <strong>
              {filteredTyres.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1}–
              {Math.min(safePage * PAGE_SIZE, filteredTyres.length)}
            </strong>{' '}
            of <strong>{filteredTyres.length.toLocaleString()}</strong> tyres
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-medium hover:bg-slate-100 disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Prev
            </button>
            <span className="px-2 font-semibold">
              Page {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-medium hover:bg-slate-100 disabled:opacity-40"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
