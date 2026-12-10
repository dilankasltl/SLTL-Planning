import { useState } from 'react';
import { X, Trash2, FileSpreadsheet, ChevronDown, ChevronRight } from 'lucide-react';
import { api, type WorkOrderDto } from '../lib/api';

interface WorkOrdersDrawerProps {
  open: boolean;
  workOrders: WorkOrderDto[];
  months: string[];
  onClose: () => void;
  onUpdated: () => void;
}

export function WorkOrdersDrawer({
  open,
  workOrders,
  months,
  onClose,
  onUpdated,
}: WorkOrdersDrawerProps) {
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  if (!open) return null;

  const filtered = workOrders.filter((wo) => {
    const q = search.trim().toUpperCase();
    if (!q) return true;
    return (
      wo.woNo.toUpperCase().includes(q) ||
      wo.customerName.toUpperCase().includes(q) ||
      wo.month.toUpperCase().includes(q)
    );
  });

  async function handleMonthChange(id: string, month: string) {
    setBusyId(id);
    try {
      await api.updateWorkOrder(id, { month });
      onUpdated();
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(wo: WorkOrderDto) {
    if (!window.confirm(`Delete Work Order ${wo.woNo} (${wo.customerName})?`)) return;
    setBusyId(wo._id);
    try {
      await api.deleteWorkOrder(wo._id);
      onUpdated();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 backdrop-blur-xs">
      <div className="w-full max-w-2xl bg-white h-full shadow-2xl flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 bg-slate-900 text-white">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-5 h-5 text-blue-400" />
            <div>
              <h2 className="text-base font-semibold">Uploaded Work Orders ({workOrders.length})</h2>
              <p className="text-xs text-slate-400">Change assigned month, inspect items, or delete</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 border-b border-slate-200 bg-slate-50">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by WO NO, Customer Name, or Month..."
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm focus:border-blue-600 focus:outline-none"
          />
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {filtered.length === 0 ? (
            <div className="text-center py-12 text-slate-500 text-sm">
              No Work Orders found.
            </div>
          ) : (
            filtered.map((wo) => {
              const isExpanded = expandedId === wo._id;
              return (
                <div
                  key={wo._id}
                  className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden"
                >
                  <div className="p-4 flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : wo._id)}
                      className="flex items-start gap-2 text-left flex-1 min-w-[220px]"
                    >
                      {isExpanded ? (
                        <ChevronDown className="w-4 h-4 mt-1 text-slate-400 shrink-0" />
                      ) : (
                        <ChevronRight className="w-4 h-4 mt-1 text-slate-400 shrink-0" />
                      )}
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-slate-900 text-sm">{wo.woNo}</span>
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                            REV {wo.revNo}
                          </span>
                          <span className="rounded bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700">
                            {wo.totalQty} PCS · {wo.totalWeight.toFixed(1)} kg
                          </span>
                        </div>
                        <div className="text-xs text-slate-600 mt-0.5">{wo.customerName}</div>
                      </div>
                    </button>

                    <div className="flex items-center gap-2">
                      <select
                        value={wo.month}
                        disabled={busyId === wo._id}
                        onChange={(e) => handleMonthChange(wo._id, e.target.value)}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-blue-600 focus:outline-none"
                      >
                        {months.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={busyId === wo._id}
                        onClick={() => handleDelete(wo)}
                        title="Delete Work Order"
                        className="rounded-lg p-1.5 text-red-600 hover:bg-red-50 disabled:opacity-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="border-t border-slate-100 bg-slate-50 px-4 py-3">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="text-left text-slate-500 border-b border-slate-200">
                            <th className="py-1.5 pr-2">PID</th>
                            <th className="py-1.5 pr-2">Matched Tyre Name</th>
                            <th className="py-1.5 pr-2 text-right">QTY</th>
                            <th className="py-1.5 text-right">Weight (kg)</th>
                          </tr>
                        </thead>
                        <tbody>
                          {wo.items.map((item, idx) => (
                            <tr key={idx} className="border-b border-slate-100 last:border-0">
                              <td className="py-1.5 pr-2 font-mono text-slate-700">
                                {item.pid || '-'}
                              </td>
                              <td className="py-1.5 pr-2 font-medium text-slate-900">
                                {item.tyreName}
                              </td>
                              <td className="py-1.5 pr-2 text-right font-semibold">{item.qty}</td>
                              <td className="py-1.5 text-right text-slate-600">
                                {(item.qty * item.greenTyreWeight).toFixed(2)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
