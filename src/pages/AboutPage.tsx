import { ArrowRight, BookOpen, Building2, Quote, ShieldCheck } from 'lucide-react';
import Header from '../components/Header';
import GlobalPublicFooter from '../components/GlobalPublicFooter';
import heroLaundryPhoto from '../assets/images/hero_modern_laundromat_1795800244776.webp';
import {
  FOUNDER_GENERATIONS,
  FOUNDER_SPOTLIGHT,
  LARRY_LARSEN_ENDORSEMENT,
} from '../config/brand-constants';

interface AboutPageProps {
  onNavigate: (path: string) => void;
  isAdmin?: boolean;
  userEmail?: string | null;
}

export default function AboutPage({
  onNavigate,
  isAdmin = false,
  userEmail = null,
}: AboutPageProps) {
  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col">
      <Header
        activePath="/about"
        onNavigate={onNavigate}
        isAdmin={isAdmin}
        userEmail={userEmail}
      />

      <main className="flex-1">
        {/* Three Generations Hero & Timeline */}
        <section
          id="operator-authority"
          aria-labelledby="about-three-generations-heading"
          className="bg-white border-b border-slate-200"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-12">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-7 space-y-3">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#C8A661]">
                  <Building2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>About WashBizHub &amp; Grand Stage Exits</span>
                </div>
                <h1
                  id="about-three-generations-heading"
                  className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#0A1628] leading-[1.12] text-balance"
                >
                  Three generations on the laundromat floor
                </h1>
                <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                  WashBizHub puts three generations of real laundromat ownership, bare-concrete
                  buildouts, hands-on equipment rebuilds, and institutional underwriting directly in
                  your hands, endorsed by Laundromat Larry Larsen. When you are ready to buy or
                  sell, Nick works the deal personally as an independently contracted broker with
                  Grand Stage Exits.
                </p>
              </div>
              <div className="lg:col-span-5">
                <figure className="rounded-lg border border-slate-200 bg-[#F8FAFC] overflow-hidden shadow-sm">
                  <div className="aspect-[16/10] w-full overflow-hidden bg-slate-100">
                    <img
                      src={heroLaundryPhoto}
                      alt="Modern high-spin commercial laundromat interior evaluated with CLEANBI"
                      width={1440}
                      height={900}
                      loading="eager"
                      decoding="async"
                      className="w-full h-full object-cover object-center"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                  <figcaption className="px-4 py-2.5 bg-white border-t border-slate-200 text-xs text-slate-600 flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#0A1628]">Operator-Grade Floor Standard</span>
                    <span className="text-slate-500">High-spin extraction · Verified TPD</span>
                  </figcaption>
                </figure>
              </div>
            </div>

            {/* Three Generations Sequence */}
            <ol
              data-testid="founder-generations"
              className="grid grid-cols-1 md:grid-cols-3 gap-y-8 md:gap-x-10 border-t border-slate-200"
            >
              {FOUNDER_GENERATIONS.map((founder, idx) => {
                const isCurrent = idx === FOUNDER_GENERATIONS.length - 1;
                return (
                  <li key={founder.name} className="relative pt-7 space-y-1.5">
                    <span
                      aria-hidden="true"
                      className={`absolute -top-[5px] left-0 h-[9px] w-[9px] rounded-full ${
                        isCurrent ? 'bg-[#C8A661]' : 'bg-slate-300'
                      }`}
                    />
                    <div className="text-xs font-medium text-slate-500">{founder.generation}</div>
                    <h2 className="text-lg font-bold text-[#0A1628]">{founder.name}</h2>
                    <div className="text-sm font-medium text-[#1D3461]">{founder.role}</div>
                    <p className="text-sm text-slate-600 leading-relaxed pt-1">{founder.summary}</p>
                  </li>
                );
              })}
            </ol>

            {/* Laundromat Larry Larsen Endorsement */}
            <blockquote className="rounded-xl border border-[#C8A661]/40 bg-[#FBF9F4] p-6 sm:p-8 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#9E7C38]">
                <Quote className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Industry Endorsement</span>
              </div>
              <p className="text-base sm:text-lg font-semibold text-[#0A1628] leading-relaxed">
                &ldquo;{LARRY_LARSEN_ENDORSEMENT.quote}&rdquo;
              </p>
              <footer className="text-xs sm:text-sm text-slate-600 font-medium">
                — <strong className="text-[#0A1628]">{LARRY_LARSEN_ENDORSEMENT.author}</strong>,{' '}
                {LARRY_LARSEN_ENDORSEMENT.attribution}
              </footer>
            </blockquote>

            {/* Working with Nick & Grand Stage Exits Bio */}
            <article
              data-testid="founder-spotlight-nicholas-kremers"
              className="rounded-xl bg-[#0A1628] text-white p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12"
            >
              <div className="lg:col-span-5 space-y-4">
                <div className="text-xs font-semibold text-[#C8A661]">
                  {FOUNDER_SPOTLIGHT.eyebrow}
                </div>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                  Work the deal with Nick
                </h2>
                <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
                  {FOUNDER_SPOTLIGHT.summary}
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => onNavigate('/sell')}
                    className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer"
                  >
                    <span>Request a store valuation</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('/broker')}
                    className="min-h-[44px] px-4 py-2.5 rounded-lg text-slate-200 hover:text-white text-sm font-semibold underline decoration-slate-600 underline-offset-4 hover:decoration-[#C8A661] whitespace-nowrap transition-colors cursor-pointer"
                  >
                    How the Grand Stage Exits side works
                  </button>
                </div>
              </div>
              <dl className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-x-8">
                {FOUNDER_SPOTLIGHT.credentials.map((cred) => (
                  <div key={cred.label} className="border-t border-slate-700/70 py-4 space-y-1">
                    <dt className="text-sm font-semibold text-[#E2C98F]">{cred.label}</dt>
                    <dd className="text-sm text-slate-300 leading-relaxed">{cred.detail}</dd>
                  </div>
                ))}
              </dl>
            </article>

            {/* Quick Links to Doctrine, Brokerage Intake & Contact */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <button
                type="button"
                onClick={() => onNavigate('/doctrine')}
                className="rounded-xl border border-slate-200 bg-[#F8FAFC] hover:border-[#0A1628] p-5 text-left space-y-1.5 transition-colors cursor-pointer"
              >
                <BookOpen className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                <div className="text-sm font-extrabold text-[#0A1628]">The Laundromat Doctrine</div>
                <p className="text-xs text-slate-600">
                  Explore the 25-chapter field manual, CLEANBI rubric, and 12 Commandments.
                </p>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/sell')}
                className="rounded-xl border border-slate-200 bg-[#F8FAFC] hover:border-[#0A1628] p-5 text-left space-y-1.5 transition-colors cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 text-[#1B7A78]" aria-hidden="true" />
                <div className="text-sm font-extrabold text-[#0A1628]">
                  Confidential Seller Intake
                </div>
                <p className="text-xs text-slate-600">
                  Value your store and submit a confidential exit inquiry with Grand Stage Exits.
                </p>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/contact')}
                className="rounded-xl border border-slate-200 bg-[#F8FAFC] hover:border-[#0A1628] p-5 text-left space-y-1.5 transition-colors cursor-pointer"
              >
                <ArrowRight className="w-4 h-4 text-[#1B365D]" aria-hidden="true" />
                <div className="text-sm font-extrabold text-[#0A1628]">Contact &amp; Advisory Desk</div>
                <p className="text-xs text-slate-600">
                  Reach the WashBizHub team for institutional licensing, sponsorships, or advisory.
                </p>
              </button>
            </div>
          </div>
        </section>
      </main>

      <GlobalPublicFooter onNavigate={onNavigate} />
    </div>
  );
}
