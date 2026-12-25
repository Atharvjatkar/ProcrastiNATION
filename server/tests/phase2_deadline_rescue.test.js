import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildIstScheduleFromSteps,
  computeRescueBudget
} from '../src/services/deadlineRescue.js';
import { createApp } from '../src/app.js';

test('Phase 2 Budget Math: passed deadline flags unrealistic and switches to damage-control budget', () => {
  const now = new Date('2026-12-26T18:00:00+05:30');
  const duePast = new Date('2026-12-26T16:30:00+05:30').toISOString(); // 90m ago
  const budget = computeRescueBudget({
    targetTasks: [{ id: 't1', title: 'Lab', due_at: duePast, estimated_minutes: 60, actual_minutes: 0, subtasks: [] }],
    now
  });

  assert.equal(budget.deadline_status, 'passed');
  assert.equal(budget.is_realistic, false);
  assert.match(budget.unrealistic_reason, /already passed/i);
  assert.equal(budget.budget_minutes, 30);
});

test('Phase 2 Budget Math: under 30 minutes left enforces strict <= remaining budget and flags unrealistic when work exceeds it', () => {
  const now = new Date('2026-12-26T18:00:00+05:30');
  const dueIn20m = new Date('2026-12-26T18:20:00+05:30').toISOString();
  const budget = computeRescueBudget({
    targetTasks: [
      {
        id: 't2',
        title: 'Assignment',
        due_at: dueIn20m,
        estimated_minutes: 90,
        subtasks: [
          { title: 'Already done setup', is_done: 1, estimated_minutes: 20 },
          { title: 'Core implementation', is_done: 0, estimated_minutes: 50 },
          { title: 'Bonus charts', is_done: 0, estimated_minutes: 40 }
        ]
      }
    ],
    now
  });

  assert.equal(budget.deadline_status, 'critical_under_30m');
  assert.equal(budget.minutes_until_deadline, 20);
  assert.equal(budget.budget_minutes, 20);
  assert.equal(budget.remaining_estimated_minutes, 90);
  assert.equal(budget.is_realistic, false);
  assert.match(budget.unrealistic_reason, /cannot fit/i);

  // Backend schedule strictly caps total minutes <= 20m and formats IST timestamps
  const sched = buildIstScheduleFromSteps({
    steps: [
      { title: 'Ship core endpoint', estimated_minutes: 15 },
      { title: 'Quick smoke test', estimated_minutes: 10 },
      { title: 'Extra styling', estimated_minutes: 15 }
    ],
    budgetMinutes: budget.budget_minutes,
    now
  });
  assert.equal(sched.scheduled_minutes, 20);
  assert.equal(sched.kept.length, 2);
  assert.equal(sched.kept[1].estimated_minutes, 5); // trimmed to fit 20m cap!
  assert.equal(sched.overflowCuts.length, 1);
  assert.match(sched.schedule[0].time_block, /6:00 PM - 6:15 PM IST/);
});

test('Phase 2 Budget Math: no deadline falls back cleanly to sprint budget and detects fit vs overflow', () => {
  const now = new Date('2026-12-26T18:00:00+05:30');
  const fits = computeRescueBudget({
    targetTasks: [{ id: 't3', title: 'Read Paper', due_at: null, estimated_minutes: 30, actual_minutes: 0, subtasks: [] }],
    availableMinutesInput: 40,
    now
  });
  assert.equal(fits.deadline_status, 'no_deadline');
  assert.equal(fits.minutes_until_deadline, null);
  assert.equal(fits.budget_minutes, 40);
  assert.equal(fits.is_realistic, true);

  const overflows = computeRescueBudget({
    targetTasks: [{ id: 't4', title: 'Big Essay', due_at: null, estimated_minutes: 90, actual_minutes: 0, subtasks: [] }],
    availableMinutesInput: 40,
    now
  });
  assert.equal(overflows.deadline_status, 'no_deadline');
  assert.equal(overflows.budget_minutes, 40);
  assert.equal(overflows.is_realistic, false);
  assert.match(overflows.unrealistic_reason, /cannot fit/i);
});

