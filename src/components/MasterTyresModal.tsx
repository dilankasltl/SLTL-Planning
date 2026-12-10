import { useState, useEffect, type FormEvent } from 'react';
import { X, PlusCircle, Save } from 'lucide-react';
import { api } from '../lib/api';
import type { TyreMasterDto } from '../lib/tyreMatcher';

interface MasterTyresModalProps {
  open: boolean;
  initialTyre?: TyreMasterDto | null;
  prefillName?: string;
  prefillComType?: string;
  prefillWeight?: number;
  onClose: () => void;
  onSaved: (tyre: TyreMasterDto, isNew: boolean) => void;
}

const CATEGORIES = ['SRT', 'POB', 'SKS', 'PBB', 'APW', 'TLH', 'SS'];

export function MasterTyresModal({
  open,
  initialTyre,
  prefillName = '',
  prefillComType = '',
  prefillWeight = 0,
  onClose,
  onSaved,
}: MasterTyresModalProps) {
  const [pid, setPid] = useState('');
  const [pid2, setPid2] = useState('');
  const [category, setCategory] = useState('POB');
  const [greenTyreWeight, setGreenTyreWeight] = useState('');
  const [curingTime, setCuringTime] = useState('');
  const [comType, setComType] = useState('');
  const [tyreName, setTyreName] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (initialTyre) {
      setPid(initialTyre.pid || '');
      setPid2(initialTyre.pid2 || '');
      setCategory(initialTyre.category || 'POB');
      setGreenTyreWeight(String(initialTyre.greenTyreWeight ?? ''));
      setCuringTime(initialTyre.curingTime || '');
      setComType(initialTyre.comType || '');
      setTyreName(initialTyre.tyreName || '');
    } else {
      setPid('');
      setPid2('');
      setCategory('SKS');
      setGreenTyreWeight(prefillWeight ? String(prefillWeight) : '');
      setCuringTime('');
      setComType(prefillComType);
      setTyreName(prefillName);
    }
    setError('');
  }, [open, initialTyre, prefillName, prefillComType, prefillWeight]);

  if (!open) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const payload = {
        pid: pid.trim(),
        pid2: pid2.trim(),
        category: category.trim().toUpperCase(),
        greenTyreWeight: Number(greenTyreWeight) || 0,
        curingTime: curingTime.trim(),
        comType: comType.trim().toUpperCase(),
        tyreName: tyreName.trim(),
      };

      if (initialTyre) {
        const res = await api.updateTyre(initialTyre._id, payload);
        onSaved(res.tyre, false);
      } else {
        const res = await api.createTyre(payload);
        onSaved(res.tyre, true);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save tyre');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 bg-slate-900 text-white">
          <div className="flex items-center gap-2">
            <PlusCircle className="w-5 h-5 text-emerald-400" />
            <h3 className="text-base font-semibold">
              {initialTyre ? 'Edit Master Tyre' : 'Add New Tyre to Master'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-sm text-red-700">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
              Tyre Name *
            </label>
            <input
              type="text"
              required
              value={tyreName}
              onChange={(e) => setTyreName(e.target.value)}
              placeholder="e.g. 31X10X20 NUMA 7.50-20 SK1X ND (WITH APERTURE) EDC 501"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                PID
              </label>
              <input
                type="text"
                value={pid}
                onChange={(e) => setPid(e.target.value)}
                placeholder="e.g. 246094 or P-090452"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                Category (SRT/POB)
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                Green Tyre Wt (kg) *
              </label>
              <input
                type="number"
                step="any"
                required
                value={greenTyreWeight}
                onChange={(e) => setGreenTyreWeight(e.target.value)}
                placeholder="e.g. 117.7"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                Curing Time
              </label>
              <input
                type="text"
                value={curingTime}
                onChange={(e) => setCuringTime(e.target.value)}
                placeholder="e.g. 4.30/3.10/1.20"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                Com Type
              </label>
              <input
                type="text"
                value={comType}
                onChange={(e) => setComType(e.target.value)}
                placeholder="e.g. P5 / P32"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
              <p className="text-[10px] text-slate-400 mt-0.5">Ending &lsquo;3&rsquo; auto-saves as &lsquo;2&rsquo; (e.g. P33 → P32)</p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving...' : initialTyre ? 'Update Tyre' : 'Add Tyre'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
