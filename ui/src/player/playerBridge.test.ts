import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as bridge from "./playerBridge.ts";

const ctx = (over: Partial<bridge.PlayerContextLike> = {}): bridge.PlayerContextLike => ({
  hostId: 7, surface: "detail", currentTime: 12.5, duration: 100, playing: true, ...over,
});

const source = (over: Partial<bridge.VideoSource> = {}): bridge.VideoSource => ({
  videoId: 7, fileId: 1, path: "/media/a.mp4", fileName: "a.mp4", title: null, container: "mp4",
  duration: 99, frameRate: 30, width: 1920, height: 1080, inArchive: false, exists: true, ...over,
});

beforeEach(() => bridge._resetForTests());

test("no player: safe defaults", () => {
  assert.equal(bridge.getCurrentTime(), 0);
  assert.equal(bridge.getDuration(), 0);
  assert.equal(bridge.getSourcePath(), null);
  assert.equal(bridge.getSnapshot().videoId, null);
});

test("publish from the detail player updates time, duration and play state", () => {
  bridge.publish(ctx());
  assert.equal(bridge.getCurrentTime(), 12.5);
  assert.equal(bridge.getDuration(), 100);
  assert.equal(bridge.getSnapshot().playing, true);
  assert.equal(bridge.getSnapshot().videoId, 7);
});

test("quick-view and compilation players are ignored", () => {
  bridge.publish(ctx({ surface: "quick-view" }));
  bridge.publish(ctx({ surface: "compilation" }));
  assert.equal(bridge.getSnapshot().videoId, null);
});

test("invalid ids and non-finite numbers are sanitized", () => {
  bridge.publish(ctx({ hostId: 0 }));
  assert.equal(bridge.getSnapshot().videoId, null);
  bridge.publish(ctx({ currentTime: NaN, duration: Infinity }));
  assert.equal(bridge.getCurrentTime(), 0);
  assert.equal(bridge.getSnapshot().duration, 0);
});

test("snapshot identity is stable when nothing changed", () => {
  let calls = 0;
  bridge.subscribe(() => calls++);
  bridge.publish(ctx());
  const a = bridge.getSnapshot();
  bridge.publish(ctx());
  assert.equal(bridge.getSnapshot(), a);
  assert.equal(calls, 1);
  bridge.publish(ctx({ currentTime: 13 }));
  assert.notEqual(bridge.getSnapshot(), a);
  assert.equal(calls, 2);
});

test("onVideoChange fires only when the video changes", () => {
  const seen: Array<number | null> = [];
  const off = bridge.onVideoChange((id) => seen.push(id));
  bridge.publish(ctx());
  bridge.publish(ctx({ currentTime: 20 }));
  bridge.publish(ctx({ hostId: 8 }));
  bridge.release(8);
  off();
  bridge.publish(ctx({ hostId: 9 }));
  assert.deepEqual(seen, [7, 8, null]);
});

test("release from a stale player does not disconnect the new one", () => {
  bridge.publish(ctx({ hostId: 8 }));
  bridge.release(7);
  assert.equal(bridge.getSnapshot().videoId, 8);
});

test("source path and duration fallback come from fetched source info", () => {
  bridge.setSource(source());
  assert.equal(bridge.getSourcePath(), null, "no player connected yet");
  bridge.publish(ctx({ duration: 0 }));
  assert.equal(bridge.getSourcePath(), "/media/a.mp4");
  assert.equal(bridge.getDuration(), 99, "falls back to scanned duration");
  bridge.publish(ctx({ duration: 100 }));
  assert.equal(bridge.getDuration(), 100, "prefers live player duration");
  bridge.publish(ctx({ hostId: 8 }));
  assert.equal(bridge.getSourcePath(), null, "other video has no source cached");
});

test("seek callback is passed through", () => {
  const calls: number[] = [];
  bridge.publish(ctx({ seek: (s) => calls.push(s) }));
  bridge.getSnapshot().seek?.(42);
  assert.deepEqual(calls, [42]);
});
