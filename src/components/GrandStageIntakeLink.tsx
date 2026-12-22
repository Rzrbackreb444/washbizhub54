import React, { useMemo } from 'react';
import {
  buildGrandStageAnalyticsPayload,
  buildGrandStageIntakeUrl,
  resolveGrandStageIntakeCopy,
  saveGrandStageIntakeSnapshot,
  type GrandStageIntakeParams,
} from '../lib/buildGrandStageIntakeUrl';
import { trackAnalyticsEvent } from '../lib/firebase';

export interface GrandStageIntakeLinkProps extends GrandStageIntakeParams {
  /** Optional micro-caption rendered subtly beneath the link. */
  showCaption?: boolean;
  /** Surface contrast mode: dark-mode industrial default, or light for white case-study/audit cards. */
  tone?: 'dark' | 'light';
  /** Horizontal alignment inside its host container. */
  align?: 'left' | 'center' | 'right';
  className?: string;
  testId?: string;
}

const CAPTION_TEXT = 'Same published math on every deal. No obligation.';

export default function GrandStageIntakeLink({
  source,
  address,
  rev,
  sde,
  cleanbi,
  lease,
  dscr,
  baseUrl,
  showCaption = false,
  tone = 'dark',
  align = 'left',
  className = '',
  testId,
}: GrandStageIntakeLinkProps) {
  const params = useMemo<GrandStageIntakeParams>(
    () => ({
      source,
      address,
      rev,
      sde,
      cleanbi,
      lease,
      dscr,
      baseUrl,
    }),
    [source, address, rev, sde, cleanbi, lease, dscr, baseUrl]
  );

  const href = useMemo(() => buildGrandStageIntakeUrl(params), [params]);
  const copy = useMemo(() => resolveGrandStageIntakeCopy(params), [params]);

  const ariaLabel = useMemo(() => {
    const cleanText = copy.replace(/\s*→\s*$/, '').trim();
    return `${cleanText} (opens Grand Stage Exits confidential intake in a new tab)`;
  }, [copy]);

  function handleIntakeTrigger() {
    saveGrandStageIntakeSnapshot(params);
    try {
      const payload = buildGrandStageAnalyticsPayload(params);
      const eventParams: Record<string, string | number | boolean> = {
        source: payload.source,
      };
      if (payload.cleanbi !== undefined) {
        eventParams.cleanbi = payload.cleanbi;
      }
      if (payload.lease !== undefined) {
        eventParams.lease = payload.lease;
      }
      trackAnalyticsEvent('grand_stage_intake_click', eventParams);
    } catch {
      // Silent analytics fallback — never block navigation
    }
  }

  function handleAuxClick(e: React.MouseEvent<HTMLAnchorElement>) {
    if (e.button === 1) {
      handleIntakeTrigger();
    }
  }

  const alignClass =
    align === 'center'
      ? 'items-center text-center'
      : align === 'right'
        ? 'items-end text-right'
        : 'items-start text-left';

  const linkToneClass =
    tone === 'light'
      ? 'text-slate-600 hover:text-[#9A742B] focus-visible:ring-[#C8A661] focus-visible:ring-offset-white'
      : 'text-slate-400 hover:text-[#E5C989] focus-visible:ring-[#E5C989] focus-visible:ring-offset-[#0A1628]';

  const captionToneClass = tone === 'light' ? 'text-slate-500' : 'text-slate-500';

  return (
    <div className={`flex flex-col ${alignClass} ${className}`}>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={ariaLabel}
        data-testid={testId ?? `grand-stage-intake-${source}`}
        onClick={handleIntakeTrigger}
        onAuxClick={handleAuxClick}
        className={`inline-flex items-center gap-1 text-xs font-medium leading-snug underline-offset-4 hover:underline transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 rounded-sm ${linkToneClass}`}
      >
        <span>{copy}</span>
      </a>
      {showCaption && (
        <span className={`mt-0.5 text-[11px] leading-tight ${captionToneClass}`}>
          {CAPTION_TEXT}
        </span>
      )}
    </div>
  );
}
