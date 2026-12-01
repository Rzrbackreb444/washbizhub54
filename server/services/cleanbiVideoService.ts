/**
 * Server-side CLEANBI™ Instructional Walkthrough Video Generator.
 *
 * Uses the official `@google/genai` Interactions API (`gemini-omni-1.2-flash`)
 * to generate a concise 15-second 16:9 720p instructional walkthrough explaining
 * the CLEANBI™ Location Weight (50%), Monthly Revenue Velocity (35%), and
 * Rent-to-Revenue Margin Health (15%) criteria shown in the Performance Score tooltip.
 *
 * Persists the generated MP4 under `public/assets/video/cleanbi-grading-guide.mp4`
 * (and mirrors to `dist/` when present) so repeat views stream instantaneously
 * without redundant API calls.
 */

import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';

export const CLEANBI_VIDEO_MODEL = 'gemini-omni-1.2-flash';
export const CLEANBI_VIDEO_PUBLIC_URL = '/assets/video/cleanbi-grading-guide.mp4';
export const CLEANBI_VIDEO_FILENAME = 'cleanbi-grading-guide.mp4';
export const CLEANBI_VIDEO_DURATION = '15s' as const;
export const CLEANBI_VIDEO_ASPECT_RATIO = '16:9' as const;
export const CLEANBI_VIDEO_RESOLUTION = '720p' as const;
const MIN_VALID_MP4_BYTES = 1024;

export const cleanbiVideoGenerateRequestSchema = z.object({
  forceRegenerate: z.boolean().optional().default(false),
});

export interface CleanbiVideoStatus {
  available: boolean;
  generating: boolean;
  videoUrl: string;
  sizeBytes: number;
  updatedAt: string | null;
  model: string;
  duration: string;
  aspectRatio: string;
  resolution: string;
}

export function buildCleanbiVideoPrompt(): string {
  return [
    'A crisp, authoritative 15-second institutional financial explainer video in clean editorial motion graphics and commercial real estate photography style, palette of deep navy (#0A1628), clean white, muted teal (#1D8F8C), and antique gold (#C8A661).',
    'Clear, calm, professional male narrator voiceover explaining the WashBizHub 0-to-100 Laundromat Performance Score across three smooth visual chapters:',
    'Seconds 0 to 5: Sleek architectural exterior of a modern brick laundromat transitions smoothly into a clean animated trade-area map overlay and crisp white score panel titled "1. CLEANBI Location Weight — 50% (0 to 50 pts)" showing renter density, competition radius, site visibility, and fleet readiness.',
    'Seconds 5 to 10: Bright, clean interior of stainless-steel commercial front-load washers transitions into a minimal tabular bar chart titled "2. Monthly Revenue Velocity — 35% (0 to 35 pts)" smoothly animating from $15,000/mo median at 22 points up to $30,000+/mo flagship at 35 points max.',
    'Seconds 10 to 15: Clean executive dashboard card titled "3. Rent-to-Revenue Health — 15% (0 to 15 pts)" highlighting "<=18% Rent = 15 pts" and resolving cleanly onto the final 0-to-100 Performance Score tier bar showing "82+ Top Performer", "68-81 Strong", "52-67 Watch", and "<52 At Risk".',
    'Smooth cinematic camera movement, ultra-legible clean sans-serif typography, sharp lighting, broadcast-ready corporate educational quality, no watermarks, no cluttered text.',
  ].join(' ');
}

export function resolveCleanbiVideoFilePath(workspaceRootDir: string): string {
  return path.resolve(workspaceRootDir, 'public', 'assets', 'video', CLEANBI_VIDEO_FILENAME);
}

export function resolveDistCleanbiVideoFilePath(workspaceRootDir: string): string {
  return path.resolve(workspaceRootDir, 'dist', 'assets', 'video', CLEANBI_VIDEO_FILENAME);
}

let inFlightGeneration: Promise<CleanbiVideoStatus> | null = null;

export function isCleanbiVideoGenerating(): boolean {
  return inFlightGeneration !== null;
}

