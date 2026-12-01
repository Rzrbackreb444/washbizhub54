import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getClusterVisualSpec } from './portfolio-map-cluster';

describe('portfolio-map-cluster visual spec', () => {
  it('assigns small tier styling for 2-9 grouped locations', () => {
    const spec = getClusterVisualSpec(4);
    assert.equal(spec.tier, 'small');
    assert.equal(spec.diameterPx, 36);
    assert.equal(spec.label, '4');
    assert.match(spec.title, /4 laundromat locations/);
  });

  it('assigns medium tier styling for 10-49 grouped locations', () => {
    const spec = getClusterVisualSpec(24);
    assert.equal(spec.tier, 'medium');
    assert.equal(spec.diameterPx, 42);
    assert.equal(spec.label, '24');
  });

  it('assigns large tier styling for 50+ locations and compacts 1000+ counts', () => {
    const spec50 = getClusterVisualSpec(62);
    assert.equal(spec50.tier, 'large');
    assert.equal(spec50.diameterPx, 48);
    assert.equal(spec50.label, '62');

    const spec1250 = getClusterVisualSpec(1250);
    assert.equal(spec1250.tier, 'large');
    assert.equal(spec1250.label, '1.2k');
  });

  it('clamps invalid counts safely to minimum 2', () => {
    assert.equal(getClusterVisualSpec(0).label, '2');
    assert.equal(getClusterVisualSpec(Number.NaN).label, '2');
  });
});
