import {
  Activity,
  Bot,
  CheckSquare,
  Home,
  LogOut,
  Settings,
  Timer,
  User
} from 'lucide-react';

export const NAV_ITEMS = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'agent', label: 'AI Agent', icon: Bot },
  { id: 'tasks', label: 'My Tasks', icon: CheckSquare },
  { id: 'focus', label: 'Focus', icon: Timer },
  { id: 'activity', label: 'Activity', icon: Activity },
  { id: 'settings', label: 'Settings', icon: Settings }
];

export function Navigation({
  activeTab,
  onSelectTab,
  pendingCount = 0,
  user = null,
  onLogout
}) {
  return (
    <>
      {/* Desktop Left Rail */}
      <aside className="hidden lg:flex lg:w-60 lg:flex-col lg:fixed lg:inset-y-0 border-r border-[#F5EFE6]/10 bg-[#13110F] z-30">
        <div className="px-5 py-5 border-b border-[#F5EFE6]/10">
          <div className="font-sans text-xl tracking-tight">
            <span className="text-[#C8BEB2] font-normal">Procrasti</span>
            <span className="font-bold tracking-wide text-[#F5EFE6]">NATION</span>
          </div>
          <p className="mt-1 text-[11px] text-[#877D71]">
            Stop scrolling. Start doing.
          </p>
        </div>

        <nav aria-label="Workspace navigation" className="flex-1 px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-sm text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D9822B] ${
                  active
                    ? 'bg-[#231F1B] text-[#F5EFE6] border-l-2 border-[#D9822B]'
                    : 'text-[#B6ACA0] hover:text-[#F5EFE6] hover:bg-[#1A1714]'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon
                    className={`h-4 w-4 ${
                      active ? 'text-[#D9822B]' : 'text-[#877D71]'
                    }`}
                  />
                  <span>{item.label}</span>
                </span>
                {item.id === 'tasks' && pendingCount > 0 && (
                  <span className="rounded-sm bg-[#1A1714] border border-[#F5EFE6]/15 px-1.5 py-0.5 font-mono text-[10px] text-[#DFD7CA]">
                    {pendingCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#F5EFE6]/10 space-y-3">
          {user && (
            <div className="flex items-center justify-between rounded-sm bg-[#1A1714] px-3 py-2 border border-[#F5EFE6]/10">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm bg-[#231F1B] text-[#D9822B]">
                  <User className="h-3.5 w-3.5" />
                </div>
                <div className="truncate">
                  <p className="truncate text-xs font-medium text-[#F5EFE6]">
                    {user.display_name || user.username}
                  </p>
                  <p className="truncate text-[10px] text-[#877D71]">
                    @{user.username}
                  </p>
                </div>
              </div>
              {onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  title="Sign out"
                  aria-label="Sign out"
                  className="p-1.5 rounded-sm text-[#877D71] hover:text-[#E8846B] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D9822B]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
          <p className="text-[11px] text-[#877D71] px-1">
            Powered by Sarvam AI
          </p>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between px-4 py-3 bg-[#13110F]/95 border-b border-[#F5EFE6]/10">
        <div className="font-sans text-base tracking-tight">
          <span className="text-[#C8BEB2] font-normal">Procrasti</span>
          <span className="font-bold tracking-wide text-[#F5EFE6]">NATION</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-[#877D71]">Powered by Sarvam AI</span>
          {user && onLogout && (
            <button
              type="button"
              onClick={onLogout}
              title="Sign out"
              aria-label="Sign out"
              className="p-1.5 rounded-sm bg-[#1A1714] border border-[#F5EFE6]/15 text-[#B6ACA0]"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </header>

      {/* Mobile Bottom Dock */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[#13110F] border-t border-[#F5EFE6]/12 px-1.5 py-1.5"
      >
        <div className="grid grid-cols-6 gap-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative flex flex-col items-center justify-center py-1.5 rounded-sm text-[10px] font-medium transition ${
                  active
                    ? 'text-[#D9822B] bg-[#1A1714]'
                    : 'text-[#B6ACA0]'
                }`}
              >
                <Icon className="h-4 w-4 mb-0.5" />
                <span className="truncate max-w-full px-0.5">{item.label}</span>
                {item.id === 'tasks' && pendingCount > 0 && (
                  <span className="absolute top-1 right-2 h-1.5 w-1.5 rounded-full bg-[#D9822B]" />
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
