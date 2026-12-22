import { useState, type ComponentType } from 'react';
import {
  Activity,
  ArrowRight,
  Calculator,
  ClipboardCheck,
  LineChart,
  Wrench,
} from 'lucide-react';

interface ThreeDoorSelectorBandProps {
  onNavigate: (path: string) => void;
}

type IconType = ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;

interface DoorAction {
  label: string;
  path: string;
  icon?: IconType;
}

interface Door {
  id: 'buy' | 'sell' | 'run' | 'fix';
  tabLabel: string;
  who: string;
  title: string;
  promise: string;
  bullets: string[];
  icon: IconType;
  primary: DoorAction;
  secondary: DoorAction;
}

/**
 * Four plain-English operator role paths collapsed into a clean tabbed switcher
 * with one primary and one secondary CTA per tab.
 */
const DOORS: readonly Door[] = [
  {
    id: 'sell',
    tabLabel: 'Selling',
    who: "I'm selling",
    title: "What's my laundromat worth?",
    promise:
      'Get a bank-ready value range and the fixes that raise it. When you are ready, review your exit options confidentially with Nick at Grand Stage Exits.',
    bullets: [
      'As-is value and after-fixes value, side by side',
      'The few moves that add the most to your exit price',
      'Confidential, no obligation, no listing pressure',
    ],
    icon: LineChart,
    primary: { label: 'Value My Store', path: '/laundromat-valuation-calculator', icon: LineChart },
    secondary: { label: 'Review exit options confidentially', path: '/sell-your-laundromat' },
  },
  {
    id: 'buy',
    tabLabel: 'Buying',
    who: "I'm buying",
    title: 'Is this laundromat a good deal?',
    promise:
      'Grade the location, check the lease and water bills, and see if a bank will actually finance it before you sign an LOI.',
    bullets: [
      'Free A to C location grade in 30 seconds',
      'Rent and utility red flags caught early',
      'Verify SBA 7(a) 1.25x DSCR bankability at the asking price',
    ],
    icon: Calculator,
    primary: { label: 'Check a Deal', path: '/due-diligence', icon: ClipboardCheck },
    secondary: { label: 'Open Deal Analyzer', path: '/deal-analyzer' },
  },
  {
    id: 'run',
    tabLabel: 'Operating',
    who: 'I own a store',
    title: 'Where is my store leaking money?',
    promise:
      'Scan utility bills, compare against top-quartile stores, and find the profit levers worth pulling this month.',
    bullets: [
      'Water and utility bill checker against UPG benchmarks',
      'Wash-dry-fold and delivery break-evens',
      'Revenue per square foot vs. top-quartile stores',
    ],
    icon: Activity,
    primary: { label: 'Open Store Command', path: '/store-command' },
    secondary: { label: 'Audit water & utility bills', path: '/utility-bill-scanner' },
  },
  {
    id: 'fix',
    tabLabel: 'Repairing',
    who: 'A machine is down',
    title: 'What does this error code mean?',
    promise:
      'Look up 2,000+ fault codes across 15 commercial brands, get the likely fix in plain English, and compare repair vs. replacement ROI.',
    bullets: [
      'Speed Queen, Dexter, Huebsch, ADC, Wascomat, and more',
      'Snap a photo of the display or describe the symptom',
      'Fix or replace? Clear 25% / 50% FMV cutoff',
    ],
    icon: Wrench,
    primary: { label: 'Look Up a Code', path: '/error-codes', icon: Wrench },
    secondary: { label: 'Shop OEM parts & tech kits', path: '/store' },
  },
];

