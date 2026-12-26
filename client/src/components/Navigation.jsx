import { useState } from 'react';
import {
  Home,
  Bot,
  CheckSquare,
  Timer,
  Activity,
  Sparkles,
  LogOut,
  RotateCcw,
  ShieldAlert,
  User
} from 'lucide-react';
import { BrandMark } from './BrandMark.jsx';

export const NAV_ITEMS = [
  { id: 'home', label: 'Home', icon: Home, badge: null },
  { id: 'agent', label: 'AI Agent', icon: Bot, badge: 'EXEC' },
  { id: 'tasks', label: 'My Tasks', icon: CheckSquare, badge: null },
  { id: 'focus', label: 'Focus Mode', icon: Timer, badge: null },
  { id: 'activity', label: 'Activity', icon: Activity, badge: null }
];

export function Navigation({
  activeTab,
  onSelectTab,
  pendingCount = 0,
  sarvamConfigured = false,
  user = null,
  onLogout,
  onResetDemoData
}) {
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);

  const handleConfirmReset = async () => {
    if (!onResetDemoData || resetting) return;
    setResetting(true);
    try {
      await onResetDemoData();
      setConfirmResetOpen(false);
    } finally {
      setResetting(false);
    }
  };
  return (
    <>
      {/* Desktop Left Rail */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-white/10 bg-surface/95 backdrop-blur-md z-30">
        <div className="p-5 border-b border-white/10">
          <BrandMark />
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onSelectTab(item.id)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 ${
                  active
                    ? 'bg-purple-electric/20 text-white border border-purple-electric/40 shadow-glow-purple'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-white/5 border border-transparent'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon
                    className={`h-4 w-4 ${
                      active ? 'text-lime-neon' : 'text-slate-400'
                    }`}
                  />
                  <span>{item.label}</span>
                </span>
                {item.id === 'tasks' && pendingCount > 0 && (
                  <span className="rounded-full bg-elevated px-2 py-0.5 font-mono text-[11px] text-lime-neon border border-lime-neon/25">
                    {pendingCount}
                  </span>
                )}
                {item.badge && (
                  <span className="rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold bg-blue-cyber/15 text-blue-cyber border border-blue-cyber/30">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-3">
          {/* Sarvam Status Pill */}
          <div className="rounded-xl bg-panel px-3 py-2.5 border border-white/10">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                <Sparkles className="h-3.5 w-3.5 text-blue-cyber" />
                Sarvam AI Core
              </span>
              <span
                className={`h-2 w-2 rounded-full ${
                  sarvamConfigured
                    ? 'bg-lime-neon shadow-glow-lime'
                    : 'bg-pink-pulse'
                }`}
              />
            </div>
            <p className="mt-1 text-[11px] text-slate-400">
              {sarvamConfigured
                ? '105B • Saaras v4 • Bulbul v3'
                : 'Add SARVAM_API_KEY in .env'}
            </p>
          </div>

          {user && (
            <div className="flex items-center justify-between rounded-xl bg-panel/70 px-3 py-2 border border-white/5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-purple-electric/25 text-purple-glow">
                  <User className="h-3.5 w-3.5" />
                </div>
                <div className="truncate">
                  <p className="truncate text-xs font-semibold text-slate-200">
                    {user.display_name || user.username}
                  </p>
                  <p className="truncate text-[10px] text-slate-500">
                    @{user.username}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                {onResetDemoData && (
                  <button
                    type="button"
                    onClick={() => setConfirmResetOpen(true)}
                    title="Reset my demo workspace"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-amber-300 hover:bg-white/5 transition"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                )}
                {onLogout && (
                  <button
                    type="button"
                    onClick={onLogout}
                    title="Sign out"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-pink-pulse hover:bg-white/5 transition"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between px-4 py-3 bg-surface/90 backdrop-blur-md border-b border-white/10">
        <BrandMark compact />
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-mono border ${
              sarvamConfigured
                ? 'bg-lime-neon/10 text-lime-neon border-lime-neon/30'
                : 'bg-pink-pulse/10 text-pink-pulse border-pink-pulse/30'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                sarvamConfigured ? 'bg-lime-neon' : 'bg-pink-pulse'
              }`}
            />
            {sarvamConfigured ? 'Sarvam Live' : 'API Key Needed'}
          </span>
          {user && onResetDemoData && (
            <button
              type="button"
              onClick={() => setConfirmResetOpen(true)}
              title="Reset my demo workspace"
              className="p-2 rounded-lg bg-panel border border-white/10 text-slate-300 hover:text-amber-300"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
          {user && onLogout && (
            <button
              type="button"
              onClick={onLogout}
              title="Sign out"
              className="p-2 rounded-lg bg-panel border border-white/10 text-slate-300"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </header>

      {/* Demo Reset Confirmation Modal */}
      {confirmResetOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-surface border border-pink-pulse/40 p-5 space-y-4 shadow-glow-purple">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-pink-pulse/15 text-pink-pulse border border-pink-pulse/30 shrink-0">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-display text-base font-bold text-white">
                  Reset Your Demo Data?
                </h3>
                <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                  This clears only your account&apos;s tasks, uploaded PDF imports,
                  pending plans, generated outputs, focus sessions, and AI memory.
                  Your sign-in session and other users are not affected.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={resetting}
                onClick={() => setConfirmResetOpen(false)}
                className="rounded-xl bg-panel hover:bg-white/10 border border-white/15 px-3.5 py-2 text-xs font-semibold text-slate-200 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={resetting}
                onClick={handleConfirmReset}
                className="rounded-xl bg-pink-pulse hover:brightness-110 text-white px-4 py-2 text-xs font-bold transition disabled:opacity-50"
              >
                {resetting ? 'Resetting...' : 'Yes, Reset My Demo'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Dock */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-surface/95 backdrop-blur-lg border-t border-white/10 px-2 py-1.5">
        <div className="grid grid-cols-5 gap-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onSelectTab(item.id)}
                className={`relative flex flex-col items-center justify-center py-1.5 rounded-xl text-[11px] font-medium transition ${
                  active ? 'text-lime-neon bg-purple-electric/15' : 'text-slate-400'
                }`}
              >
                <Icon className="h-4 w-4 mb-0.5" />
                <span className="truncate max-w-full">{item.label}</span>
                {item.id === 'tasks' && pendingCount > 0 && (
                  <span className="absolute top-1 right-2.5 h-2 w-2 rounded-full bg-lime-neon" />
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
