export const PRIORITY_META = {
  critical: {
    label: 'CRITICAL',
    classes: 'bg-pink-pulse/15 text-pink-pulse border-pink-pulse/35'
  },
  high: {
    label: 'HIGH',
    classes: 'bg-purple-electric/20 text-purple-glow border-purple-electric/40'
  },
  medium: {
    label: 'MEDIUM',
    classes: 'bg-blue-cyber/15 text-blue-cyber border-blue-cyber/35'
  },
  low: {
    label: 'LOW',
    classes: 'bg-white/5 text-slate-400 border-white/15'
  }
};

export function PriorityBadge({ priority = 'medium' }) {
  const meta = PRIORITY_META[priority] || PRIORITY_META.medium;
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wider ${meta.classes}`}
    >
      {meta.label}
    </span>
  );
}

export function formatDeadline(dueAt) {
  if (!dueAt) return 'No deadline';
  const date = new Date(dueAt);
  if (Number.isNaN(date.getTime())) return dueAt;
  const diffMs = date.getTime() - Date.now();
  const diffHrs = Math.round(diffMs / 3600000);
  if (diffHrs < 0) return `Overdue (${Math.abs(diffHrs)}h)`;
  if (diffHrs < 24) return `Due in ${Math.max(1, diffHrs)}h`;
  const diffDays = Math.round(diffHrs / 24);
  if (diffDays === 1) return 'Due tomorrow';
  return `Due in ${diffDays}d`;
}
