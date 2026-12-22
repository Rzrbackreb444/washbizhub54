import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Calendar,
  Check,
  Clock,
  Copy,
  Filter,
  Pencil,
  X,
} from 'lucide-react';
import {
  LEASE_CRITICAL_THRESHOLD_DAYS,
  LEASE_IMMEDIATE_THRESHOLD_DAYS,
  type LeaseCountdownStatus,
  type LeaseRenewalFilterWindow,
} from '../engines/portfolio-lease';
import type { LocationRecord } from '../types/washbiz';

export interface LeaseExpirationWarningBadgeProps {
  location: LocationRecord;
  lease: LeaseCountdownStatus;
  disabled?: boolean;
  activeRenewalFilter?: LeaseRenewalFilterWindow;
  onEditLease: (location: LocationRecord) => void;
  onSelectRenewalFilter?: (window: LeaseRenewalFilterWindow) => void;
}

const POPOVER_WIDTH = 316;

function formatUsd(value: number): string {
  return `$${Math.round(value).toLocaleString('en-US')}`;
}

/**
 * Interactive lease expiration countdown cell for My Stores table rows.
 * Highlights renewals within 90 days (and urgent <=30d / expired leases) with
 * high-contrast interactive warning badges that open an SBA-aware renewal
 * action popover displaying landlord contact & renewal terms when logged.
 */
