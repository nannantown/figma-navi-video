import test from "node:test";
import assert from "node:assert/strict";
import { backupWindow, backupDecision, countOnTimeRuns, checkBackup } from "./backup-gate.mjs";

for (const [slot, opening] of [[510, "22:45"], [495, "22:45"]]) {
  test(`broadcast-day boundaries at slot ${slot}`, () => {
    for (const [when, day] of [
      ["2026-12-02T09:01:00+09:00", "2026-12-02"],
      ["2026-12-02T21:14:00+09:00", "2026-12-02"],
      ["2026-12-03T00:13:00+09:00", "2026-12-02"],
      ["2026-12-03T08:14:00+09:00", "2026-12-02"],
      ["2026-12-03T08:29:00+09:00", slot === 510 ? "2026-12-02" : "2026-12-03"],
    ]) {
      const window = backupWindow(new Date(when), slot);
      assert.equal(window.day, day, when);
      const previous = day === "2026-12-02" ? "2026-12-01" : "2026-12-02";
      assert.equal(window.since, `${previous}T${opening}:00Z`);
      assert.equal(window.until, `${day}T${opening}:00Z`);
      assert.equal(backupDecision(window, 1).skip, true, when);
      const missing = backupDecision(window, 0);
      assert.equal(missing.skip, day !== window.today, when);
      assert.equal(missing.red, day !== window.today, when);
    }
  });
}

test("window rolls over exactly at the slot, including the year boundary", () => {
  assert.equal(backupWindow(new Date("2027-01-01T08:29:59+09:00"), 510).day, "2026-12-31");
  assert.equal(backupWindow(new Date("2027-01-01T08:30:00+09:00"), 510).day, "2027-01-01");
  assert.equal(backupWindow(new Date("2027-01-01T08:14:59+09:00"), 495).day, "2026-12-31");
  assert.equal(backupWindow(new Date("2027-01-01T08:15:00+09:00"), 495).day, "2027-01-01");
});

test("only the broadcast window's on-time runs count, across all pages", () => {
  const window = backupWindow(new Date("2026-12-03T08:29:00+09:00"), 510);
  const onTime = (created_at) => ({ display_title: "Daily Coffee Video (on time)", created_at });
  const pages = [
    { workflow_runs: [onTime(window.until), onTime("2026-12-01T22:44:59Z")] },
    { workflow_runs: [{ display_title: "Daily Coffee Video", created_at: window.since }, onTime(window.since)] },
  ];
  assert.equal(countOnTimeRuns(pages, window), 1);
});

test("an expired backup queries the missed day's runs before deciding red or green", () => {
  const calls = [];
  for (const present of [true, false]) {
    const result = checkBackup({ now: new Date("2026-12-03T00:13:00+09:00"),
      env: { GITHUB_REPOSITORY: "test/repo" }, exec: (cmd, args) => {
        calls.push({ cmd, args });
        return JSON.stringify([{ workflow_runs: present
          ? [{ display_title: "Daily Video (on time)", created_at: "2026-12-01T23:30:00Z" }] : [] }]);
      } });
    assert.equal(result.skip, true);
    assert.equal(result.red, !present);
  }
  assert.equal(calls.length, 2);
  assert.equal(calls[0].cmd, "gh");
  assert.ok(calls[0].args.includes("--paginate"));
  const window = backupWindow(new Date("2026-12-03T00:13:00+09:00"));
  assert.ok(calls[0].args.includes(`created=${window.since}..${window.until}`));
});

test("a failed history query stops the backup instead of guessing", () => {
  assert.throws(() => checkBackup({ env: { GITHUB_REPOSITORY: "test/repo" }, exec: () => { throw new Error("network down"); } }), /network down/);
});

test("new backup recognizes both the old and new clock, and a stale backup cannot post tomorrow early", () => {
  const window = backupWindow(new Date("2026-12-13T09:03:00+09:00"));
  assert.equal(window.day, "2026-12-13");
  for (const at of ["08:15", "08:30"]) {
    assert.equal(countOnTimeRuns([{ workflow_runs: [{ display_title: "Daily (on time)", created_at: `2026-12-13T${at}:00+09:00` }] }], window), 1);
  }
  assert.equal(backupDecision(window, 0).skip, false);
  const stale = backupWindow(new Date("2026-12-14T08:29:00+09:00"));
  assert.equal(stale.day, "2026-12-13");
  assert.equal(countOnTimeRuns([{workflow_runs: [{display_title: "Daily (on time)", created_at: "2026-12-14T08:15:00+09:00"}]}], stale), 0);
  assert.deepEqual([backupDecision(stale, 0).skip, backupDecision(stale, 0).red], [true, true]);
  assert.throws(() => checkBackup({ env: { GITHUB_REPOSITORY: "test/repo" }, exec: () => { throw Error("unavailable"); } }), /unavailable/);
});
