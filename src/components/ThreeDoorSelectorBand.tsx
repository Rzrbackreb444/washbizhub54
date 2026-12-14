import type { ComponentType } from 'react';
import {
  Activity,
  ArrowRight,
  Calculator,
  ClipboardCheck,
  Droplets,
  Handshake,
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
  who: string;
  title: string;
  promise: string;
  bullets: string[];
  icon: IconType;
  primary: DoorAction;
  secondary?: DoorAction;
  featured?: boolean;
}

/**
 * Four plain-English front doors. Every visitor is one of these four people;
 * each door answers their real question in their words, then routes to the right tool.
 */
const DOORS: Door[] = [
  {
    id: 'buy',
    who: "I'm buying",
    title: 'Is this laundromat a good deal?',
    promise:
      'Grade the location, check the lease and water bills, and see if a bank will actually finance it, before you sign anything.',
    bullets: [
      'Free A to C location grade in 30 seconds',
      'Rent and utility red flags caught early',
      'Will an SBA lender say yes at this price?',
    ],
    icon: Calculator,
    primary: { label: 'Check a Deal', path: '/due-diligence', icon: ClipboardCheck },
    secondary: { label: 'Deal Analyzer', path: '/deal-analyzer' },
  },
  {
    id: 'sell',
    who: "I'm selling",
    title: "What's my laundromat worth?",
    promise:
      'Get a bank-ready value range and the fixes that raise it. When you are ready, sell confidentially with Nick at Grand Stage Exits.',
    bullets: [
      'As-is value and after-fixes value, side by side',
      'The few moves that add the most to your price',
      'Confidential, no obligation, no listing pressure',
    ],
    icon: LineChart,
    primary: { label: 'Value My Store', path: '/laundromat-valuation-calculator', icon: LineChart },
    secondary: { label: 'Sell Confidentially', path: '/sell-your-laundromat', icon: Handshake },
    featured: true,
  },
  {
    id: 'run',
    who: 'I own a store',
    title: 'Where is my store leaking money?',
    promise:
      'Scan utility bills, compare against top-quartile stores, and find the profit levers worth pulling this month.',
    bullets: [
      'Water and utility bill checker',
      'Wash-dry-fold and delivery break-evens',
      'Revenue per square foot vs. top stores',
    ],
    icon: Activity,
    primary: { label: 'Store Command', path: '/store-command' },
    secondary: { label: 'Utility Verifier', path: '/utility-bill-scanner', icon: Droplets },
  },
  {
    id: 'fix',
    who: 'A machine is down',
    title: 'What does this error code mean?',
    promise:
      'Look up 2,000+ fault codes across 15 commercial brands, get the likely fix in plain English, and find the right part.',
    bullets: [
      'Speed Queen, Dexter, Huebsch, ADC, Wascomat and more',
      'Snap a photo of the display or describe the problem',
      'Repair or replace? Get a straight answer',
    ],
    icon: Wrench,
    primary: { label: 'Look Up a Code', path: '/error-codes', icon: Wrench },
  },
];

export default function ThreeDoorSelectorBand({ onNavigate }: ThreeDoorSelectorBandProps) {
  return (
    <section
      aria-labelledby="four-doors-heading"
      data-testid="three-door-architecture-band"
      className="bg-white border-y border-slate-200"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-8">
        <div className="max-w-2xl space-y-2">
          <div className="text-xs font-semibold uppercase tracking-[0.14em] text-[#1B7A78]">
            Start where you are
          </div>
          <h2
            id="four-doors-heading"
            className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#0A1628] text-balance"
          >
            Buying, selling, running or fixing. One place for all of it.
          </h2>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            Every tool runs on the same rules three generations of our family used to buy, build
            and sell real stores, written down in <em>The Laundromat Doctrine</em>.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-5">
          {DOORS.map((door) => {
            const Icon = door.icon;
            const PrimaryIcon = door.primary.icon;
            const SecondaryIcon = door.secondary?.icon;
            return (
              <article
                key={door.id}
                data-testid={`door-${door.id}`}
                className={`group relative rounded-xl p-6 flex flex-col justify-between gap-6 transition-all duration-200 hover:-translate-y-0.5 ${
                  door.featured
                    ? 'bg-[#0A1628] text-white border border-[#C8A661]/60 shadow-[0_12px_40px_-12px_rgba(10,22,40,0.55)]'
                    : 'bg-[#F8FAFC] border border-slate-200 hover:border-slate-300 hover:shadow-md'
                }`}
              >
                {door.featured && (
                  <span className="absolute -top-3 left-6 rounded-full bg-[#C8A661] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#0A1628]">
                    Most asked
                  </span>
                )}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-xs font-bold uppercase tracking-[0.12em] ${
                        door.featured ? 'text-[#E5C989]' : 'text-[#1B7A78]'
                      }`}
                    >
                      {door.who}
                    </span>
                    <span
                      className={`inline-flex h-9 w-9 items-center justify-center rounded-lg ${
                        door.featured ? 'bg-white/10' : 'bg-white border border-slate-200'
                      }`}
                    >
                      <Icon
                        className={`w-5 h-5 ${door.featured ? 'text-[#E5C989]' : 'text-[#0A1628]'}`}
                        aria-hidden="true"
                      />
                    </span>
                  </div>
                  <h3
                    className={`text-xl font-extrabold leading-snug text-balance ${
                      door.featured ? 'text-white' : 'text-[#0A1628]'
                    }`}
                  >
                    {door.title}
                  </h3>
                  <p
                    className={`text-sm leading-relaxed ${
                      door.featured ? 'text-slate-300' : 'text-slate-600'
                    }`}
                  >
                    {door.promise}
                  </p>
                  <ul className="space-y-2 pt-1">
                    {door.bullets.map((bullet) => (
                      <li
                        key={bullet}
                        className={`flex gap-2 text-sm ${
                          door.featured ? 'text-slate-200' : 'text-slate-700'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`mt-2 h-1.5 w-1.5 shrink-0 rounded-full ${
                            door.featured ? 'bg-[#C8A661]' : 'bg-[#1B7A78]'
                          }`}
                        />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate(door.primary.path)}
                    className={`w-full min-h-[44px] px-4 py-2.5 rounded-lg text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#C8A661] ${
                      door.featured
                        ? 'bg-[#C8A661] hover:bg-[#D9B977] text-[#0A1628] focus-visible:ring-offset-[#0A1628]'
                        : 'bg-[#0A1628] hover:bg-[#142746] text-white'
                    }`}
                  >
                    {PrimaryIcon && <PrimaryIcon className="w-4 h-4" aria-hidden="true" />}
                    <span>{door.primary.label}</span>
                    <ArrowRight
                      className="w-4 h-4 transition-transform group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </button>
                  {door.secondary && (
                    <button
                      type="button"
                      onClick={() => onNavigate(door.secondary!.path)}
                      className={`w-full min-h-[44px] px-4 py-2.5 rounded-lg text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] ${
                        door.featured
                          ? 'border border-white/25 text-white hover:bg-white/10'
                          : 'border border-slate-300 bg-white text-[#0A1628] hover:bg-slate-50'
                      }`}
                    >
                      {SecondaryIcon && <SecondaryIcon className="w-4 h-4" aria-hidden="true" />}
                      <span>{door.secondary.label}</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
