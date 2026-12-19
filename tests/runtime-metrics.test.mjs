import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await readFile(new URL('../runtime-metrics.js', import.meta.url), 'utf8');
const metrics = vm.runInNewContext(source + '\nRuntimeMetrics');

test('reports measured frame rate and average update/render costs over a one-second window', () => {
  const frames = new metrics.FrameMetrics(1000);
  frames.addUpdate(1);
  assert.equal(frames.sample(2, 1000, 10), null);

  frames.addUpdate(3);
  assert.equal(frames.sample(6, 1500, 40), null);
  frames.addUpdate(5);
  const result = frames.sample(8, 2000, null);

  assert.equal(result.fps, 2);
  assert.equal(result.frameMs, 500);
  assert.equal(result.updateMs, 4);
  assert.equal(result.renderMs, 7);
  assert.equal(result.heapMB, null);
});

test('includes browser heap usage only when the runtime exposes it', () => {
  const frames = new metrics.FrameMetrics(100);
  frames.sample(1, 0, null);
  const result = frames.sample(3, 100, 8 * 1048576);

  assert.equal(result.heapMB, 8);
  assert.match(metrics.format(result), /8 MB/);
});
