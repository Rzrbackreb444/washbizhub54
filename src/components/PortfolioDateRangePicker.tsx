import { Calendar } from 'lucide-react';
import type { PortfolioDateRange } from '../engines/portfolio-analytics';

export const PORTFOLIO_DATE_RANGE_OPTIONS: ReadonlyArray<{
  id: PortfolioDateRange;
  label: string;
}> = [
  { id: '6m', label: 'Last 6 Months' },
  { id: 'ytd', label: 'Year-to-Date' },
  { id: 'all', label: 'All Time' },
];

export interface PortfolioDateRangePickerProps {
  value: PortfolioDateRange;
  onChange: (nextRange: PortfolioDateRange) => void;
  ariaLabel?: string;
}

export default function PortfolioDateRangePicker({
  value,
  onChange,
  ariaLabel = 'Portfolio analytics date range',
}: PortfolioDateRangePickerProps) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      data-testid="portfolio-date-range-picker"
      className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-md max-w-full overflow-x-auto"
    >
      <span
        className="pl-2 pr-1.5 text-slate-400 hidden sm:inline-flex items-center shrink-0"
        aria-hidden="true"
      >
        <Calendar className="w-3.5 h-3.5" />
      </span>
      {PORTFOLIO_DATE_RANGE_OPTIONS.map((option) => {
        const selected = value === option.id;
        return (
          <button
            key={option.id}
            type="button"
            role="tab"
            aria-selected={selected}
            data-testid={`portfolio-range-${option.id}`}
            onClick={() => onChange(option.id)}
            className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 ${
              selected
                ? 'bg-white text-[#0A1628] shadow-xs'
                : 'text-slate-600 hover:text-[#0A1628]'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
