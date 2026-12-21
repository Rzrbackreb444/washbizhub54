import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCounterEasing,
  computeAdaptiveCounterDurationMs,
  interpolateCounterValue,
  quantizeCounterFrame,
  type CounterEasingName,
} from '../src/engines/counter-easing';

const ALL_EASINGS: CounterEasingName[] = [
  'easeOutExpo',
  'easeOutQuint',
  'easeOutQuart',
  'easeOutCubic',
  'easeInOutCubic',
];

describe('counter-easing engine', () => {
  it('evaluates exact boundary values and stays monotonic across all easing curves', () => {
    for (const easing of ALL_EASINGS) {
      assert.equal(applyCounterEasing(-0.25, easing), 0);
      assert.equal(applyCounterEasing(0, easing), 0);
      assert.equal(applyCounterEasing(1, easing), 1);
      assert.equal(applyCounterEasing(1.5, easing), 1);
      assert.equal(applyCounterEasing(Number.NaN, easing), 0);

      let prev = 0;
      for (let step = 1; step <= 20; step += 1) {
        const current = applyCounterEasing(step / 20, easing);
        assert.ok(
          current >= prev && current <= 1,
          `${easing} should stay monotonic in [0, 1] at step ${step}: ${current} vs ${prev}`
        );
        prev = current;
      }
    }
  });

  it('gives easeOutExpo a brisk financial launch with smooth final deceleration', () => {
    const midExpo = applyCounterEasing(0.5, 'easeOutExpo');
    const midCubic = applyCounterEasing(0.5, 'easeOutCubic');
    assert.ok(midExpo > 0.95, `expected easeOutExpo(0.5) > 0.95, got ${midExpo}`);
    assert.ok(midExpo > midCubic, 'easeOutExpo should cover more distance early than easeOutCubic');
  });

  it('scales adaptive duration up for large view-switch jumps and tightens small deltas', () => {
    const base = 460;
    const tinyJump = computeAdaptiveCounterDurationMs(100_000, 102_000, base);
    const moderateJump = computeAdaptiveCounterDurationMs(100_000, 115_000, base);
    const largeJump = computeAdaptiveCounterDurationMs(100_000, 160_000, base);
    const hugeJump = computeAdaptiveCounterDurationMs(500_000, 2_500_000, base);

    assert.ok(tinyJump < base, 'tiny relative jump should be snappier than base duration');
    assert.ok(tinyJump < moderateJump);
    assert.ok(moderateJump < largeJump);
    assert.ok(largeJump < hugeJump);
    assert.ok(hugeJump <= 720, 'adaptive duration must stay clamped within 720ms');
    assert.equal(computeAdaptiveCounterDurationMs(125_000, 125_000, base), base);
  });

  it('quantizes intermediate frames to clean accounting increments while landing exactly on target', () => {
    const bigMid = quantizeCounterFrame(412_347, 600_000, 900_000);
    assert.equal(bigMid % 500, 0);

    const medMid = quantizeCounterFrame(78_234, 80_000, 120_000);
    assert.equal(medMid % 100, 0);

    const smallMid = quantizeCounterFrame(12_456, 8_000, 20_000);
    assert.equal(smallMid % 10, 0);

    const decimalMid = quantizeCounterFrame(84.37, 6.2, 86.4);
    assert.equal(decimalMid, 84.37);
  });

  it('interpolates start, mid-flight, and exact terminal values including negative swings', () => {
    const start = interpolateCounterValue(250_000, 825_000, 0, 'easeOutExpo');
    assert.equal(start.display, 250_000);
    assert.equal(start.easedProgress, 0);

    const mid = interpolateCounterValue(250_000, 825_000, 0.5, 'easeOutExpo');
    assert.ok(mid.display > 750_000 && mid.display <= 825_000);
    assert.equal(mid.display % 500, 0);

    const end = interpolateCounterValue(250_000, 825_000, 1, 'easeOutExpo');
    assert.equal(end.display, 825_000);
    assert.equal(end.raw, 825_000);

    const negEnd = interpolateCounterValue(14.5, -6.2, 1, 'easeOutQuint');
    assert.equal(negEnd.display, -6.2);
  });
});
