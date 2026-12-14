import { ArrowRight, Droplets, Sliders } from 'lucide-react';
import Header from '../components/Header';
import GlobalPublicFooter from '../components/GlobalPublicFooter';
import SeoHead from '../components/SeoHead';
import { SEO_METADATA } from '../config/seoMetadata';
import { buildUtilityBillScannerJsonLd } from '../lib/seo-schemas';
import UtilityBillVerifierWidget from '../components/UtilityBillVerifierWidget';

interface UtilityBillScannerPageProps {
  onNavigate: (path: string) => void;
  userEmail?: string | null;
  isAdmin?: boolean;
}

export default function UtilityBillScannerPage({
  onNavigate,
  userEmail = null,
  isAdmin = false,
}: UtilityBillScannerPageProps) {
  return (
    <div className="min-h-screen bg-[#F6F8FA] text-[#0A1628] flex flex-col">
      <SeoHead
        title={SEO_METADATA.utilityBillScanner.title}
        description={SEO_METADATA.utilityBillScanner.description}
        canonicalPath={SEO_METADATA.utilityBillScanner.canonicalPath}
        jsonLd={buildUtilityBillScannerJsonLd(SEO_METADATA.utilityBillScanner.description)}
      />
      <Header
        activePath="/utility-bill-scanner"
        onNavigate={onNavigate}
        isAdmin={isAdmin}
        userEmail={userEmail}
      />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
        <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 pb-6">
          <div className="space-y-2 max-w-3xl">
            <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#1B7A78] font-bold">
              <Droplets className="w-4 h-4" aria-hidden="true" />
              <span>Unified Forensic Utility &amp; Water-Bill Verifier</span>
            </div>
            <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-[#0A1628]">
              Utility &amp; Water-Bill Verifier
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              The water meter never lies. Upload municipal water, electric, or gas invoices — or enter meter readings directly — to compute cost per load, Utilities as % of Gross (UPG), leak anomalies, and water-implied revenue before syncing straight into Due Diligence or Deal Simulator Pro.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/store-command')}
            className="min-h-[42px] px-4 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-[#0A1628] inline-flex items-center gap-2 shrink-0 self-start md:self-auto"
          >
            <Sliders className="w-3.5 h-3.5 text-[#1B7A78]" aria-hidden="true" />
            <span>Open Full Store Command Center</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </header>

        <UtilityBillVerifierWidget onNavigate={onNavigate} />
      </main>

      <GlobalPublicFooter onNavigate={onNavigate} />
    </div>
  );
}
