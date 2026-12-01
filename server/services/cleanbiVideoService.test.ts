import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  CLEANBI_VIDEO_MODEL,
  CLEANBI_VIDEO_PUBLIC_URL,
  buildCleanbiVideoPrompt,
  cleanbiVideoGenerateRequestSchema,
  generateCleanbiGuideVideo,
  getCleanbiVideoStatus,
  resolveCleanbiVideoFilePath,
} from './cleanbiVideoService.ts';

test('buildCleanbiVideoPrompt covers CLEANBI 50%, revenue velocity 35%, rent health 15%, and all four tiers', () => {
  const prompt = buildCleanbiVideoPrompt();
  assert.ok(prompt.includes('CLEANBI'));
  assert.ok(prompt.includes('50%'));
  assert.ok(prompt.includes('35%'));
  assert.ok(prompt.includes('$15,000/mo'));
  assert.ok(prompt.includes('$30,000+/mo'));
  assert.ok(prompt.includes('15%'));
  assert.ok(prompt.includes('82+ Top Performer'));
  assert.ok(prompt.includes('At Risk'));
});

test('getCleanbiVideoStatus detects missing vs valid generated MP4 files cleanly', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wbh-cleanbi-video-'));
  try {
    const missing = getCleanbiVideoStatus(tmpRoot);
    assert.equal(missing.available, false);
    assert.equal(missing.videoUrl, CLEANBI_VIDEO_PUBLIC_URL);
    assert.equal(missing.model, CLEANBI_VIDEO_MODEL);
    assert.equal(missing.sizeBytes, 0);

    const target = resolveCleanbiVideoFilePath(tmpRoot);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, Buffer.alloc(4096, 0x1a));

    const present = getCleanbiVideoStatus(tmpRoot);
    assert.equal(present.available, true);
    assert.equal(present.sizeBytes, 4096);
    assert.ok(present.updatedAt !== null);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('generateCleanbiGuideVideo returns cached video immediately and fails loudly when GEMINI_API_KEY is missing', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wbh-cleanbi-video-gen-'));
  try {
    // Missing key fails loudly with clear guidance
    await assert.rejects(
      () => generateCleanbiGuideVideo({ apiKey: '', workspaceRootDir: tmpRoot }),
      /GEMINI_API_KEY/
    );

    // Existing valid cached video returns immediately without invoking network API
    const target = resolveCleanbiVideoFilePath(tmpRoot);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, Buffer.alloc(2048, 0x22));

    const cached = await generateCleanbiGuideVideo({
      apiKey: '',
      workspaceRootDir: tmpRoot,
      forceRegenerate: false,
    });
    assert.equal(cached.available, true);
    assert.equal(cached.sizeBytes, 2048);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('cleanbiVideoGenerateRequestSchema defaults forceRegenerate to false', () => {
  const parsedDefault = cleanbiVideoGenerateRequestSchema.parse({});
  assert.equal(parsedDefault.forceRegenerate, false);

  const parsedTrue = cleanbiVideoGenerateRequestSchema.parse({ forceRegenerate: true });
  assert.equal(parsedTrue.forceRegenerate, true);
});
