const test = require("node:test");
const assert = require("node:assert/strict");

const {
  isValidTime,
  isValidDay,
  scheduleKey,
  minutesToOccurrence,
  pickDueSchedule,
  compareSchedules,
  SCHEDULE_PENDING_TIMEOUT_MS,
} = require("../utils/schedule");

// Local-time dates; 2026-12-06 is a Sunday
const at = (y, m, d, h, min) => new Date(y, m - 1, d, h, min, 0, 0);
const SUNDAY = "0";
const MONDAY = "1";
const SATURDAY = "6";
const schedule = (triggerDay, triggerTime, targetAction = "l1") => ({
  triggerDay,
  triggerTime,
  targetAction,
});

test("isValidTime accepts 00:00-23:59 only", () => {
  for (const ok of ["00:00", "09:30", "12:00", "19:05", "23:59"]) {
    assert.equal(isValidTime(ok), true, ok);
  }
  for (const bad of ["24:00", "25:00", "29:59", "9:30", "12:60", "", null, "12:00 "]) {
    assert.equal(isValidTime(bad), false, String(bad));
  }
});

test("isValidDay accepts 0-6 only", () => {
  assert.equal(isValidDay("0"), true);
  assert.equal(isValidDay(6), true);
  assert.equal(isValidDay("7"), false);
  assert.equal(isValidDay(""), false);
  assert.equal(isValidDay(undefined), false);
});

test("minutesToOccurrence measures to today's occurrence", () => {
  const now = at(2026, 12, 6, 9, 45); // Sunday 09:45
  assert.equal(minutesToOccurrence(schedule(SUNDAY, "10:00"), now), 15);
  assert.equal(minutesToOccurrence(schedule(SUNDAY, "09:00"), now), -45);
});

test("minutesToOccurrence handles windows that cross midnight", () => {
  // Monday 00:10, checked on Sunday 23:45: starts in 25 minutes
  assert.equal(
    minutesToOccurrence(schedule(MONDAY, "00:10"), at(2026, 12, 6, 23, 45)),
    25,
  );
  // Saturday 23:30, checked on Sunday 00:20: started 50 minutes ago
  assert.equal(
    minutesToOccurrence(schedule(SATURDAY, "23:30"), at(2026, 12, 6, 0, 20)),
    -50,
  );
});

test("minutesToOccurrence rejects invalid schedules", () => {
  const now = at(2026, 12, 6, 9, 0);
  assert.equal(minutesToOccurrence(schedule(SUNDAY, "25:00"), now), null);
  assert.equal(minutesToOccurrence(schedule("", "10:00"), now), null);
});

test("pickDueSchedule fires 30 min before until 105 min after the start", () => {
  const s = schedule(SUNDAY, "10:00");
  const due = (h, min) => pickDueSchedule([s], at(2026, 12, 6, h, min)).due;
  assert.equal(due(9, 29), null);
  assert.equal(due(9, 30).minutes, 30);
  assert.equal(due(10, 0).minutes, 0);
  assert.equal(due(11, 45).minutes, -105);
  assert.equal(due(11, 46), null);
  // Not on other days
  assert.equal(pickDueSchedule([s], at(2026, 12, 7, 10, 0)).due, null);
});

test("pickDueSchedule fires a 24:00-29:59 time never (it is invalid)", () => {
  const s = schedule(SUNDAY, "25:00");
  assert.equal(pickDueSchedule([s], at(2026, 12, 6, 23, 59)).due, null);
  assert.equal(pickDueSchedule([s], at(2026, 12, 7, 1, 0)).due, null);
});

test("pickDueSchedule fires across midnight", () => {
  const s = schedule(MONDAY, "00:10");
  const result = pickDueSchedule([s], at(2026, 12, 6, 23, 50));
  assert.equal(result.due.key, scheduleKey(s));
  assert.equal(result.due.minutes, 20);
});

test("pickDueSchedule respects the 12 hour cooldown", () => {
  const s = schedule(SUNDAY, "10:00");
  const now = at(2026, 12, 6, 10, 5);
  const ranAt = at(2026, 12, 6, 9, 55);
  assert.equal(pickDueSchedule([s], now, { [scheduleKey(s)]: ranAt }).due, null);
  // A run from last week does not block
  const lastWeek = at(2026, 11, 29, 10, 0);
  assert.notEqual(
    pickDueSchedule([s], now, { [scheduleKey(s)]: lastWeek }).due,
    null,
  );
});

test("pickDueSchedule launches only one of several overlapping schedules", () => {
  const early = schedule(SUNDAY, "10:00", "midweek");
  const late = schedule(SUNDAY, "12:00", "weekend");
  // 11:45: early started 105 min ago, late starts in 15 min
  const result = pickDueSchedule([early, late], at(2026, 12, 6, 11, 45));
  assert.equal(result.due.schedule, late);
  assert.deepEqual(result.superseded, [scheduleKey(early)]);
});

test("pickDueSchedule prefers the schedule that already started on a tie", () => {
  const started = schedule(SUNDAY, "10:00", "a");
  const upcoming = schedule(SUNDAY, "10:40", "b");
  const result = pickDueSchedule([upcoming, started], at(2026, 12, 6, 10, 20));
  assert.equal(result.due.schedule, started);
  assert.deepEqual(result.superseded, [scheduleKey(upcoming)]);
});

test("pickDueSchedule waits while a countdown is pending", () => {
  const a = schedule(SUNDAY, "10:00", "a");
  const b = schedule(SUNDAY, "10:05", "b");
  const now = at(2026, 12, 6, 10, 0);
  const pending = { [scheduleKey(a)]: { pending: true, since: now } };
  assert.equal(pickDueSchedule([a, b], now, pending).due, null);
  // A countdown that never finished stops blocking after the timeout
  const later = new Date(now.getTime() + SCHEDULE_PENDING_TIMEOUT_MS + 1000);
  assert.notEqual(pickDueSchedule([a, b], later, pending).due, null);
});

test("pickDueSchedule ignores invalid rows", () => {
  const result = pickDueSchedule(
    [schedule("", "10:00"), schedule(SUNDAY, "29:00"), schedule(SUNDAY, "")],
    at(2026, 12, 6, 10, 0),
  );
  assert.equal(result.due, null);
});

test("compareSchedules sorts Monday to Sunday, then by time", () => {
  const rows = [
    { triggerDay: "0", triggerTime: "10:00" },
    { triggerDay: "3", triggerTime: "19:30" },
    { triggerDay: "", triggerTime: "08:00" },
    { triggerDay: "1", triggerTime: "19:00" },
    { triggerDay: "3", triggerTime: "09:15" },
    { triggerDay: "6", triggerTime: undefined },
  ];
  assert.deepEqual(
    rows.sort(compareSchedules).map((r) => `${r.triggerDay} ${r.triggerTime ?? ""}`),
    ["1 19:00", "3 09:15", "3 19:30", "6 ", "0 10:00", " 08:00"],
  );
});