test('Phase 2 E2E: Replan preserves completed subtasks (is_done=1), saves starter outline, and launches focus', async () => {
  const mockSarvam = {
    async chatCompletions() {
      return {
        choices: [
          {
            message: {
              content: JSON.stringify({
                rescue_summary: 'Keep core API + README; cut extra styling.',
                keep_steps: [
                  { title: 'Wire auth check', estimated_minutes: 12 },
                  { title: 'Write 4-line README', estimated_minutes: 8 }
                ],
                cut_items: ['Custom SVG animations (deferred)'],
                two_minute_action: 'Open routes/auth.js and verify cookie check first.',
                starter_outline_title: 'MVP Starter Outline: Core Submission',
                starter_outline_markdown: '## MVP Checklist\n1. Auth check\n2. README'
              })
            }
          }
        ]
      };
    }
  };

  const { app, db } = createApp({ dbPath: ':memory:', sarvamClient: mockSarvam });
  const srv = await new Promise((r) => { const s = app.listen(0, () => r(s)); });

  try {
    const base = `http://127.0.0.1:${srv.address().port}`;
    const guest = await fetch(`${base}/api/auth/guest`, { method: 'POST' });
    const cookie = guest.headers.get('set-cookie').split(';')[0];
    const headers = { 'Content-Type': 'application/json', Cookie: cookie };

    const dueIn25m = new Date(Date.now() + 25 * 60000).toISOString();
    const { task } = await fetch(`${base}/api/tasks`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        title: 'Hackathon Submission',
        priority: 'high',
        due_at: dueIn25m,
        estimated_minutes: 90,
        subtasks: [
          { title: 'Completed Step: Setup DB', estimated_minutes: 20 },
          { title: 'Huge Incomplete Appendix', estimated_minutes: 70 }
        ]
      })
    }).then((r) => r.json());

    // Mark subtask 0 as completed
    await fetch(
      `${base}/api/tasks/${task.id}/subtasks/${task.subtasks[0].id}`,
      {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ is_done: true })
      }
    );

    // Run Deadline Rescue / Replan
    const rescueRes = await fetch(`${base}/api/agent/deadline-rescue`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        task_id: task.id,
        essential_deliverables: 'Working API + README',
        mode: 'replan'
      })
    }).then((r) => r.json());

    assert.equal(rescueRes.deadline_status, 'critical_under_30m');
    assert.equal(rescueRes.is_realistic, false);
    assert.equal(rescueRes.completed_steps_kept.length, 1);
    assert.equal(rescueRes.completed_steps_kept[0].title, 'Completed Step: Setup DB');
    assert.match(rescueRes.two_minute_action, /auth\.js/i);
    assert.ok(rescueRes.schedule[0].time_block.includes('IST'));

    // Approve rescue plan -> completed subtask MUST still be present and is_done=1!
    const execRes = await fetch(
      `${base}/api/agent/plans/${rescueRes.plan.id}/approve`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({})
      }
    ).then((r) => r.json());

    assert.equal(execRes.status, 'executed');
    const updatedTask = execRes.tasks.find((t) => t.id === task.id);
    const subs = updatedTask.subtasks;
    assert.equal(subs.length, 3); // 1 completed preserved + 2 MVP incomplete
    assert.equal(subs[0].title, 'Completed Step: Setup DB');
    assert.equal(subs[0].is_done, 1);
    assert.equal(subs[1].title, 'Wire auth check');
    assert.equal(subs[1].is_done, 0);
    assert.equal(execRes.artifacts.length, 1);
    assert.equal(execRes.artifacts[0].title, 'MVP Starter Outline: Core Submission');
    assert.ok(execRes.results.some((r) => r.tool === 'start_focus' && r.focusLaunch));
  } finally {
    await new Promise((r) => srv.close(r));
    db.close();
  }
});
