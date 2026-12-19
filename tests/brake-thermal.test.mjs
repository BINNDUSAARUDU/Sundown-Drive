import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await readFile(new URL('../physics-power.js', import.meta.url), 'utf8');
const power = vm.runInNewContext(source + '\nVehiclePower');

test('braking work heats each brake and cooling rises with airflow speed', () => {
  const heated = power.updateBrakeTemperature(25, 1500, 95, 35, 25, 25);
  const stopped = power.updateBrakeTemperature(500, 0, 0, 20, 1, 25);
  const moving = power.updateBrakeTemperature(500, 0, 0, 35, 1, 25);

  assert.ok(heated > 440);
  assert.ok(stopped < 500);
  assert.ok(moving < stopped);
});

test('brake torque fades progressively at high temperature and recovers after cooling', () => {
  let temperature = 25;
  for (let i = 0; i < 25 * 360; i++) {
    temperature = power.updateBrakeTemperature(temperature, 1500, 95, 35, 1 / 360, 25);
  }
  const hotFade = power.brakeFade(temperature);
  assert.ok(temperature > 440);
  assert.ok(hotFade < 1 && hotFade > .62);

  for (let i = 0; i < 60 * 360; i++) {
    temperature = power.updateBrakeTemperature(temperature, 0, 95, 35, 1 / 360, 25);
  }
  assert.ok(power.brakeFade(temperature) > hotFade);
});

test('brake fade has a floor and ambient temperature controls cooling', () => {
  assert.equal(power.brakeFade(25), 1);
  assert.ok(Math.abs(power.brakeFade(1200) - .62) < 1e-12);
  assert.ok(power.updateBrakeTemperature(100, 0, 0, 0, 1, -3) <
    power.updateBrakeTemperature(100, 0, 0, 0, 1, 25));
  assert.equal(power.ambientTemperature({weather:'rain',ambientC:8}),8);
  assert.equal(power.ambientTemperature({weather:'rain',temperature:16}),16);
});
