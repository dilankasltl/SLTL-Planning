import { useEffect, useState, useCallback } from 'react';
import {
  Upload,
  LogIn,
  LogOut,
  FileSpreadsheet,
  PlusCircle,
  Calendar,
  ShieldCheck,
  Eye,
  RefreshCw,
} from 'lucide-react';
import { api, getToken, setToken, type UserDto, type WorkOrderDto } from './lib/api';
import type { TyreMasterDto } from './lib/tyreMatcher';
import { OrderBalanceTable } from './components/OrderBalanceTable';
import { LoginModal } from './components/LoginModal';
import { UploadWorkOrderModal } from './components/UploadWorkOrderModal';
import { WorkOrdersDrawer } from './components/WorkOrdersDrawer';
import { MasterTyresModal } from './components/MasterTyresModal';

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC', 'NXT'];

export function App() {
  const [tyres, setTyres] = useState<TyreMasterDto[]>([]);
  const [workOrders, setWorkOrders] = useState<WorkOrderDto[]>([]);
  const [activeMonth, setActiveMonth] = useState('DEC');
  const [user, setUser] = useState<UserDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Modals / Drawers
  const [loginOpen, setLoginOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [woDrawerOpen, setWoDrawerOpen] = useState(false);
  const [tyreModalOpen, setTyreModalOpen] = useState(false);
  const [editingTyre, setEditingTyre] = useState<TyreMasterDto | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getPlanningData();
      setTyres(data.tyres);
      setWorkOrders(data.workOrders);
      if (data.settings?.activeMonth) {
        setActiveMonth(data.settings.activeMonth);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load planning data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    const token = getToken();
    if (token) {
      api
        .me()
        .then((res) => setUser(res.user))
        .catch(() => {
          setToken(null);
          setUser(null);
        });
    }
  }, [loadData]);

  async function handleMonthChange(nextMonth: string) {
    setActiveMonth(nextMonth);
    if (user) {
      try {
        await api.updateSettings(nextMonth);
      } catch {
        // Non-blocking: viewer can still inspect selected month locally
      }
    }
  }

  function handleLogout() {
    setToken(null);
    setUser(null);
  }

  function handleTyreSaved(saved: TyreMasterDto, isNew: boolean) {
    setTyres((prev) => {
      if (isNew) return [...prev, saved];
      return prev.map((t) => (t._id === saved._id ? saved : t));
    });
  }

  const isAdmin = user?.role === 'admin';

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 text-white border-b border-slate-800/90 shadow-md">
        <div className="max-w-[1700px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <div className="rounded-xl bg-white px-3 py-1.5 shadow-sm flex items-center shrink-0">
              <img
                src="/logo.png"
                alt="TVS SUN-TWS"
                className="h-7 sm:h-8 w-auto object-contain"
              />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-bold leading-tight tracking-tight">
                SLTL Order Balance &amp; Production Planning
              </h1>
              <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5">
                {isAdmin ? (
                  <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Logged in as {user.displayName} (Planner Admin)
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-slate-400">
                    <Eye className="w-3.5 h-3.5" />
                    Public View (Read-Only)
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Active This-Month Selector */}
            <div className="flex items-center gap-2 rounded-lg bg-slate-900 border border-slate-700 px-3 py-1.5">
              <Calendar className="w-4 h-4 text-emerald-400" />
              <span className="text-xs font-medium text-slate-300">This Month:</span>
              <select
                value={activeMonth}
                onChange={(e) => handleMonthChange(e.target.value)}
                className="bg-transparent text-sm font-bold text-emerald-400 focus:outline-none cursor-pointer"
              >
                {MONTHS.map((m) => (
                  <option key={m} value={m} className="bg-slate-900 text-white">
                    {m}
                  </option>
                ))}
              </select>
            </div>

            {isAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => setUploadOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-blue-500 transition shadow-xs"
                >
                  <Upload className="w-4 h-4" />
                  Upload Work Order
                </button>
                <button
                  type="button"
                  onClick={() => setWoDrawerOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-xs sm:text-sm font-medium text-slate-200 hover:bg-slate-700 transition"
                >
                  <FileSpreadsheet className="w-4 h-4 text-amber-400" />
                  Work Orders ({workOrders.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingTyre(null);
                    setTyreModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-xs sm:text-sm font-medium text-slate-200 hover:bg-slate-700 transition"
                >
                  <PlusCircle className="w-4 h-4 text-emerald-400" />
                  Add Master Tyre
                </button>
              </>
            )}

            <button
              type="button"
              onClick={loadData}
              title="Refresh data"
              className="rounded-lg bg-slate-800 border border-slate-700 p-2 text-slate-300 hover:bg-slate-700 hover:text-white"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>

            {isAdmin ? (
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-xs sm:text-sm font-medium text-red-300 hover:bg-slate-700 transition"
              >
                <LogOut className="w-4 h-4" />
                Logout
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setLoginOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs sm:text-sm font-bold text-slate-950 hover:bg-amber-400 transition"
              >
                <LogIn className="w-4 h-4" />
                Admin Login
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1700px] w-full mx-auto px-4 sm:px-6 py-5">
        {error && (
          <div className="mb-4 rounded-2xl bg-red-50 border border-red-200 px-4 py-3.5 text-sm text-red-800 shadow-xs flex items-start gap-2.5">
            <span className="inline-block h-2 w-2 rounded-full bg-red-500 mt-1.5 shrink-0" />
            <div>
              <div className="font-semibold">Connection Error</div>
              <div className="text-xs text-red-700 mt-0.5">{error}</div>
            </div>
          </div>
        )}

        {loading && tyres.length === 0 ? (
          <div className="rounded-2xl bg-white border border-slate-200 p-12 text-center text-slate-500">
            Loading Master Tyre Catalogue &amp; Order Balance...
          </div>
        ) : (
          <OrderBalanceTable
            tyres={tyres}
            workOrders={workOrders}
            activeMonth={activeMonth}
            isAdmin={isAdmin}
            onEditTyre={(t) => {
              setEditingTyre(t);
              setTyreModalOpen(true);
            }}
          />
        )}
      </main>

      {/* Modals */}
      <LoginModal open={loginOpen} onClose={() => setLoginOpen(false)} onSuccess={setUser} />

      <UploadWorkOrderModal
        open={uploadOpen}
        tyres={tyres}
        existingWorkOrders={workOrders}
        defaultMonth={activeMonth}
        months={MONTHS}
        onClose={() => setUploadOpen(false)}
        onSaved={loadData}
        onTyreCreated={(newT) => setTyres((prev) => [...prev, newT])}
      />

      <WorkOrdersDrawer
        open={woDrawerOpen}
        workOrders={workOrders}
        months={MONTHS}
        onClose={() => setWoDrawerOpen(false)}
        onUpdated={loadData}
      />

      <MasterTyresModal
        open={tyreModalOpen}
        initialTyre={editingTyre}
        onClose={() => {
          setTyreModalOpen(false);
          setEditingTyre(null);
        }}
        onSaved={handleTyreSaved}
      />
    </div>
  );
}

export default App;
