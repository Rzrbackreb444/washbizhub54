import type { MouseEvent } from 'react';
import {
  BRAND_NAME,
  LEGAL_COPY,
  LOGO_ASSETS,
  OPERATOR_NAME,
  SITE_DOMAIN,
  SUPPORT_EMAIL,
  VERIFIED_METRICS,
} from '../config/brand-constants';
import { BROKER_DISCLOSURE_FULL, GSE_CONTACT, GSE_CRM_INTAKE_URL } from '../config/grand-stage-exits';
import PWAInstallButton from './PWAInstallButton';

interface GlobalPublicFooterProps {
  onNavigate: (path: string) => void;
  /** Adds bottom clearance on pages that render a fixed mobile CTA bar (e.g. Homepage). */
  extraBottomPaddingMobile?: boolean;
  /** Suppresses the mapped-stores stat line on pages that already mention it once (e.g. Homepage). */
  hideMappedStoresStat?: boolean;
}

const PLATFORM_LINKS = [
  { label: 'CLEANBI™ Grade', href: '/' },
  { label: 'Due Diligence Auditor', href: '/due-diligence' },
  { label: 'Deal Simulator Pro', href: '/deal-analyzer' },
  { label: 'Store Command Center', href: '/store-command' },
  { label: 'Utility & Water Verifier', href: '/utility-bill-scanner' },
  { label: 'Service Guy AI & Codes', href: '/error-codes' },
  { label: 'Machine Scanner & FMV', href: '/machine-scanner' },
  { label: 'The Laundromat Doctrine', href: '/doctrine' },
  { label: 'Equipment Retool Builder', href: '/equipment' },
  { label: 'Operator Superstore', href: '/superstore' },
  { label: 'Templates & Workbooks', href: '/templates' },
  { label: 'Valuation Calculator', href: '/laundromat-valuation-calculator' },
  { label: 'Buildout Calculator', href: '/laundromat-buildout-calculator' },
  { label: 'SBA Funding Desk', href: '/funding' },
  { label: 'Advertise / FB Sponsors', href: '/advertise' },
  { label: 'Pricing', href: '/pricing' },
  { label: 'Laundromats for Sale', href: '/marketplace' },
  { label: 'Buy a Laundromat', href: '/buy' },
  { label: 'Sell Your Laundromat', href: '/sell-your-laundromat' },
  { label: 'About WashBizHub', href: '/about' },
  { label: 'U.S. Markets', href: '/markets' },
  { label: 'Insights & Guides', href: '/insights' },
  { label: 'Grand Stage Exits', href: '/broker' },
  { label: "What's Your Business Worth?", href: '/business-valuation' },
] as const;

const TOP_METRO_LINKS = [
  { label: 'Los Angeles, CA', href: '/markets/los-angeles-ca' },
  { label: 'New York, NY', href: '/markets/new-york-ny' },
  { label: 'Chicago, IL', href: '/markets/chicago-il' },
  { label: 'Houston, TX', href: '/markets/houston-tx' },
  { label: 'Dallas–Fort Worth, TX', href: '/markets/dallas-fort-worth-tx' },
  { label: 'Miami, FL', href: '/markets/miami-fl' },
] as const;

const COMPLIANCE_LINKS = [
  { label: 'About & Lineage', href: '/about' },
  { label: 'Privacy Policy', href: '/privacy' },
  { label: 'Terms of Service', href: '/tos' },
  { label: '30-Day Refund Policy', href: '/refund-policy' },
  { label: 'Contact & Support', href: '/contact' },
] as const;