export default function LeaseExpirationWarningBadge({
  location,
  lease,
  disabled = false,
  activeRenewalFilter = 'all',
  onEditLease,
  onSelectRenewalFilter,
}: LeaseExpirationWarningBadgeProps) {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [copiedNotice, setCopiedNotice] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);

  const isWithinNinetyDays =
    lease.urgency === 'expired' ||
    (lease.urgency === 'critical' &&
      lease.daysRemaining !== null &&
      lease.daysRemaining <= LEASE_CRITICAL_THRESHOLD_DAYS);

  const isWithinThirtyDays =
    lease.urgency === 'expired' ||
    (lease.daysRemaining !== null && lease.daysRemaining <= LEASE_IMMEDIATE_THRESHOLD_DAYS);

  const trimmedNotes = (location.leaseNotes ?? '').trim();

  const updatePopoverPosition = () => {
    const el = triggerRef.current;
    if (!el || typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    const margin = 12;
    const estimatedHeight = trimmedNotes ? 328 : 264;
    const left = Math.min(
      Math.max(margin, rect.left),
      window.innerWidth - POPOVER_WIDTH - margin
    );
    const openAbove =
      rect.bottom + estimatedHeight + 10 > window.innerHeight && rect.top > estimatedHeight;
    const top = openAbove ? Math.max(margin, rect.top - estimatedHeight - 8) : rect.bottom + 8;
    setCoords({ top, left });
  };

  useEffect(() => {
    if (!open) return;
    updatePopoverPosition();

    const handleScrollOrResize = () => updatePopoverPosition();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current &&
        !triggerRef.current.contains(target) &&
        popoverRef.current &&
        !popoverRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };

    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleMouseDown);

    return () => {
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleMouseDown);
    };
  }, [open, trimmedNotes]);

  if (lease.urgency === 'unset') {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => onEditLease(location)}
        className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-[#0A1628] cursor-pointer disabled:opacity-50"
      >
        <Calendar className="w-3 h-3" aria-hidden="true" />
        <span>Set lease date</span>
      </button>
    );
  }

  if (!isWithinNinetyDays) {
    const countdownTone =
      lease.urgency === 'warning'
        ? 'text-amber-700 font-semibold'
        : lease.urgency === 'upcoming'
          ? 'text-[#1B7A78] font-medium'
          : 'text-slate-500';
    return (
      <div className="flex flex-col gap-0.5">
        <span className="text-xs font-mono tabular-nums font-medium text-[#0A1628]">
          {lease.formattedDate}
        </span>
        <span className={`text-[11px] font-mono tabular-nums ${countdownTone}`}>
          {lease.isAlert ? `${lease.statusLabel} · ${lease.shortLabel}` : lease.shortLabel}
        </span>
      </div>
    );
  }

  const badgeToneClasses = isWithinThirtyDays
    ? 'bg-red-50 hover:bg-red-100 border-red-300 text-red-800 focus-visible:ring-red-500 wbh-lease-urgent-pulse'
    : 'bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-900 focus-visible:ring-amber-500';

  const badgeLabel =
    lease.urgency === 'expired'
      ? lease.daysRemaining === 0
        ? 'Expires today'
        : `Expired · ${lease.shortLabel}`
      : isWithinThirtyDays
        ? `${lease.shortLabel} · ≤30d`
        : `${lease.shortLabel} · ≤90d`;

  const recommendedFilterWindow: LeaseRenewalFilterWindow = isWithinThirtyDays ? '30d' : '90d';
  const isRecommendedFilterActive = activeRenewalFilter === recommendedFilterWindow;

  const handleCopyRenewalSummary = async () => {
    const daysLine =
      lease.daysRemaining === null
        ? lease.shortLabel
        : lease.daysRemaining < 0
          ? `${Math.abs(lease.daysRemaining)} days overdue`
          : lease.daysRemaining === 0
            ? 'Expires today'
            : `${lease.daysRemaining} days remaining`;
    const lines = [
      `Lease Renewal Action Summary — ${location.name}`,
      `Address: ${location.address}`,
      `Expiration Date: ${lease.formattedDate ?? location.leaseExpirationDate ?? 'Unset'} (${daysLine})`,
      `Current Monthly Rent: ${formatUsd(location.monthlyRent)}/mo`,
      ...(trimmedNotes ? [`Landlord & Renewal Terms: ${trimmedNotes}`] : []),
      `Target: Confirm written option notice deadline and negotiate 10+ yr total lease + option control for SBA bankability.`,
    ];
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(lines.join('\n'));
        setCopiedNotice(true);
        window.setTimeout(() => setCopiedNotice(false), 1800);
      }
    } catch {
      // Clipboard may be unavailable in restricted frames
    }
  };

  return (
    <div className="flex flex-col items-start gap-1">
      <span className="text-xs font-mono tabular-nums font-medium text-[#0A1628]">
        {lease.formattedDate}
      </span>

      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        data-testid={`lease-warning-badge-${location.id}`}
        data-lease-urgency={lease.urgency}
        data-within-30-days={isWithinThirtyDays ? 'true' : undefined}
        data-within-90-days="true"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`${location.name} lease expiration warning: ${badgeLabel} (${lease.formattedDate}). Open renewal actions.`}
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-[11px] font-mono tabular-nums font-semibold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 ${badgeToneClasses}`}
      >
        {isWithinThirtyDays ? (
          <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
        ) : (
          <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
        )}
        <span>{badgeLabel}</span>
      </button>

      {open &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label={`${location.name} lease renewal action`}
            data-testid={`lease-warning-popover-${location.id}`}
            style={{ top: coords.top, left: coords.left, width: POPOVER_WIDTH }}
            className="fixed z-50 rounded-lg border border-slate-200 bg-white shadow-lg p-3.5 text-xs text-[#0A1628] space-y-3"
          >
            <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-100">
              <div className="min-w-0">
                <div
                  className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                    isWithinThirtyDays ? 'text-red-700' : 'text-amber-800'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {lease.urgency === 'expired'
                      ? 'Lease Expired — Immediate Action'
                      : isWithinThirtyDays
                        ? 'Urgent Renewal (≤ 30 Days)'
                        : 'Renewal Window (≤ 90 Days)'}
                  </span>
                </div>
                <div className="mt-0.5 font-semibold text-[#0A1628] truncate">{location.name}</div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close lease renewal warning"
                className="p-1 text-slate-400 hover:text-[#0A1628] rounded cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 font-mono tabular-nums text-[11px]">
              <div className="rounded bg-slate-50 border border-slate-200/80 px-2.5 py-1.5">
                <div className="text-[10px] text-slate-500 font-sans">Expiration</div>
                <div className="font-semibold text-[#0A1628] mt-0.5">{lease.formattedDate}</div>
              </div>
              <div className="rounded bg-slate-50 border border-slate-200/80 px-2.5 py-1.5">
                <div className="text-[10px] text-slate-500 font-sans">Countdown</div>
                <div
                  className={`font-semibold mt-0.5 ${
                    isWithinThirtyDays ? 'text-red-700' : 'text-amber-800'
                  }`}
                >
                  {lease.shortLabel}
                </div>
              </div>
            </div>

            {trimmedNotes ? (
              <div
                data-testid={`lease-warning-notes-${location.id}`}
                className="rounded bg-[#F8FAFC] border border-slate-200/90 px-2.5 py-2 space-y-0.5"
              >
                <div className="text-[10px] font-semibold text-slate-500">
                  Landlord &amp; Renewal Terms
                </div>
                <p className="text-[11px] leading-relaxed text-[#0A1628] whitespace-pre-line line-clamp-4">
                  {trimmedNotes}
                </p>
              </div>
            ) : (
              <p className="text-[11px] leading-relaxed text-slate-600">
                Current rent{' '}
                <span className="font-mono tabular-nums font-semibold text-[#0A1628]">
                  {formatUsd(location.monthlyRent)}/mo
                </span>
                . SBA 7(a) lenders and exit buyers require ≥10 years remaining lease + option
                control; log landlord contact &amp; notice terms before the window lapses.
              </p>
            )}

            <div className="flex flex-col gap-1.5 pt-1">
              <button
                type="button"
                data-testid={`lease-warning-update-${location.id}`}
                onClick={() => {
                  setOpen(false);
                  onEditLease(location);
                }}
                className="w-full min-h-[34px] inline-flex items-center justify-center gap-1.5 rounded-md bg-[#0A1628] hover:bg-[#132542] text-white text-xs font-semibold px-3 py-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Pencil className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                <span>{trimmedNotes ? 'Edit Lease & Notes' : 'Update Lease & Add Notes'}</span>
              </button>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleCopyRenewalSummary()}
                  className="min-h-[32px] inline-flex items-center justify-center gap-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-[#0A1628] px-2 py-1 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {copiedNotice ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-600 shrink-0" aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3 text-slate-500 shrink-0" aria-hidden="true" />
                      <span>Copy Brief</span>
                    </>
                  )}
                </button>

                {onSelectRenewalFilter && (
                  <button
                    type="button"
                    data-testid={`lease-warning-filter-${location.id}`}
                    onClick={() => {
                      onSelectRenewalFilter(isRecommendedFilterActive ? 'all' : recommendedFilterWindow);
                      setOpen(false);
                    }}
                    className={`min-h-[32px] inline-flex items-center justify-center gap-1 rounded-md border text-[11px] font-medium px-2 py-1 transition-colors cursor-pointer whitespace-nowrap ${
                      isRecommendedFilterActive
                        ? 'border-[#0A1628] bg-[#0A1628]/10 text-[#0A1628]'
                        : 'border-slate-200 bg-white hover:bg-slate-50 text-[#0A1628]'
                    }`}
                  >
                    <Filter className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>
                      {isRecommendedFilterActive
                        ? 'Show All'
                        : recommendedFilterWindow === '30d'
                          ? 'Filter ≤30d'
                          : 'Filter ≤90d'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
