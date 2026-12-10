import { test } from "node:test";
import assert from "node:assert/strict";
import { checkAgainstDuration, formatTime, formatTimeForFilename, parseTime, toMs } from "./time.ts";

test("formatTime: basics and hiding zero milliseconds", () => {
  assert.equal(formatTime(0), "00:00:00");
  assert.equal(formatTime(5), "00:00:05");
  assert.equal(formatTime(65), "00:01:05");
  assert.equal(formatTime(3661), "01:01:01");
  assert.equal(formatTime(65.5), "00:01:05.500");
  assert.equal(formatTime(65.007), "00:01:05.007");
  assert.equal(formatTime(65, { ms: "always" }), "00:01:05.000");
});

test("formatTime: rounding, carry, large and invalid values", () => {
  assert.equal(formatTime(59.9996), "00:01:00");
  assert.equal(formatTime(3599.9995), "01:00:00");
  assert.equal(formatTime(0.1 + 0.2), "00:00:00.300");
  assert.equal(formatTime(0.0004), "00:00:00");
  assert.equal(formatTime(360000), "100:00:00");
  assert.equal(formatTime(-5), "00:00:00");
  assert.equal(formatTime(NaN), "00:00:00");
  assert.equal(formatTime(Infinity), "00:00:00");
});

test("formatTimeForFilename: whole seconds, rounded down", () => {
  assert.equal(formatTimeForFilename(0), "00h00m00s");
  assert.equal(formatTimeForFilename(65), "00h01m05s");
  assert.equal(formatTimeForFilename(65.999), "00h01m05s");
  assert.equal(formatTimeForFilename(3661), "01h01m01s");
  assert.equal(formatTimeForFilename(360000), "100h00m00s");
  assert.equal(formatTimeForFilename(-1), "00h00m00s");
  assert.equal(formatTimeForFilename(NaN), "00h00m00s");
  assert.ok(!formatTimeForFilename(4000).includes(":"));
});

test("parseTime: accepted forms", () => {
  assert.equal(parseTime("0"), 0);
  assert.equal(parseTime("5"), 5);
  assert.equal(parseTime("90"), 90);
  assert.equal(parseTime("1:05"), 65);
  assert.equal(parseTime("01:05"), 65);
  assert.equal(parseTime("75:00"), 4500);
  assert.equal(parseTime("1:01:01"), 3661);
  assert.equal(parseTime("00:01:05.5"), 65.5);
  assert.equal(parseTime("00:01:05.50"), 65.5);
  assert.equal(parseTime("00:01:05.007"), 65.007);
  assert.equal(parseTime("1:05,250"), 65.25);
  assert.equal(parseTime("12.5"), 12.5);
  assert.equal(parseTime("  00:00:10  "), 10);
  assert.equal(parseTime("100:00:00"), 360000);
});

test("parseTime: rejected input returns null", () => {
  for (const bad of [
    "", "   ", "59:60", "1:60:00", "00:61", "-1", "-00:00:01", "1:2", "1:02:3", "a", "1:0a",
    "1:02:03:04", "1.2345", "1.", ".5", ":05", "1::05", "1:05:", "1 05", "+5", "1e3", "١٢",
  ]) {
    assert.equal(parseTime(bad), null, `expected null for ${JSON.stringify(bad)}`);
  }
  assert.equal(parseTime(undefined as unknown as string), null);
  assert.equal(parseTime("9".repeat(30)), null, "overflow beyond safe integers");
});

test("parse/format round trip", () => {
  for (const s of [0, 1, 59, 60, 65.5, 3599.999, 3661.001, 86399.5]) {
    assert.equal(parseTime(formatTime(s)), s);
    assert.equal(parseTime(formatTime(s, { ms: "always" })), s);
  }
});

test("checkAgainstDuration: within, negative, overflow past duration, unknown duration", () => {
  assert.deepEqual(checkAgainstDuration(10, 100), { ok: true, value: 10 });
  assert.deepEqual(checkAgainstDuration(100, 100), { ok: true, value: 100 });
  assert.deepEqual(checkAgainstDuration(100.0004, 100), { ok: true, value: 100.0004 }, "sub-ms float noise");
  assert.deepEqual(checkAgainstDuration(120, 100), { ok: false, reason: "beyond-duration", value: 120, clamped: 100 });
  assert.deepEqual(checkAgainstDuration(-1, 100), { ok: false, reason: "negative", value: -1, clamped: 0 });
  assert.deepEqual(checkAgainstDuration(5000, 0), { ok: true, value: 5000 });
});

test("toMs avoids float drift", () => {
  assert.equal(toMs(0.1 + 0.2), 300);
  assert.equal(toMs(65.007), 65007);
});
