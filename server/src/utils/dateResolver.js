const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000; // Asia/Kolkata UTC+05:30 (no DST)

const WEEKDAYS = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday'
];

const WEEKDAY_LABELS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday'
];

const MONTHS = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12
};

export function getIstParts(date) {
  const shifted = new Date(date.getTime() + IST_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    weekday: shifted.getUTCDay()
  };
}

export function makeIstDate(year, month, day, hour = 23, minute = 59) {
  const utcMs = Date.UTC(year, month - 1, day, hour, minute, 0) - IST_OFFSET_MS;
  const d = new Date(utcMs);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function addIstDays(year, month, day, deltaDays) {
  const d = new Date(Date.UTC(year, month - 1, day + deltaDays, 0, 0, 0));
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    weekday: d.getUTCDay()
  };
}

export function formatIstDisplay(date) {
  if (!date || Number.isNaN(date.getTime())) return 'Not found';
  const parts = getIstParts(date);
  const weekday = WEEKDAY_LABELS[parts.weekday];
  const monthNames = [
    '', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
  ];
  const hr12 = parts.hour % 12 === 0 ? 12 : parts.hour % 12;
  const ampm = parts.hour >= 12 ? 'PM' : 'AM';
  const minStr = String(parts.minute).padStart(2, '0');
  return `${weekday}, ${parts.day} ${monthNames[parts.month]} ${parts.year}, ${hr12}:${minStr} ${ampm} IST`;
}

function parseTimeFromPhrase(phrase, defaultHour = 23, defaultMinute = 59) {
  const lower = phrase.toLowerCase();
  if (/\bmidnight\b/.test(lower)) return { hour: 23, minute: 59, hasExplicitTime: true };
  if (/\bnoon\b/.test(lower)) return { hour: 12, minute: 0, hasExplicitTime: true };

  // 11:59 PM, 5:30pm, 5 pm
  const ampmMatch = lower.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/);
  if (ampmMatch) {
    let hour = Number(ampmMatch[1]);
    const minute = ampmMatch[2] ? Number(ampmMatch[2]) : 0;
    const period = ampmMatch[3];
    if (hour >= 1 && hour <= 12 && minute >= 0 && minute <= 59) {
      if (period === 'pm' && hour !== 12) hour += 12;
      if (period === 'am' && hour === 12) hour = 0;
      return { hour, minute, hasExplicitTime: true };
    }
  }

  // 24-hour HH:MM (e.g. 23:59, 14:30)
  const h24Match = lower.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (h24Match) {
    return {
      hour: Number(h24Match[1]),
      minute: Number(h24Match[2]),
      hasExplicitTime: true
    };
  }

  return { hour: defaultHour, minute: defaultMinute, hasExplicitTime: false };
}

function parseExplicitCalendarDate(phrase, refParts) {
  const trimmed = phrase.trim();

  // 1. ISO date/datetime: 2026-12-31 or 2026-12-31T23:59:00+05:30
  const isoFull = trimmed.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::\d{2})?(Z|[+-]\d{2}:\d{2})?)?$/i
  );
  if (isoFull) {
    const [, y, m, d, hh, mm, tz] = isoFull;
    if (tz) {
      const parsed = new Date(trimmed);
      if (!Number.isNaN(parsed.getTime())) {
        return { date: parsed, yearInferred: false };
      }
    }
    const time = hh !== undefined
      ? { hour: Number(hh), minute: Number(mm) }
      : parseTimeFromPhrase(trimmed);
    return {
      date: makeIstDate(Number(y), Number(m), Number(d), time.hour, time.minute),
      yearInferred: false
    };
  }

  // 2. YYYY-MM-DD anywhere in phrase
  const ymd = trimmed.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
  if (ymd) {
    const time = parseTimeFromPhrase(trimmed);
    return {
      date: makeIstDate(Number(ymd[1]), Number(ymd[2]), Number(ymd[3]), time.hour, time.minute),
      yearInferred: false
    };
  }

  // 3. DD/MM/YYYY or DD-MM-YYYY (Indian convention DD/MM/YYYY)
  const dmy = trimmed.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})\b/);
  if (dmy) {
    let year = Number(dmy[3]);
    if (year < 100) year += 2000;
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const time = parseTimeFromPhrase(trimmed);
      return {
        date: makeIstDate(year, month, day, time.hour, time.minute),
        yearInferred: false
      };
    }
  }

  // 4. "26 December 2026", "26 Dec", "December 26, 2026", "Jan 5"
  const lower = trimmed.toLowerCase();
  const dMonY = lower.match(
    /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:[,\s]+(\d{4}))?\b/
  );
  const monDY = lower.match(
    /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?(?:[,\s]+(\d{4}))?\b/
  );

  const match = dMonY || monDY;
  if (match) {
    const day = Number(dMonY ? match[1] : match[2]);
    const monStr = dMonY ? match[2] : match[1];
    const month = MONTHS[monStr];
    let year = match[3] ? Number(match[3]) : refParts.year;
    const yearInferred = !match[3];

    if (yearInferred) {
      // Roll forward to next year if month/day already passed relative to reference date
      if (month < refParts.month || (month === refParts.month && day < refParts.day)) {
        year += 1;
      }
    }

    const time = parseTimeFromPhrase(trimmed);
    return {
      date: makeIstDate(year, month, day, time.hour, time.minute),
      yearInferred
    };
  }

  return null;
}

