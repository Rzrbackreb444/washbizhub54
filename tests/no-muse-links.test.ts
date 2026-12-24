import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

// Public WashBizHub pages stay professional: no muse.ai links or branding
// in shipped source. Buyer intake is native (/buyer-intake) and still routes
// leads to Grand Stage Exits; the valuation briefing is native too.
function collectSourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return collectSourceFiles(full);
    if (!/\.(ts|tsx)$/.test(entry.name) || entry.name.endsWith('.test.ts')) return [];
    return [full];
  });
}

test('shipped source contains no muse.ai links', () => {
  const offenders = ['src', 'server']
    .flatMap((dir) => collectSourceFiles(path.resolve(process.cwd(), dir)))
    .filter((file) => fs.readFileSync(file, 'utf8').includes('muse.ai'))
    .map((file) => path.relative(process.cwd(), file));
  assert.deepEqual(offenders, []);
});
