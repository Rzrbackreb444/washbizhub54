import { Filter, X } from 'lucide-react';
import {
  LOCATION_STATUS_LEGEND_ITEMS,
  type LocationStatusFilter,
} from '../engines/portfolio-batch';
import type { LocationStatus } from '../types/washbiz';

const STATUS_BADGE_STYLES: Record<
  LocationStatus,
  { badge: string; dot: string; label: string }
> = {
  active: {
    badge: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dot: 'bg-[#047857]',
    label: 'Active',
  },
  setup: {
    badge: 'bg-slate-100 text-[#0A1628] border-slate-300',
    dot: 'bg-[#0A1628] ring-1 ring-[#C8A661]',
    label: 'In Setup',
  },
  maintenance: {
    badge: 'bg-amber-50 text-amber-900 border-amber-200',
    dot: 'bg-[#B45309]',
    label: 'Maintenance',
  },
};

export function LocationStatusBadge({ status }: { status: LocationStatus }) {
  const style = STATUS_BADGE_STYLES[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-xs font-semibold whitespace-nowrap ${style.badge}`}
    >
      <span className={`w-2 h-2 rounded-full shrink-0 ${style.dot}`} aria-hidden="true" />
      <span>{style.label}</span>
    </span>
  );
}

interface LocationStatusLegendProps {
  activeFilter: LocationStatusFilter;
  statusCounts: Record<LocationStatus, number>;
  totalCount: number;
  onToggleStatus: (status: LocationStatus) => void;
  onResetFilter: () => void;
}

export default function LocationStatusLegend({
  activeFilter,
  statusCounts,
  totalCount,
  onToggleStatus,
  onResetFilter,
}: LocationStatusLegendProps) {
  return (
    <div
      role="region"
      aria-label="Store status badge legend and filter"
      data-testid="location-status-legend"
      className="border border-slate-200 rounded-lg bg-[#F8FAFC] p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <Filter className="w-3.5 h-3.5 text-[#2BB5B2] shrink-0" aria-hidden="true" />
          <span className="font-semibold text-[#0A1628]">Status Legend</span>
          <span className="hidden sm:inline text-slate-500">
            — Click any status below to filter the locations table
          </span>
        </div>

        {activeFilter !== 'all' && (
          <button
            type="button"
            data-testid="location-status-filter-reset"
            onClick={onResetFilter}
            className="min-h-[30px] px-2.5 py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-[#0A1628] inline-flex items-center gap-1 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661]"
          >
            <X className="w-3 h-3 text-slate-500" aria-hidden="true" />
            <span>Show All ({totalCount})</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
        {LOCATION_STATUS_LEGEND_ITEMS.map((item) => {
          const isSelected = activeFilter === item.status;
          const isDimmed = activeFilter !== 'all' && !isSelected;
          const count = statusCounts[item.status] ?? 0;

          return (
            <button
              key={item.status}
              type="button"
              data-testid={`status-legend-${item.status}`}
              aria-pressed={isSelected}
              onClick={() => onToggleStatus(item.status)}
              className={`text-left p-3 rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] ${
                isSelected
                  ? 'border-[#0A1628] bg-white ring-1 ring-[#0A1628]/20'
                  : isDimmed
                    ? 'border-slate-200 bg-white/70 opacity-75 hover:opacity-100 hover:border-slate-300'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <LocationStatusBadge status={item.status} />
                <div className="flex items-center gap-1.5 shrink-0">
                  {isSelected && (
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-[#0A1628]">
                      Filtered
                    </span>
                  )}
                  <span className="text-xs font-mono font-semibold tabular-nums text-[#0A1628]">
                    {count}
                  </span>
                </div>
              </div>
              <p className="mt-2 text-xs text-slate-600 leading-relaxed">
                {item.description}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
}
