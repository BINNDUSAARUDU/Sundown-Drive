import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await readFile(new URL('../physics-tune.js', import.meta.url), 'utf8');

function createTuning(storage = new Map()) {
  const context = vm.createContext({
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value)
    }
  });
  return vm.runInContext(source + '\nVehicleTuning', context);
}

test('all five tire compounds are available and tune selection round-trips', () => {
  const tuning = createTuning();
  assert.deepEqual(Object.keys(tuning.tireCompounds), ['street', 'semi-slick', 'slick', 'wet', 'winter']);
  assert.ok(tuning.tireCompounds.wet.wet > tuning.tireCompounds.street.wet);
  assert.ok(tuning.tireCompounds.winter.ice > tuning.tireCompounds.street.ice);

  const tune = tuning.normalize('vermilion', { compound: 'wet' });
  const restored = tuning.importJSON('vermilion', tuning.exportJSON('vermilion', tune));
  assert.equal(restored.version, 2);
  assert.equal(restored.compound, 'wet');
});

test('version 1 local tunes load with their vehicle factory compound', () => {
  const storage = new Map();
  const oldTuning = createTuning(storage);
  const legacy = JSON.parse(oldTuning.exportJSON('supra', oldTuning.defaults('supra')));
  legacy.version = 1;
  delete legacy.compound;
  storage.set('sundown.physics.tune.v1.supra', JSON.stringify(legacy));

  const upgraded = createTuning(storage).load('supra');
  assert.equal(upgraded.version, 2);
  assert.equal(upgraded.compound, 'semi-slick');
});

test('legacy compound names normalize and invalid selections use the factory default', () => {
  const tuning = createTuning();
  assert.equal(tuning.normalize('vermilion', { compound: 'road' }).compound, 'street');
  assert.equal(tuning.normalize('supra', { compound: 'sport' }).compound, 'semi-slick');
  assert.equal(tuning.normalize('vermilion', { compound: 'unknown' }).compound, 'street');
  assert.equal(tuning.compoundId('sport'), 'semi-slick');
  assert.equal(tuning.compoundId('road'), 'street');
  assert.equal(tuning.compoundId('__proto__', null), null);
});