export function resolveReferenceDate(issueDateRaw, now = new Date()) {
  if (typeof issueDateRaw === 'string') {
    const trimmed = issueDateRaw.trim();
    if (
      trimmed &&
      !['not found', 'none', 'n/a'].includes(trimmed.toLowerCase())
    ) {
      const refParts = getIstParts(now);
      const parsed = parseExplicitCalendarDate(trimmed, refParts);
      if (parsed?.date) {
        return {
          referenceDate: parsed.date,
          referenceSource: 'document_issue_date',
          referenceRaw: trimmed
        };
      }
    }
  }
  return {
    referenceDate: now,
    referenceSource: 'today',
    referenceRaw: null
  };
}

export function resolveDeadlinePhrase(rawPhrase, { referenceDate = new Date() } = {}) {
  const raw = typeof rawPhrase === 'string' ? rawPhrase.trim() : '';
  const lower = raw.toLowerCase();

  if (
    !raw ||
    ['not found', 'none', 'n/a', 'no deadline', 'no deadline specified', 'unspecified', 'tbd'].includes(
      lower
    )
  ) {
    return {
      deadline_raw: raw || 'not found',
      deadline: 'not found',
      due_at: null,
      deadline_weekday: null,
      deadline_display: 'Not found',
      deadline_type: 'not_found',
      deadline_needs_review: false,
      deadline_ambiguous: false
    };
  }

  const refParts = getIstParts(referenceDate);

  // 1. Check explicit calendar dates first
  const explicit = parseExplicitCalendarDate(raw, refParts);
  if (explicit?.date) {
    const targetParts = getIstParts(explicit.date);
    const weekday = WEEKDAY_LABELS[targetParts.weekday];
    return {
      deadline_raw: raw,
      deadline: explicit.date.toISOString(),
      due_at: explicit.date.toISOString(),
      deadline_weekday: weekday,
      deadline_display: formatIstDisplay(explicit.date),
      deadline_type: explicit.yearInferred ? 'relative' : 'exact',
      deadline_needs_review: explicit.yearInferred,
      deadline_ambiguous: explicit.yearInferred
    };
  }

  // 2. Relative: "today" / "tonight"
  if (/\b(today|tonight)\b/.test(lower)) {
    const time = parseTimeFromPhrase(raw, 23, 59);
    const resolved = makeIstDate(refParts.year, refParts.month, refParts.day, time.hour, time.minute);
    const weekday = WEEKDAY_LABELS[refParts.weekday];
    return {
      deadline_raw: raw,
      deadline: resolved.toISOString(),
      due_at: resolved.toISOString(),
      deadline_weekday: weekday,
      deadline_display: formatIstDisplay(resolved),
      deadline_type: 'relative',
      deadline_needs_review: !time.hasExplicitTime,
      deadline_ambiguous: false
    };
  }

  // 3. Relative: "day after tomorrow"
  if (/\bday after tomorrow\b/.test(lower)) {
    const next = addIstDays(refParts.year, refParts.month, refParts.day, 2);
    const time = parseTimeFromPhrase(raw);
    const resolved = makeIstDate(next.year, next.month, next.day, time.hour, time.minute);
    return {
      deadline_raw: raw,
      deadline: resolved.toISOString(),
      due_at: resolved.toISOString(),
      deadline_weekday: WEEKDAY_LABELS[next.weekday],
      deadline_display: formatIstDisplay(resolved),
      deadline_type: 'relative',
      deadline_needs_review: true,
      deadline_ambiguous: false
    };
  }

  // 4. Relative: "tomorrow"
  if (/\btomorrow\b/.test(lower)) {
    const next = addIstDays(refParts.year, refParts.month, refParts.day, 1);
    const time = parseTimeFromPhrase(raw);
    const resolved = makeIstDate(next.year, next.month, next.day, time.hour, time.minute);
    return {
      deadline_raw: raw,
      deadline: resolved.toISOString(),
      due_at: resolved.toISOString(),
      deadline_weekday: WEEKDAY_LABELS[next.weekday],
      deadline_display: formatIstDisplay(resolved),
      deadline_type: 'relative',
      deadline_needs_review: true,
      deadline_ambiguous: false
    };
  }

  // 5. Relative: "in N days" / "after N days" / "in N weeks" / "in N hours"
  const inHours = lower.match(/\b(?:in|within)\s+(\d+)\s+hours?\b/);
  if (inHours) {
    const hrs = Number(inHours[1]);
    const resolved = new Date(referenceDate.getTime() + hrs * 3600000);
    const p = getIstParts(resolved);
    return {
      deadline_raw: raw,
      deadline: resolved.toISOString(),
      due_at: resolved.toISOString(),
      deadline_weekday: WEEKDAY_LABELS[p.weekday],
      deadline_display: formatIstDisplay(resolved),
      deadline_type: 'relative',
      deadline_needs_review: true,
      deadline_ambiguous: false
    };
  }

  const inDays = lower.match(/\b(?:in|within|after)\s+(\d+)\s+days?\b/);
  if (inDays) {
    const days = Number(inDays[1]);
    const next = addIstDays(refParts.year, refParts.month, refParts.day, days);
    const time = parseTimeFromPhrase(raw);
    const resolved = makeIstDate(next.year, next.month, next.day, time.hour, time.minute);
    return {
      deadline_raw: raw,
      deadline: resolved.toISOString(),
      due_at: resolved.toISOString(),
      deadline_weekday: WEEKDAY_LABELS[next.weekday],
      deadline_display: formatIstDisplay(resolved),
      deadline_type: 'relative',
      deadline_needs_review: true,
      deadline_ambiguous: false
    };
  }

  // 6. Relative weekday: "next Friday", "this Friday", "on Friday", "Friday"
  const weekdayMatch = lower.match(
    /\b(?:(next|this|coming|upcoming)\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/
  );
  if (weekdayMatch) {
    const modifier = weekdayMatch[1] || '';
    const targetIdx = WEEKDAYS.indexOf(weekdayMatch[2]);
    let delta = (targetIdx - refParts.weekday + 7) % 7;
    if (delta === 0) {
      // Same weekday: "next Friday" on a Friday = +7 days; "this Friday" on a Friday = today
      delta = modifier === 'this' ? 0 : 7;
    }
    const next = addIstDays(refParts.year, refParts.month, refParts.day, delta);
    const time = parseTimeFromPhrase(raw);
    const resolved = makeIstDate(next.year, next.month, next.day, time.hour, time.minute);
    // "next <weekday>" or bare weekday can be interpreted differently depending on week boundary
    const isAmbiguous = modifier === 'next' || modifier === '' || modifier === 'coming';
    return {
      deadline_raw: raw,
      deadline: resolved.toISOString(),
      due_at: resolved.toISOString(),
      deadline_weekday: WEEKDAY_LABELS[next.weekday],
      deadline_display: formatIstDisplay(resolved),
      deadline_type: 'relative',
      deadline_needs_review: true,
      deadline_ambiguous: isAmbiguous
    };
  }

  // 7. Vague/ambiguous relative expressions: "next week", "end of week", "this weekend", "ASAP"
  if (/\b(end of (?:the )?week|this weekend)\b/.test(lower)) {
    const delta = (0 - refParts.weekday + 7) % 7 || 7; // Sunday of current week
    const next = addIstDays(refParts.year, refParts.month, refParts.day, delta);
    const resolved = makeIstDate(next.year, next.month, next.day, 23, 59);
    return {
      deadline_raw: raw,
      deadline: resolved.toISOString(),
      due_at: resolved.toISOString(),
      deadline_weekday: WEEKDAY_LABELS[next.weekday],
      deadline_display: formatIstDisplay(resolved),
      deadline_type: 'relative',
      deadline_needs_review: true,
      deadline_ambiguous: true
    };
  }

  if (/\bnext week\b/.test(lower)) {
    const next = addIstDays(refParts.year, refParts.month, refParts.day, 7);
    const resolved = makeIstDate(next.year, next.month, next.day, 23, 59);
    return {
      deadline_raw: raw,
      deadline: resolved.toISOString(),
      due_at: resolved.toISOString(),
      deadline_weekday: WEEKDAY_LABELS[next.weekday],
      deadline_display: formatIstDisplay(resolved),
      deadline_type: 'relative',
      deadline_needs_review: true,
      deadline_ambiguous: true
    };
  }

  // Fallback for unrecognized or ambiguous deadline strings (never invent a date)
  return {
    deadline_raw: raw,
    deadline: raw,
    due_at: null,
    deadline_weekday: null,
    deadline_display: `Unresolved phrase ("${raw}")`,
    deadline_type: 'relative',
    deadline_needs_review: true,
    deadline_ambiguous: true
  };
}
