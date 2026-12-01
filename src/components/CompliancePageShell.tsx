import type { MouseEvent, ReactNode } from 'react';
import {
  OPERATOR_NAME,
  POLICY_EFFECTIVE_DATE,
  SITE_DOMAIN,
  SUPPORT_EMAIL,
} from '../config/brand-constants';
import GlobalPublicFooter from './GlobalPublicFooter';
import PublicMegaMenuHeader from './PublicMegaMenuHeader';

export type ComplianceActivePath =
  | '/privacy'
  | '/tos'
  | '/refund-policy'
  | '/contact';

interface CompliancePageShellProps {
  activePath: ComplianceActivePath;
  eyebrow: string;
  title: string;
  subtitle: string;
  effectiveDate?: string;
  onNavigate: (path: string) => void;
  isAdmin?: boolean;
  userEmail?: string | null;
  children: ReactNode;
}

const COMPLIANCE_TABS: { path: ComplianceActivePath; label: string }[] = [
  { path: '/privacy', label: 'Privacy Policy' },
  { path: '/tos', label: 'Terms of Service' },
  { path: '/refund-policy', label: '30-Day Refund Policy' },
  { path: '/contact', label: 'Contact & Support' },
];

export default function CompliancePageShell({
  activePath,
  eyebrow,
  title,
  subtitle,
  effectiveDate = POLICY_EFFECTIVE_DATE,
  onNavigate,
  isAdmin = false,
  userEmail = null,
  children,
}: CompliancePageShellProps) {
  function handleTabClick(e: MouseEvent<HTMLAnchorElement>, path: string) {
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
    onNavigate(path);
  }

  return (
    <div className="min-h-screen bg-[#07101F] text-slate-100 flex flex-col">
      <PublicMegaMenuHeader
        activePath={activePath}
        onNavigate={onNavigate}
        isAdmin={isAdmin}
        userEmail={userEmail}
      />

      {/* Industrial Dark Compliance Header Band */}
      <section className="bg-[#0A1628] border-b border-[#1E3354]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 pt-10 pb-8 space-y-6">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-400">
              <span className="font-semibold text-[#2BB5B2]">{eyebrow}</span>
              <span aria-hidden="true">·</span>
              <span>Effective {effectiveDate}</span>
              <span aria-hidden="true" className="hidden sm:inline">
                ·
              </span>
              <span className="font-mono text-slate-300">{SITE_DOMAIN}</span>
            </div>

            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white [text-wrap:balance]">
              {title}
            </h1>

            <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-2xl">
              {subtitle}
            </p>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400 pt-1">
              <span>Operator: {OPERATOR_NAME}</span>
              <span aria-hidden="true">·</span>
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="font-mono text-[#C8A661] hover:text-white underline underline-offset-4 transition-colors"
              >
                {SUPPORT_EMAIL}
              </a>
            </div>
          </div>

          {/* Direct Compliance Cross-Navigation */}
          <nav
            aria-label="Compliance and legal pages"
            className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 pt-3 border-t border-white/10"
          >
            {COMPLIANCE_TABS.map((tab) => {
              const isActive = tab.path === activePath;
              return (
                <a
                  key={tab.path}
                  href={tab.path}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={(e) => handleTabClick(e, tab.path)}
                  className={`min-h-[40px] lg:min-h-[34px] px-3 sm:px-3.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center justify-center sm:justify-start transition-colors ${
                    isActive
                      ? 'bg-[#C8A661] text-[#0A1628]'
                      : 'bg-white/5 sm:bg-transparent text-slate-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {tab.label}
                </a>
              );
            })}
          </nav>
        </div>
      </section>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-10 sm:py-12">
        {children}
      </main>

      <GlobalPublicFooter onNavigate={onNavigate} />
    </div>
  );
}
