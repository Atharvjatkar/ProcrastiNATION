import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveDeadlinePhrase,
  resolveReferenceDate
} from '../src/utils/dateResolver.js';

test('Deterministic date resolver: "next Friday 11:59 PM" from Saturday Dec 26, 2026 (Asia/Kolkata) resolves to Friday, 1 Jan 2027', () => {
  // Saturday, 26 Dec 2026, 00:30 AM IST
  const satDec26Ist = new Date('2026-12-26T00:30:00+05:30');
  const res = resolveDeadlinePhrase('next Friday 11:59 PM', {
    referenceDate: satDec26Ist
  });

  assert.equal(res.deadline_raw, 'next Friday 11:59 PM');
  assert.equal(res.deadline_weekday, 'Friday');
  assert.equal(res.due_at, new Date('2027-01-01T23:59:00+05:30').toISOString());
  assert.match(res.deadline_display, /^Friday, 1 Jan 2027, 11:59 PM IST$/);
  assert.equal(res.deadline_type, 'relative');
  assert.equal(res.deadline_needs_review, true);
  assert.equal(res.deadline_ambiguous, true);

  // Calling again with identical inputs produces identical output
  const res2 = resolveDeadlinePhrase('next Friday 11:59 PM', {
    referenceDate: satDec26Ist
  });
  assert.deepEqual(res2, res);
});

test('Deterministic date resolver: "tomorrow 5pm" from Dec 26, 2026 resolves to Sunday Dec 27, 2026 5:00 PM IST', () => {
  const satDec26Ist = new Date('2026-12-26T10:00:00+05:30');
  const res = resolveDeadlinePhrase('tomorrow 5pm', {
    referenceDate: satDec26Ist
  });

  assert.equal(res.deadline_weekday, 'Sunday');
  assert.equal(res.due_at, new Date('2026-12-27T17:00:00+05:30').toISOString());
  assert.match(res.deadline_display, /^Sunday, 27 Dec 2026, 5:00 PM IST$/);
  assert.equal(res.deadline_needs_review, true);
});

test('Deterministic date resolver: handles year rollover cleanly ("tomorrow" on Dec 31 and "Jan 5" in Dec)', () => {
  const dec31 = new Date('2026-12-31T21:00:00+05:30');
  const tmr = resolveDeadlinePhrase('tomorrow', { referenceDate: dec31 });
  assert.equal(tmr.deadline_weekday, 'Friday');
  assert.equal(tmr.due_at, new Date('2027-01-01T23:59:00+05:30').toISOString());

  const dec26 = new Date('2026-12-26T12:00:00+05:30');
  const jan5 = resolveDeadlinePhrase('Jan 5 6:00 PM', { referenceDate: dec26 });
  assert.equal(jan5.deadline_weekday, 'Tuesday');
  assert.equal(jan5.due_at, new Date('2027-01-05T18:00:00+05:30').toISOString());
  assert.equal(jan5.deadline_needs_review, true);
});

test('Deterministic date resolver: uses document issue date as reference when provided', () => {
  const today = new Date('2026-12-26T10:00:00+05:30');
  const ref = resolveReferenceDate('December 15, 2026', today);
  assert.equal(ref.referenceSource, 'document_issue_date');

  const res = resolveDeadlinePhrase('next Friday', {
    referenceDate: ref.referenceDate
  });
  assert.equal(res.deadline_weekday, 'Friday');
  assert.equal(res.due_at, new Date('2026-12-18T23:59:00+05:30').toISOString());
});

test('Deterministic date resolver: handles missing ("not found") and ambiguous phrases', () => {
  const today = new Date('2026-12-26T10:00:00+05:30');
  const none = resolveDeadlinePhrase('not found', { referenceDate: today });
  assert.equal(none.deadline, 'not found');
  assert.equal(none.due_at, null);
  assert.equal(none.deadline_type, 'not_found');
  assert.equal(none.deadline_needs_review, false);

  const empty = resolveDeadlinePhrase('', { referenceDate: today });
  assert.equal(empty.deadline, 'not found');
  assert.equal(empty.due_at, null);

  const asap = resolveDeadlinePhrase('ASAP before finals', { referenceDate: today });
  assert.equal(asap.due_at, null);
  assert.equal(asap.deadline_needs_review, true);
  assert.equal(asap.deadline_ambiguous, true);
});
