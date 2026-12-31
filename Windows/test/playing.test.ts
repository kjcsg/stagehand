import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import * as M from '../src/core/model.ts';
import { afterOf, playbackOf, where } from '../src/core/playing.ts';
import { frameAt, readTime, timecode } from '../src/core/timecode.ts';
import { frameRate } from '../src/core/framerate.ts';
import { nextName } from '../src/core/names.ts';
import { Live } from '../src/core/live.ts';
import { starterShow } from '../src/core/defaults.ts';

const NTSC = 30000 / 1001, clip = (adjust: Partial<M.MediaAdjust> = {}, loop = false): M.MediaRef => ({ id: 'v', path: '/v.mp4', kind: 'video', loop, muted: false, duration: 20, adjust });

test('times are written and read to the frame', () => {
  assert.equal(timecode(20, 30), '00:00:20:00'); assert.equal(timecode(1.5, 24), '00:00:01:12'); assert.equal(timecode(3661 + 5 / 25, 25), '01:01:01:05');
  assert.equal(timecode(1800 / NTSC, NTSC), '00:01:00;02'); assert.equal(timecode(17982 / NTSC, NTSC), '00:10:00;00'); assert.equal(timecode(599 / NTSC, NTSC), '00:00:19;29');
  for (const fps of [24000 / 1001, 25, NTSC, 30, 60000 / 1001, 60]) for (let n = 0; n < 40_000; n += 7) assert.equal(frameAt(readTime(timecode(n / fps, fps), fps)!, fps), n, `${fps} ${n}`);
  assert.equal(readTime('512', 30), 5 + 12 / 30); assert.equal(readTime('5.5', 30), 5.5); assert.equal(readTime('5s', 30), 5); assert.equal(readTime('1:00:00', 30), 60); assert.equal(readTime('soon', 30), undefined);
});

test('a video knows where it is, how often it goes round and when it is done', () => {
  assert.deepEqual(where(clip(), 5, 20), { at: 5, round: 0, done: false }); assert.equal(where(clip(), 25, 20).done, true);
  assert.deepEqual(where(clip({ inPoint: 4, outPoint: 10, speed: 2 }, true), 4, 20), { at: 6, round: 1, done: false });
  const three = clip({ playback: 'count', playCount: 3 }); assert.equal(where(three, 59, 20).round, 2); assert.equal(where(three, 59, 20).done, false); assert.deepEqual(where(three, 61, 20), { at: 20, round: 2, done: true });
  const timed = clip({ playback: 'time', playTime: 30 }); assert.equal(where(timed, 29, 20).done, false); assert.deepEqual(where(timed, 99, 20), { at: 10, round: 1, done: true });
  // Each time round starts two seconds before the last one is over.
  assert.deepEqual(where(clip({ playback: 'loop', softLoop: 2 }), 19, 20), { at: 1, round: 1, done: false });
  assert.equal(playbackOf(clip({ end: 'hold' }, true)), 'stop'); assert.equal(playbackOf(clip({}, true)), 'loop'); assert.equal(afterOf(clip({ end: 'clear' })), 'fadeClear');
});

test('playing again, waiting, what follows the end, and edits to what is on', async () => {
  const lib = { show: starterShow(), presentations: [] as M.Presentation[], setLook() {}, setArrangement() {} };
  let now = 1e12; const live = new Live(lib, () => now), play = (m: M.MediaRef) => live.perform({ playMedia: { _0: m } }), on = () => live.state.media?.id;
  play(clip()); now += 5000; play(clip()); assert.equal(live.state.mediaStartedAt, 1e12); now += 20_000; play(clip()); assert.equal(live.state.mediaStartedAt, now);
  const always = clip({ retrigger: 'restart' }); play(always); now += 1000; play(always); assert.equal(live.state.mediaStartedAt, now);
  const at = live.state.mediaStartedAt; live.mediaEdited([{ ...always, adjust: { ...always.adjust, sepia: 1 } }]); assert.equal(live.state.media!.adjust!.sepia, 1); assert.equal(live.state.mediaStartedAt, at);
  play(clip({ after: 'black' })); live.mediaEnded('v'); assert.equal(live.state.media!.kind, 'color'); assert.equal(live.state.mediaTransition.kind, 'cut');
  play(clip({ after: 'fadeClear' })); live.mediaEnded('v'); assert.equal(live.state.media, undefined); assert.equal(live.state.mediaTransition.kind, 'dissolve');
  play(clip({ after: 'hold' })); live.mediaEnded('v'); assert.ok(live.state.media);
  play({ ...clip({ delay: 0.05 }), id: 'late' }); assert.equal(on(), 'v'); await new Promise(r => setTimeout(r, 90)); assert.equal(on(), 'late');
  play({ ...clip({ delay: 0.05 }), id: 'never' }); live.perform({ clearAll: {} }); await new Promise(r => setTimeout(r, 90)); assert.equal(live.state.media, undefined);
});

test('the frame rate comes from the file', async t => {
  try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); } catch { return t.skip('ffmpeg makes the files'); }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rate-'));
  try {
    for (const [file, rate, want, more] of [['a.mp4', '30000/1001', NTSC, []], ['b.mp4', '25', 25, ['-movflags', 'faststart']], ['c.mov', '60', 60, []], ['d.mkv', '24000/1001', 24000 / 1001, []], ['e.webm', '30', 30, ['-c:v', 'libvpx']]] as const) {
      const f = path.join(dir, file); execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', `testsrc2=s=64x64:r=${rate}:d=1`, ...more, f]);
      const b = fs.readFileSync(f); assert.equal(await frameRate(async (at, n) => b.subarray(at, at + n), b.length), want, file);
    }
    assert.equal(await frameRate(async (at, n) => Buffer.from('not a video at all').subarray(at, at + n), 18), undefined);
  } finally { fs.rmSync(dir, { recursive: true }); }
});

test('new outputs count up', () => { assert.equal(nextName('New Display', []), 'New Display (1)'); assert.equal(nextName('New Display', ['Stage', 'New Display (1)', 'New Display (4)']), 'New Display (5)'); });