export function getCleanbiVideoStatus(workspaceRootDir: string): CleanbiVideoStatus {
  const candidates = [
    resolveCleanbiVideoFilePath(workspaceRootDir),
    resolveDistCleanbiVideoFilePath(workspaceRootDir),
  ];

  for (const filePath of candidates) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const stat = fs.statSync(filePath);
      if (stat.isFile() && stat.size >= MIN_VALID_MP4_BYTES) {
        return {
          available: true,
          generating: inFlightGeneration !== null,
          videoUrl: CLEANBI_VIDEO_PUBLIC_URL,
          sizeBytes: stat.size,
          updatedAt: stat.mtime.toISOString(),
          model: CLEANBI_VIDEO_MODEL,
          duration: CLEANBI_VIDEO_DURATION,
          aspectRatio: CLEANBI_VIDEO_ASPECT_RATIO,
          resolution: CLEANBI_VIDEO_RESOLUTION,
        };
      }
    } catch {
      // Continue checking fallback path
    }
  }

  return {
    available: false,
    generating: inFlightGeneration !== null,
    videoUrl: CLEANBI_VIDEO_PUBLIC_URL,
    sizeBytes: 0,
    updatedAt: null,
    model: CLEANBI_VIDEO_MODEL,
    duration: CLEANBI_VIDEO_DURATION,
    aspectRatio: CLEANBI_VIDEO_ASPECT_RATIO,
    resolution: CLEANBI_VIDEO_RESOLUTION,
  };
}

export function resolveExistingCleanbiVideoFile(workspaceRootDir: string): string | null {
  const candidates = [
    resolveCleanbiVideoFilePath(workspaceRootDir),
    resolveDistCleanbiVideoFilePath(workspaceRootDir),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        const stat = fs.statSync(candidate);
        if (stat.isFile() && stat.size >= MIN_VALID_MP4_BYTES) {
          return candidate;
        }
      }
    } catch {
      // Ignore unreadable path
    }
  }
  return null;
}

async function downloadVideoBytesFromUri(uri: string, apiKey: string): Promise<Buffer> {
  const response = await fetch(uri, {
    headers: {
      'x-goog-api-key': apiKey,
      'User-Agent': 'aistudio-build',
    },
  });
  if (!response.ok) {
    throw new Error(`Failed to download generated video from URI (HTTP ${response.status}).`);
  }
  const arrayBuf = await response.arrayBuffer();
  return Buffer.from(arrayBuf);
}

function writeVideoAtomically(targetPath: string, bytes: Buffer): void {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  const tempPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tempPath, bytes);
  fs.renameSync(tempPath, targetPath);
}

export async function generateCleanbiGuideVideo(options: {
  apiKey?: string;
  workspaceRootDir: string;
  forceRegenerate?: boolean;
}): Promise<CleanbiVideoStatus> {
  const { apiKey, workspaceRootDir, forceRegenerate = false } = options;

  if (!forceRegenerate) {
    const existing = getCleanbiVideoStatus(workspaceRootDir);
    if (existing.available) {
      return existing;
    }
  }

  if (inFlightGeneration) {
    return inFlightGeneration;
  }

  const trimmedKey = apiKey?.trim() ?? '';
  if (!trimmedKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Select a paid Gemini API key in Settings > Secrets to generate the CLEANBI™ walkthrough video.'
    );
  }

  const task = (async (): Promise<CleanbiVideoStatus> => {
    const ai = new GoogleGenAI({
      apiKey: trimmedKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const interaction = await ai.interactions.create(
      {
        model: CLEANBI_VIDEO_MODEL,
        input: buildCleanbiVideoPrompt(),
        background: false,
        store: false,
        stream: false,
        response_format: {
          type: 'video',
          aspect_ratio: CLEANBI_VIDEO_ASPECT_RATIO,
          duration: CLEANBI_VIDEO_DURATION,
          resolution: CLEANBI_VIDEO_RESOLUTION,
        },
      },
      { timeout: 300_000 }
    );

    const videoPart = interaction.output_video;
    let videoBuffer: Buffer | null = null;

    if (videoPart?.data) {
      videoBuffer = Buffer.from(videoPart.data, 'base64');
    } else if (videoPart?.uri) {
      videoBuffer = await downloadVideoBytesFromUri(videoPart.uri, trimmedKey);
    }

    if (!videoBuffer || videoBuffer.byteLength < MIN_VALID_MP4_BYTES) {
      throw new Error(
        'Gemini Omni Flash did not return a valid MP4 video payload. Verify your paid API key quota and retry.'
      );
    }

    const publicTarget = resolveCleanbiVideoFilePath(workspaceRootDir);
    writeVideoAtomically(publicTarget, videoBuffer);

    const distDir = path.resolve(workspaceRootDir, 'dist');
    if (fs.existsSync(distDir)) {
      const distTarget = resolveDistCleanbiVideoFilePath(workspaceRootDir);
      writeVideoAtomically(distTarget, videoBuffer);
    }

    return {
      ...getCleanbiVideoStatus(workspaceRootDir),
      generating: false,
    };
  })();

  inFlightGeneration = task;
  try {
    return await task;
  } finally {
    inFlightGeneration = null;
  }
}
