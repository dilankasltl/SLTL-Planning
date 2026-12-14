import { useState, useMemo, type ChangeEvent } from 'react';
import {
  X,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Search,
  Plus,
  RefreshCw,
  FileSpreadsheet,
} from 'lucide-react';
import { parseWorkOrderExcel, type ParsedWorkOrder } from '../lib/woParser';
import {
  matchWorkOrderRows,
  type TyreMasterDto,
  type RowMatchResult,
} from '../lib/tyreMatcher';
import { api, type WorkOrderDto } from '../lib/api';
import { MasterTyresModal } from './MasterTyresModal';

interface UploadWorkOrderModalProps {
  open: boolean;
  tyres: TyreMasterDto[];
  existingWorkOrders: WorkOrderDto[];
  defaultMonth: string;
  months: string[];
  onClose: () => void;
  onSaved: () => void;
  onTyreCreated: (tyre: TyreMasterDto) => void;
}

export function UploadWorkOrderModal({
  open,
  tyres,
  existingWorkOrders,
  defaultMonth,
  months,
  onClose,
  onSaved,
  onTyreCreated,
}: UploadWorkOrderModalProps) {
  const [selectedMonth, setSelectedMonth] = useState(defaultMonth || 'DEC');
  const [parsed, setParsed] = useState<ParsedWorkOrder | null>(null);
  const [woNo, setWoNo] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [revNo, setRevNo] = useState('00');
  const [preparedDate, setPreparedDate] = useState('');
  const [matches, setMatches] = useState<RowMatchResult[]>([]);
  const [fileName, setFileName] = useState('');
  const [parseError, setParseError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);

  // Picker modal state for changing/picking a row's tyre
  const [pickingRowIdx, setPickingRowIdx] = useState<number | null>(null);
  const [pickerScope, setPickerScope] = useState<
    'size_type_brand' | 'size_type' | 'same_size' | 'all'
  >('size_type_brand');
  const [pickerSearch, setPickerSearch] = useState('');

  // Quick-add new Master tyre modal state
  const [newTyreRowIdx, setNewTyreRowIdx] = useState<number | null>(null);

  const existingSameWo = useMemo(() => {
    const clean = woNo.trim().toUpperCase();
    if (!clean) return null;
    return existingWorkOrders.find((w) => w.woNo.trim().toUpperCase() === clean) || null;
  }, [woNo, existingWorkOrders]);

  const pickerResults = useMemo(() => {
    if (pickingRowIdx === null) return [];
    const rowMatch = matches[pickingRowIdx];
    let baseList = tyres;
    if (pickerScope === 'size_type_brand' && rowMatch) {
      baseList = rowMatch.sameSizeTypeBrandTyres;
    } else if (pickerScope === 'size_type' && rowMatch) {
      baseList = rowMatch.sameSizeAndTypeTyres;
    } else if (pickerScope === 'same_size' && rowMatch) {
      baseList = rowMatch.sameSizeTyres;
    }

    const q = pickerSearch.trim().toUpperCase();
    if (!q) {
      return baseList.slice(0, 120);
    }
    const tokens = q.split(/\s+/).filter(Boolean);
    return baseList
      .filter((t) => {
        const hay = `${t.pid} ${t.tyreName} ${t.comType} ${t.category}`.toUpperCase();
        return tokens.every((tok) => hay.includes(tok));
      })
      .slice(0, 100);
  }, [pickingRowIdx, pickerScope, pickerSearch, matches, tyres]);

  if (!open) return null;

  function resetState() {
    setParsed(null);
    setWoNo('');
    setCustomerName('');
    setRevNo('00');
    setPreparedDate('');
    setMatches([]);
    setFileName('');
    setParseError('');
    setSaveError('');
    setPickingRowIdx(null);
    setPickerScope('size_type_brand');
    setPickerSearch('');
    setNewTyreRowIdx(null);
  }

  function handleClose() {
    resetState();
    onClose();
  }

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setParseError('');
    setSaveError('');
    setFileName(file.name);

    try {
      const woData = await parseWorkOrderExcel(file);
      setParsed(woData);
      setWoNo(woData.woNo);
      setCustomerName(woData.customerName);
      setRevNo(woData.revNo || '00');
      setPreparedDate(woData.preparedDate || '');

      const matched = matchWorkOrderRows(woData.sltlRows, tyres);
      setMatches(matched);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Failed to read Work Order Excel');
      setParsed(null);
      setMatches([]);
    } finally {
      e.target.value = '';
    }
  }

  function selectTyreForRow(
    rowIdx: number,
    tyre: TyreMasterDto,
    matchType: 'manual' | 'new_tyre' = 'manual'
  ) {
    setMatches((prev) =>
      prev.map((m, i) =>
        i === rowIdx
          ? {
              ...m,
              matchedTyre: tyre,
              confidence: 'high',
              matchType,
              score: 100,
              reason:
                matchType === 'new_tyre'
                  ? 'Added as new Master tyre'
                  : 'Manually selected',
            }
          : m
      )
    );
    setPickingRowIdx(null);
    setPickerSearch('');
  }

  const unmatchedCount = matches.filter((m) => !m.matchedTyre).length;

  async function handleSave() {
    if (!parsed) return;
    if (!woNo.trim() || !customerName.trim()) {
      setSaveError('Work Order No and Customer Name are required.');
      return;
    }
    if (matches.length === 0) {
      setSaveError('No SLTL items found in this Work Order.');
      return;
    }
    if (unmatchedCount > 0) {
      setSaveError(
        `Please select a matching Master tyre (or add new) for the ${unmatchedCount} Not Matched item(s) before saving.`
      );
      return;
    }

    setSaving(true);
    setSaveError('');
    try {
      await api.saveWorkOrder({
        woNo: woNo.trim(),
        customerName: customerName.trim(),
        revNo: revNo.trim() || '00',
        preparedDate: preparedDate.trim(),
        month: selectedMonth,
        items: matches.map((m) => ({
          tyreMasterId: m.matchedTyre!._id,
          qty: m.row.qty,
          rawSize: m.row.size,
          rawRim: m.row.rim,
          rawEdc: m.row.edc,
          rawPlatform: m.row.platform,
          rawType: m.row.type,
          rawBrand: m.row.brand,
          rawSidewall: m.row.sidewall,
          rawWtInKgs: m.row.wtInKgs,
          rawRemarks: m.row.remarks,
          matchType: m.matchType,
        })),
        learnAliases: [],
      });

      resetState();
      onSaved();
      onClose();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to save Work Order');
    } finally {
      setSaving(false);
    }
  }

  const newTyreRow = newTyreRowIdx !== null ? matches[newTyreRowIdx]?.row : null;
  const suggestedNewName = newTyreRow
    ? [
        newTyreRow.size.replace(/\s+/g, ''),
        newTyreRow.rim && newTyreRow.rim !== '-' ? newTyreRow.rim : '',
        newTyreRow.type && newTyreRow.type !== '-' ? newTyreRow.type : '',
        newTyreRow.brand && newTyreRow.brand !== '-' ? `(${newTyreRow.brand})` : '',
        newTyreRow.sidewall && newTyreRow.sidewall !== '-' ? newTyreRow.sidewall : '',
        newTyreRow.edc && newTyreRow.edc !== '-' ? newTyreRow.edc : '',
      ]
        .filter(Boolean)
        .join(' ')
    : '';

  const activePickerRow = pickingRowIdx !== null ? matches[pickingRowIdx] : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-5">
      <div className="w-full max-w-6xl max-h-[92vh] rounded-2xl bg-white shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-900 text-white shrink-0">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-5 h-5 text-amber-400" />
            <div>
              <h2 className="text-base font-semibold">Upload Work Order (.xlsx)</h2>
              <p className="text-xs text-slate-400">
                Excel is parsed in-browser — only SLTL items &amp; quantities are saved to MongoDB
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Step 1: Month + File picker */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end bg-slate-50 border border-slate-200 rounded-xl p-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5">
                Assign Target Month *
              </label>
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                {months.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5">
                Work Order Excel File (.xlsx / .xls)
              </label>
              <label className="flex items-center justify-between gap-3 rounded-lg border-2 border-dashed border-blue-300 bg-blue-50/50 px-4 py-2 cursor-pointer hover:bg-blue-50 transition">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Upload className="w-5 h-5 text-blue-600 shrink-0" />
                  <span className="text-sm font-medium text-slate-700 truncate">
                    {fileName || 'Click to choose Work Order Excel file...'}
                  </span>
                </div>
                <span className="rounded-md bg-blue-600 px-3 py-1 text-xs font-semibold text-white shrink-0">
                  Browse
                </span>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {parseError && (
            <div className="rounded-xl bg-red-50 border border-red-200 p-4 text-sm text-red-700">
              {parseError}
            </div>
          )}

          {parsed && (
            <>
              {/* Extracted WO Header Card */}
              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">
                    Extracted Work Order Details
                  </h3>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 font-semibold text-emerald-700">
                      SLTL Rows: {parsed.sltlRows.length}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 font-medium text-slate-600">
                      Non-SLTL Skipped: {parsed.skippedRowsCount}
                    </span>
                  </div>
                </div>

                {existingSameWo && (
                  <div className="flex items-center gap-2 rounded-lg bg-amber-50 border border-amber-300 px-3.5 py-2.5 text-xs text-amber-900">
                    <RefreshCw className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                      <strong>WO NO {existingSameWo.woNo}</strong> already exists (REV{' '}
                      {existingSameWo.revNo}, Month {existingSameWo.month}). Saving will{' '}
                      <strong>replace</strong> the previous revision.
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-500 mb-1">
                      Customer Name
                    </label>
                    <input
                      type="text"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-900 focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 mb-1">
                      Work Order NO
                    </label>
                    <input
                      type="text"
                      value={woNo}
                      onChange={(e) => setWoNo(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold text-red-600 focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 mb-1">
                      Rev No
                    </label>
                    <input
                      type="text"
                      value={revNo}
                      onChange={(e) => setRevNo(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-900 focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Match Table */}
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="bg-slate-100 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200">
                  <div className="text-xs font-bold uppercase tracking-wide text-slate-700">
                    SLTL Line Items &amp; Master Tyre Matching
                  </div>
                  <div className="flex items-center gap-3 text-xs">
                    {unmatchedCount > 0 ? (
                      <span className="font-semibold text-red-600">
                        {unmatchedCount} Not Matched
                      </span>
                    ) : (
                      <span className="font-semibold text-emerald-700">
                        All {matches.length} items matched!
                      </span>
                    )}
                  </div>
                </div>

                {matches.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500">
                    No rows with <strong>LOCATION = SLTL</strong> were found in this Work Order.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                        <tr>
                          <th className="py-2.5 px-3 text-left">
                            WO Item (Size / Rim / EDC / Type / Brand / Sidewall)
                          </th>
                          <th className="py-2.5 px-3 text-right">QTY</th>
                          <th className="py-2.5 px-3 text-left">Match Status</th>
                          <th className="py-2.5 px-3 text-left">
                            Matched Master Tyre (PID · Name · Wt)
                          </th>
                          <th className="py-2.5 px-3 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {matches.map((m, idx) => {
                          const isOk = Boolean(m.matchedTyre);
                          return (
                            <tr
                              key={idx}
                              className={!isOk ? 'bg-red-50/60' : 'bg-white'}
                            >
                              <td className="py-2.5 px-3">
                                <div className="font-semibold text-slate-900">
                                  {m.row.size}
                                  {m.row.edc && m.row.edc !== '-' && (
                                    <span className="ml-2 rounded bg-purple-100 px-1.5 py-0.5 text-[11px] font-bold text-purple-800">
                                      {m.row.edc}
                                    </span>
                                  )}
                                </div>
                                <div className="text-slate-500 mt-0.5">
                                  Rim: {m.row.rim || '-'} · Plat: {m.row.platform || '-'} · Type:{' '}
                                  {m.row.type || '-'} · Brand: {m.row.brand || '-'} · SW:{' '}
                                  {m.row.sidewall || '-'}
                                </div>
                                {m.row.remarks && (
                                  <div className="text-[11px] text-slate-500 italic mt-0.5">
                                    Note: {m.row.remarks}
                                  </div>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-right font-bold text-slate-900 text-sm">
                                {m.row.qty}
                              </td>
                              <td className="py-2.5 px-3">
                                {isOk ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 font-semibold text-emerald-800">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    {m.matchType === 'new_tyre'
                                      ? 'New Tyre'
                                      : m.matchType === 'manual'
                                        ? 'Selected'
                                        : 'Matched'}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 font-semibold text-red-800">
                                    <AlertTriangle className="w-3.5 h-3.5" />
                                    Not Matched
                                  </span>
                                )}
                                <div className="text-[11px] text-slate-500 mt-0.5">{m.reason}</div>
                              </td>
                              <td className="py-2.5 px-3">
                                {m.matchedTyre ? (
                                  <div>
                                    <div className="font-semibold text-slate-900">
                                      {m.matchedTyre.tyreName}
                                    </div>
                                    <div className="text-slate-500 mt-0.5">
                                      PID:{' '}
                                      <span className="font-mono">
                                        {m.matchedTyre.pid || '-'}
                                      </span>{' '}
                                      · Com: {m.matchedTyre.comType || '-'} · Green Wt:{' '}
                                      <strong>{m.matchedTyre.greenTyreWeight} kg</strong> · Req Wt:{' '}
                                      <strong>
                                        {(m.row.qty * m.matchedTyre.greenTyreWeight).toFixed(2)} kg
                                      </strong>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="space-y-1.5">
                                    {(() => {
                                      const quickList =
                                        m.sameSizeTypeBrandTyres.length > 0
                                          ? m.sameSizeTypeBrandTyres
                                          : m.sameSizeAndTypeTyres.length > 0
                                            ? m.sameSizeAndTypeTyres
                                            : m.sameSizeTyres;
                                      const quickLabel =
                                        m.sameSizeTypeBrandTyres.length > 0
                                          ? `${m.sizeDimensionLabel} + ${m.row.type} + ${m.row.brand}`
                                          : m.sameSizeAndTypeTyres.length > 0
                                            ? `${m.sizeDimensionLabel} + ${m.row.type}`
                                            : m.sizeDimensionLabel;
                                      return (
                                        <>
                                          <div className="text-red-700 font-semibold">
                                            Not Matched — select matching {quickLabel} tyre:
                                          </div>
                                          {quickList.length > 0 && (
                                            <select
                                              defaultValue=""
                                              onChange={(e) => {
                                                const picked = quickList.find(
                                                  (t) => t._id === e.target.value
                                                );
                                                if (picked) selectTyreForRow(idx, picked, 'manual');
                                              }}
                                              className="w-full max-w-md rounded-lg border border-red-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none"
                                            >
                                              <option value="" disabled>
                                                -- Select from {quickList.length} {quickLabel} tyres --
                                              </option>
                                              {quickList.map((t) => (
                                                <option key={t._id} value={t._id}>
                                                  {t.tyreName} (PID: {t.pid || '-'} | {t.comType || '-'} |{' '}
                                                  {t.greenTyreWeight} kg)
                                                </option>
                                              ))}
                                            </select>
                                          )}
                                        </>
                                      );
                                    })()}
                                  </div>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPickingRowIdx(idx);
                                      setPickerScope(
                                        m.sameSizeTypeBrandTyres.length > 0
                                          ? 'size_type_brand'
                                          : m.sameSizeAndTypeTyres.length > 0
                                            ? 'size_type'
                                            : m.sameSizeTyres.length > 0
                                              ? 'same_size'
                                              : 'all'
                                      );
                                      setPickerSearch('');
                                    }}
                                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-100"
                                  >
                                    {(() => {
                                      const cnt =
                                        m.sameSizeTypeBrandTyres.length > 0
                                          ? m.sameSizeTypeBrandTyres.length
                                          : m.sameSizeAndTypeTyres.length > 0
                                            ? m.sameSizeAndTypeTyres.length
                                            : m.sameSizeTyres.length;
                                      return m.matchedTyre
                                        ? `Change${cnt ? ` (${cnt})` : ''}`
                                        : `Browse (${cnt})`;
                                    })()}
                                  </button>
                                  {!m.matchedTyre && (
                                    <button
                                      type="button"
                                      onClick={() => setNewTyreRowIdx(idx)}
                                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 font-semibold text-white hover:bg-emerald-700"
                                    >
                                      <Plus className="w-3.5 h-3.5" />
                                      Add New
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}

          {saveError && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
              {saveError}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 bg-slate-50 border-t border-slate-200 shrink-0">
          <button
            type="button"
            onClick={handleClose}
            className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-200"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!parsed || matches.length === 0 || saving}
            onClick={handleSave}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {saving
              ? 'Saving...'
              : existingSameWo
                ? `Replace WO ${woNo}`
                : 'Save Work Order'}
          </button>
        </div>
      </div>

      {/* Master Tyre Picker Sub-Modal */}
      {pickingRowIdx !== null && activePickerRow && (
        <div className="fixed inset-0 z-[55] flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-2xl max-h-[82vh] rounded-2xl bg-white shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h4 className="text-sm font-semibold">Select Master Tyre</h4>
                <p className="text-xs text-slate-400">
                  WO Row: {activePickerRow.row.size} · Rim: {activePickerRow.row.rim || '-'} ·{' '}
                  {activePickerRow.row.edc || '-'} · Type: {activePickerRow.row.type || '-'} ·{' '}
                  Brand: {activePickerRow.row.brand || '-'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPickingRowIdx(null)}
                className="rounded-lg p-1 text-slate-300 hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scope Tabs: Same Size vs All Master */}
            <div className="px-4 pt-3 pb-2 border-b border-slate-200 bg-slate-50 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="inline-flex rounded-lg bg-slate-200 p-0.5 text-xs flex-wrap">
                  <button
                    type="button"
                    onClick={() => setPickerScope('size_type_brand')}
                    className={`rounded-md px-2.5 py-1 font-semibold transition ${
                      pickerScope === 'size_type_brand'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Size + Type + Brand ({activePickerRow.sameSizeTypeBrandTyres.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setPickerScope('size_type')}
                    className={`rounded-md px-2.5 py-1 font-semibold transition ${
                      pickerScope === 'size_type'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Size + Type ({activePickerRow.sameSizeAndTypeTyres.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setPickerScope('same_size')}
                    className={`rounded-md px-2.5 py-1 font-semibold transition ${
                      pickerScope === 'same_size'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Size {activePickerRow.sizeDimensionLabel} ({activePickerRow.sameSizeTyres.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setPickerScope('all')}
                    className={`rounded-md px-2.5 py-1 font-semibold transition ${
                      pickerScope === 'all'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    All ({tyres.length})
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const rowIdx = pickingRowIdx;
                    setPickingRowIdx(null);
                    setNewTyreRowIdx(rowIdx);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add New Tyre
                </button>
              </div>

              <div className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5">
                <Search className="w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  autoFocus
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  placeholder="Filter by PID, Tyre Name, Com Type, EDC..."
                  className="flex-1 bg-transparent text-sm focus:outline-none"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {pickerResults.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-500">
                  No tyres found. Switch to &ldquo;All Master Tyres&rdquo; or click &ldquo;Add New
                  Tyre&rdquo;.
                </div>
              ) : (
                pickerResults.map((t) => (
                  <button
                    key={t._id}
                    type="button"
                    onClick={() => selectTyreForRow(pickingRowIdx, t, 'manual')}
                    className="w-full text-left px-4 py-2.5 hover:bg-blue-50 transition flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-xs font-semibold text-slate-900">{t.tyreName}</div>
                      <div className="text-[11px] text-slate-500">
                        PID: {t.pid || '-'} · Cat: {t.category || '-'} · Com: {t.comType || '-'} ·
                        CT: {t.curingTime || '-'}
                      </div>
                    </div>
                    <div className="text-xs font-bold text-slate-700 shrink-0">
                      {t.greenTyreWeight} kg
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Quick-Add New Master Tyre Modal */}
      <MasterTyresModal
        open={newTyreRowIdx !== null}
        prefillName={suggestedNewName}
        prefillComType={newTyreRow?.type || ''}
        prefillWeight={newTyreRow?.wtInKgs || 0}
        onClose={() => setNewTyreRowIdx(null)}
        onSaved={(createdTyre) => {
          onTyreCreated(createdTyre);
          if (newTyreRowIdx !== null) {
            selectTyreForRow(newTyreRowIdx, createdTyre, 'new_tyre');
          }
        }}
      />
    </div>
  );
}
