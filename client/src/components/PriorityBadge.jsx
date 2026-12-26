export const PRIORITY_META = {
  critical: {
    label: 'CRITICAL',
    classes: 'bg-[#3A1611] text-[#F5CFC6] border-[#E8846B]/50'
  },
  high: {
    label: 'HIGH',
    classes: 'bg-[#D9822B]/20 text-[#E5923C] border-[#D9822B]/45'
  },
  medium: {
    label: 'MEDIUM',
    classes: 'bg-[#F5EFE6]/10 text-[#DFD7CA] border-[#F5EFE6]/25'
  },
  low: {
    label: 'LOW',
    classes: 'bg-transparent text-[#877D71] border-[#F5EFE6]/15'
  }
};

export function PriorityBadge({ priority = 'medium' }) {
  const meta = PRIORITY_META[priority] || PRIORITY_META.medium;
  return (
    <span
      className={`inline-flex items-center rounded-sm border px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wider ${meta.classes}`}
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
