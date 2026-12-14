import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import type { AddressInfo } from 'node:net';
import { createBovEnrichmentRouter } from './bovEnrichment.ts';

test('GET /api/bov/demand-telemetry returns modeled benchmarks only, never buyer or audit counts', async () => {
  const app = express();
  app.use('/api/bov', createBovEnrichmentRouter());
  const server = app.listen(0);
  try {
    const { port } = server.address() as AddressInfo;
    const res = await fetch(`http://127.0.0.1:${port}/api/bov/demand-telemetry?state=TX&city=Houston`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as Record<string, unknown>;
    assert.equal(body.isModeledBenchmark, true);
    assert.equal(body.stateCode, 'TX');
    assert.equal(typeof body.medianMultipleRange, 'string');
    for (const fabricated of ['activeSbaBuyersInState', 'nationalActiveBuyers', 'underwritingScansLast30d']) {
      assert.ok(!(fabricated in body), `${fabricated} must not be exposed`);
    }
  } finally {
    server.close();
  }
});
