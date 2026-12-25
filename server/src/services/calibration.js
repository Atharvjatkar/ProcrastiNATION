export function computeCalibrationMetrics(db, userId) {
  const tasks = db
    .prepare(
      'SELECT id, title, category, estimated_minutes, actual_minutes, snooze_count, status FROM tasks WHERE user_id = ?'
    )
    .all(userId);

  const tracked = tasks.filter(
    (t) => (t.actual_minutes || 0) > 0 && (t.estimated_minutes || 0) > 0
  );
  const totalEstimatedMinutes = tracked.reduce(
    (acc, t) => acc + t.estimated_minutes,
    0
  );
  const totalActualMinutes = tracked.reduce((acc, t) => acc + t.actual_minutes, 0);

  const rawMultiplier =
    totalEstimatedMinutes > 0
      ? totalActualMinutes / totalEstimatedMinutes
      : 1.0;
  const timeMultiplier = Number(
    Math.min(2.5, Math.max(0.7, rawMultiplier)).toFixed(2)
  );

  const totalSnoozes = tasks.reduce((acc, t) => acc + (t.snooze_count || 0), 0);
  const snoozedByCategory = {};
  for (const t of tasks) {
    if ((t.snooze_count || 0) > 0) {
      snoozedByCategory[t.category] =
        (snoozedByCategory[t.category] || 0) + t.snooze_count;
    }
  }

  const highSnoozeCategories = Object.entries(snoozedByCategory)
    .filter(([, count]) => count >= 2)
    .map(([category]) => category);

  let guidanceText = 'No historical time tracking yet; using baseline estimates.';
  if (tracked.length > 0 || totalSnoozes > 0) {
    const ratioNote =
      tracked.length > 0
        ? `Actual time runs ${timeMultiplier}x estimated (${totalActualMinutes}m actual vs ${totalEstimatedMinutes}m estimated across ${tracked.length} tracked task(s)).`
        : 'No completed time-tracked tasks yet.';
    const snoozeNote =
      totalSnoozes > 0
        ? ` Logged ${totalSnoozes} snooze(s)${
            highSnoozeCategories.length > 0
              ? ` (friction in: ${highSnoozeCategories.join(', ')})`
              : ''
          } — break high-snooze tasks into smaller 10-15m starter steps.`
        : '';
    guidanceText = `${ratioNote}${snoozeNote}`;
  }

  return {
    sampleSize: tracked.length,
    totalEstimatedMinutes,
    totalActualMinutes,
    timeMultiplier,
    totalSnoozes,
    highSnoozeCategories,
    guidanceText
  };
}

export function applyCalibrationToPlan(plan, calibration) {
  if (!calibration || calibration.sampleSize === 0) {
    return { ...plan, calibration_note: null };
  }

  const mult = calibration.timeMultiplier || 1;
  const shouldScale = Math.abs(mult - 1) >= 0.1;

  const scaleMinutes = (m) => {
    const base = Number(m) || 30;
    if (!shouldScale) return base;
    return Math.min(600, Math.max(5, Math.round((base * mult) / 5) * 5));
  };

  const calibratedTasks = (plan.tasks || []).map((t) => ({
    ...t,
    estimated_minutes: scaleMinutes(t.estimated_minutes),
    subtasks: (t.subtasks || []).map((s) => ({
      ...s,
      estimated_minutes: scaleMinutes(s.estimated_minutes)
    }))
  }));

  const calibratedActions = (plan.proposed_actions || []).map((a) => {
    if (a.tool !== 'create_task') return a;
    return {
      ...a,
      params: {
        ...a.params,
        estimated_minutes: scaleMinutes(a.params?.estimated_minutes),
        subtasks: (a.params?.subtasks || []).map((s) =>
          typeof s === 'object'
            ? { ...s, estimated_minutes: scaleMinutes(s.estimated_minutes) }
            : s
        )
      }
    };
  });

  const noteParts = [];
  if (shouldScale) {
    noteParts.push(
      `Time estimates calibrated by ${mult}x from your ${calibration.sampleSize} tracked task(s)`
    );
  }
  if (calibration.totalSnoozes > 0) {
    noteParts.push(`${calibration.totalSnoozes} snooze(s) factored in`);
  }

  return {
    ...plan,
    tasks: calibratedTasks,
    proposed_actions: calibratedActions,
    calibration_note: noteParts.length > 0 ? noteParts.join(' • ') : null
  };
}