export default function ThreeDoorSelectorBand({ onNavigate }: ThreeDoorSelectorBandProps) {
  const [activeDoorId, setActiveDoorId] = useState<Door['id']>('sell');
  const activeDoor = DOORS.find((d) => d.id === activeDoorId) ?? DOORS[0];
  const ActiveIcon = activeDoor.icon;
  const PrimaryIcon = activeDoor.primary.icon;

  return (
    <section
      aria-labelledby="four-doors-heading"
      data-testid="three-door-architecture-band"
      className="bg-white border-y border-slate-200"
    >
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="max-w-2xl space-y-1.5">
            <h2
              id="four-doors-heading"
              className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0A1628] text-balance"
            >
              Buying, selling, operating, or repairing. Pick your path.
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Every tool runs on the same published SBA rules and field-tested benchmarks codified in{' '}
              <button
                type="button"
                onClick={() => onNavigate('/doctrine')}
                className="font-semibold text-[#1B365D] hover:text-[#1B7A78] underline decoration-slate-300 hover:decoration-[#1B7A78] underline-offset-4 cursor-pointer"
              >
                <em>The Laundromat Doctrine</em>
              </button>
              .
            </p>
          </div>

          {/* Clean 4-Role Tab Switcher */}
          <div
            role="tablist"
            aria-label="Operator workflow paths"
            className="inline-flex flex-wrap items-center p-1 rounded-xl bg-[#0A1628] border border-slate-800 gap-1 self-start md:self-auto"
          >
            {DOORS.map((door) => {
              const Icon = door.icon;
              const selected = door.id === activeDoor.id;
              return (
                <button
                  key={door.id}
                  id={`role-tab-${door.id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`role-panel-${door.id}`}
                  data-testid={`door-tab-${door.id}`}
                  onClick={() => setActiveDoorId(door.id)}
                  className={`min-h-[38px] px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    selected
                      ? 'bg-[#C8A661] text-[#0A1628] shadow-xs'
                      : 'text-slate-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{door.tabLabel}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Single Focused Role Panel (1 Primary CTA + 1 Secondary CTA) */}
        <article
          id={`role-panel-${activeDoor.id}`}
          role="tabpanel"
          aria-labelledby={`role-tab-${activeDoor.id}`}
          data-testid={`door-${activeDoor.id}`}
          className="rounded-2xl bg-[#0A1628] text-white border border-[#C8A661]/35 p-6 sm:p-8 shadow-[0_18px_40px_-24px_rgba(10,22,40,0.65)]"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center">
            <div className="lg:col-span-7 space-y-3.5">
              <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#E5C989] font-semibold">
                <ActiveIcon className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                <span>{activeDoor.who}</span>
              </div>
              <h3 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white text-balance">
                {activeDoor.title}
              </h3>
              <p className="text-sm text-slate-300 leading-relaxed max-w-xl">
                {activeDoor.promise}
              </p>
              <ul className="space-y-2 pt-1">
                {activeDoor.bullets.map((bullet) => (
                  <li key={bullet} className="flex items-start gap-2.5 text-sm text-slate-200">
                    <span
                      aria-hidden="true"
                      className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#C8A661]"
                    />
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="lg:col-span-5 flex flex-col items-stretch sm:items-start lg:items-stretch gap-3 lg:border-l lg:border-slate-800 lg:pl-8">
              <button
                type="button"
                onClick={() => onNavigate(activeDoor.primary.path)}
                className="w-full min-h-[46px] px-5 py-3 rounded-xl bg-[#C8A661] hover:bg-[#D9B977] text-[#0A1628] text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#C8A661] focus-visible:ring-offset-[#0A1628]"
              >
                {PrimaryIcon && <PrimaryIcon className="w-4 h-4 shrink-0" aria-hidden="true" />}
                <span>{activeDoor.primary.label}</span>
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate(activeDoor.secondary.path)}
                className="w-full py-2 text-xs font-medium text-slate-300 hover:text-[#E5C989] inline-flex items-center justify-center gap-1.5 underline decoration-slate-600 hover:decoration-[#E5C989] underline-offset-4 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] rounded"
              >
                <span>{activeDoor.secondary.label}</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              </button>
            </div>
          </div>
        </article>
      </div>
    </section>
  );
}