export default function GlobalPublicFooter({
  onNavigate,
  extraBottomPaddingMobile = false,
  hideMappedStoresStat = false,
}: GlobalPublicFooterProps) {
  function handleSpaLinkClick(e: MouseEvent<HTMLAnchorElement>, href: string) {
    if (
      e.defaultPrevented ||
      e.button !== 0 ||
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey
    ) {
      return;
    }
    e.preventDefault();
    onNavigate(href);
  }

  return (
    <footer
      aria-label="Site footer"
      className={`bg-[#0A1628] text-slate-300 border-t border-[#1E3354] ${
        extraBottomPaddingMobile ? 'pb-20 md:pb-0' : ''
      }`}
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 space-y-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          {/* Operator & Brand Identity */}
          <div className="lg:col-span-4 space-y-4">
            <a
              href="/"
              onClick={(e) => handleSpaLinkClick(e, '/')}
              aria-label={`${BRAND_NAME} Home`}
              className="inline-flex items-center bg-white rounded-lg px-3.5 py-2 shadow-sm hover:ring-2 hover:ring-[#C8A661] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661]"
            >
              <img
                src={LOGO_ASSETS.horizontal}
                alt="WashBizHub — Strategy, Funding, Growth"
                width={640}
                height={179}
                loading="lazy"
                decoding="async"
                className="h-12 sm:h-14 w-auto object-contain"
              />
            </a>
            <p className="text-xs text-slate-400 leading-relaxed max-w-sm">
              Laundromat underwriting, CLEANBI™ location intelligence, and SBA deal modeling. Independently owned by {OPERATOR_NAME} ({SITE_DOMAIN}).
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-400">
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="min-h-[44px] md:min-h-0 inline-flex items-center font-mono text-[#2BB5B2] hover:text-white underline underline-offset-4 transition-colors"
              >
                {SUPPORT_EMAIL}
              </a>
              {!hideMappedStoresStat && (
                <>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span className="tabular-nums">{VERIFIED_METRICS.laundromatsMapped} laundromats mapped</span>
                </>
              )}
            </div>

            {/* Grand Stage Exits Brokerage Desk Contact Block */}
            <div className="rounded-lg bg-[#0F1E36] border border-[#C8A661]/35 p-3.5 space-y-2 max-w-md">
              <div className="text-[11px] font-bold text-[#E5C989] leading-snug">
                {GSE_CONTACT.brokerName} · {GSE_CONTACT.brokerRoleLine}
              </div>
              <div className="text-[11px] text-slate-300 font-mono leading-relaxed tabular-nums">
                Grand Stage Exits Desk:{' '}
                <a href={GSE_CONTACT.deskPhoneHref} className="min-h-[44px] md:min-h-0 inline-flex items-center text-white hover:text-[#E5C989]">
                  {GSE_CONTACT.deskPhoneDisplay}
                </a>{' '}
                · {GSE_CONTACT.tagline}
              </div>
              <a
                href={GSE_CRM_INTAKE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] md:min-h-0 inline-flex items-center gap-1 text-[11px] font-bold text-[#C8A661] hover:text-white underline underline-offset-4 transition-colors"
              >
                Start Official Grand Stage Exits Seller Intake →
              </a>
            </div>

            <div className="pt-1">
              <PWAInstallButton variant="footer" />
            </div>
          </div>

          {/* Platform Navigation */}
          <nav aria-label="Platform links" className="lg:col-span-5 space-y-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-200">Platform</div>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-xs">
              {PLATFORM_LINKS.map((item) => (
                <li key={item.href} className="min-w-0">
                  <a
                    href={item.href}
                    onClick={(e) => handleSpaLinkClick(e, item.href)}
                    className="min-h-[34px] md:min-h-[28px] inline-flex items-center text-slate-300 hover:text-white transition-colors leading-snug"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          {/* Compliance & Trust Links */}
          <nav aria-label="Compliance and legal links" className="lg:col-span-3 space-y-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-200">
              Compliance &amp; Trust
            </div>
            <ul className="space-y-1.5 text-xs">
              {COMPLIANCE_LINKS.map((item) => (
                <li key={item.href}>
                  <a
                    href={item.href}
                    onClick={(e) => handleSpaLinkClick(e, item.href)}
                    className="min-h-[34px] md:min-h-[28px] inline-flex items-center text-slate-300 hover:text-[#C8A661] transition-colors leading-snug"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
              <li>
                <a
                  href="/rss.xml"
                  className="min-h-[34px] md:min-h-[28px] inline-flex items-center text-slate-300 hover:text-[#C8A661] transition-colors leading-snug"
                >
                  RSS Feed (.xml)
                </a>
              </li>
            </ul>
          </nav>
        </div>

        {/* High-Intent Regional Market Cross-Links */}
        <nav
          aria-label="Popular U.S. laundromat markets"
          className="pt-6 border-t border-[#1E3354]/80 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs"
        >
          <span className="font-mono uppercase tracking-wider text-[11px] text-[#C8A661] font-semibold">
            Top Markets:
          </span>
          {TOP_METRO_LINKS.map((metro) => (
            <a
              key={metro.href}
              href={metro.href}
              onClick={(e) => handleSpaLinkClick(e, metro.href)}
              className="min-h-[44px] md:min-h-0 inline-flex items-center text-slate-300 hover:text-white transition-colors"
            >
              {metro.label}
            </a>
          ))}
          <a
            href="/markets"
            onClick={(e) => handleSpaLinkClick(e, '/markets')}
            className="min-h-[44px] md:min-h-0 inline-flex items-center text-[#2BB5B2] hover:text-white font-semibold transition-colors"
          >
            All U.S. Markets →
          </a>
        </nav>

        <div className="pt-6 border-t border-[#1E3354] space-y-2.5 text-xs text-slate-400">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <p className="font-medium text-slate-300">{LEGAL_COPY.trademarkFooter}</p>
            <p className="text-slate-400">
              30-day no-questions-asked money-back guarantee · Payments secured by Stripe
            </p>
          </div>
          <p className="leading-relaxed text-slate-400">{LEGAL_COPY.notFinancialAdvice}</p>
          <p data-testid="broker-disclosure" className="leading-relaxed text-slate-400">
            <span className="font-semibold text-slate-300">Broker disclosure:</span> {BROKER_DISCLOSURE_FULL}
          </p>
        </div>
      </div>
    </footer>
  );
}
