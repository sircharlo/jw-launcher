// Weekly schedule logic, kept free of DOM access so it can be unit tested.
// A schedule is { triggerDay: "0".."6" (Sunday = 0), triggerTime: "HH:MM",
// targetAction: link id }.

// A scheduled launch fires from 30 minutes before its start time until
// 1h45 after it (e.g. when the computer is switched on late).
const SCHEDULE_MINUTES_BEFORE = 30;
const SCHEDULE_MINUTES_AFTER = 105;
// Once run or cancelled, the same schedule won't fire again for 12 hours
const SCHEDULE_COOLDOWN_HOURS = 12;
// A countdown that never completed (e.g. interrupted) stops blocking after this
const SCHEDULE_PENDING_TIMEOUT_MS = 60 * 1000;

function isValidTime(value) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value ?? ""));
}

function isValidDay(value) {
  return /^[0-6]$/.test(String(value ?? ""));
}

function scheduleKey(schedule) {
  return [schedule.triggerDay, schedule.triggerTime, schedule.targetAction].join(
    "|",
  );
}

// Minutes from `now` to this schedule's occurrence nearest to `now` (negative
// once it has started). Yesterday's and tomorrow's dates are considered too,
// so windows that cross midnight work. Returns null for an invalid schedule.
function minutesToOccurrence(schedule, now) {
  if (!isValidDay(schedule.triggerDay) || !isValidTime(schedule.triggerTime)) {
    return null;
  }
  const day = Number(schedule.triggerDay);
  const [hours, minutes] = schedule.triggerTime.split(":").map(Number);
  let nearest = null;
  for (const offset of [-1, 0, 1]) {
    const occurrence = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + offset,
      hours,
      minutes,
    );
    if (occurrence.getDay() !== day) continue;
    const diff = (occurrence - now) / 60000;
    if (nearest === null || Math.abs(diff) < Math.abs(nearest)) nearest = diff;
  }
  return nearest;
}

function isPending(state, now) {
  return (
    !!state &&
    state.pending === true &&
    now - state.since < SCHEDULE_PENDING_TIMEOUT_MS
  );
}

// Picks at most one schedule to launch at `now`.
// `handled` maps scheduleKey() to the Date it last ran or was cancelled, or to
// { pending: true, since: Date } while its countdown is showing.
// Returns { due, superseded }: `due` is { schedule, key, minutes } or null;
// `superseded` lists the keys of other schedules inside their window, which
// the caller should mark as handled so they don't launch right afterwards.
function pickDueSchedule(schedules, now, handled = {}) {
  const none = { due: null, superseded: [] };
  // Only one countdown at a time
  if (Object.values(handled).some((state) => isPending(state, now))) return none;
  const candidates = [];
  for (const schedule of schedules) {
    const key = scheduleKey(schedule);
    const state = handled[key];
    if (
      state instanceof Date &&
      (now - state) / 3600000 < SCHEDULE_COOLDOWN_HOURS
    ) {
      continue;
    }
    const minutes = minutesToOccurrence(schedule, now);
    if (
      minutes === null ||
      minutes < -SCHEDULE_MINUTES_AFTER ||
      minutes > SCHEDULE_MINUTES_BEFORE
    ) {
      continue;
    }
    candidates.push({ schedule, key, minutes });
  }
  if (candidates.length === 0) return none;
  // The occurrence nearest to its start time wins; on a tie, the one that has
  // already started
  candidates.sort(
    (a, b) => Math.abs(a.minutes) - Math.abs(b.minutes) || a.minutes - b.minutes,
  );
  const [due, ...rest] = candidates;
  return { due, superseded: rest.map((candidate) => candidate.key) };
}

// Sort order of schedules in Settings: by day of the week from Monday
// (triggerDay "1") to Sunday ("0"), then by time; rows without a day last
function compareSchedules(a, b) {
  const dayOrder = (day) => {
    if (!isValidDay(day)) return 8;
    return day === "0" ? 7 : Number(day);
  };
  return (
    dayOrder(a.triggerDay) - dayOrder(b.triggerDay) ||
    String(a.triggerTime ?? "").localeCompare(String(b.triggerTime ?? ""))
  );
}

// Loaded as a plain <script> in the renderer, and via require() in tests
if (typeof module === "object") {
  module.exports = {
    SCHEDULE_MINUTES_BEFORE,
    SCHEDULE_MINUTES_AFTER,
    SCHEDULE_COOLDOWN_HOURS,
    SCHEDULE_PENDING_TIMEOUT_MS,
    isValidTime,
    isValidDay,
    scheduleKey,
    minutesToOccurrence,
    pickDueSchedule,
    compareSchedules,
  };
}
