import { useState, type FormEvent } from 'react';
import { useFocusTrap } from '../../lib/useFocusTrap';
import { AlertCircle, CheckCircle2, Loader2, PlusCircle, ShieldCheck, X } from 'lucide-react';
import {
  ARCHETYPE_LABELS,
  sanitizeVideoEmbedUrl,
  type MarketplaceArchetype,
  type MarketplaceListing,
} from '../../engines/marketplace-matching';
import { publishMarketplaceListingAsAdmin } from '../../lib/marketplace-firestore';
import { auth } from '../../lib/firebase';
import fallbackImg from '../../assets/images/marketplace_modern_flagship_1796099168784.webp';

export interface PublishListingModalProps {
  onClose: () => void;
  onPublished: (listing: MarketplaceListing, dealScoutSummary?: string | null) => void;
}

export default function PublishListingModal({
  onClose,
  onPublished,
}: PublishListingModalProps) {
  const [codeName, setCodeName] = useState('');
  const [headline, setHeadline] = useState('');
  const [city, setCity] = useState('');
  const [stateCode, setStateCode] = useState('TX');
  const [archetype, setArchetype] = useState<MarketplaceArchetype>('modernized_high_spin');
  const [askingPrice, setAskingPrice] = useState(650_000);
  const [annualGross, setAnnualGross] = useState(420_000);
  const [annualSde, setAnnualSde] = useState(165_000);
  const [monthlyRent, setMonthlyRent] = useState(5_400);
  const [leaseYearsRemaining, setLeaseYearsRemaining] = useState(12);
  const [washerCount, setWasherCount] = useState(32);
  const [dryerCount, setDryerCount] = useState(28);
  const [sqFt, setSqFt] = useState(3_200);
  const [realEstateIncluded, setRealEstateIncluded] = useState(false);
  const [ndaRequired, setNdaRequired] = useState(true);
  const [sbaEligible, setSbaEligible] = useState(true);
  const [sellerFinancingAvailable, setSellerFinancingAvailable] = useState(false);
  const [summary, setSummary] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  // Confidential Vault fields
  const [exactStreetAddress, setExactStreetAddress] = useState('');
  const [plazaOrParcelName, setPlazaOrParcelName] = useState('');
  const [leaseAbstract, setLeaseAbstract] = useState('');
  const [verifiedPnlSummary, setVerifiedPnlSummary] = useState('');

  const [notifyDealScoutSubscribers, setNotifyDealScoutSubscribers] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (codeName.trim().length < 2 || headline.trim().length < 4) {
      setErrorMsg('Provide a listing code name and headline.');
      return;
    }
    if (!/^[A-Z]{2}$/.test(stateCode.trim().toUpperCase())) {
      setErrorMsg('Enter a valid 2-letter U.S. state code (e.g., TX, FL, OH).');
      return;
    }
    if (exactStreetAddress.trim().length < 5) {
      setErrorMsg('Enter the exact street address for the Confidential Vault.');
      return;
    }
    if (videoUrl.trim() && !sanitizeVideoEmbedUrl(videoUrl.trim())) {
      setErrorMsg('Video URL must be a valid HTTPS YouTube, Vimeo, MP4, or WebM link.');
      return;
    }
    if (photoUrl.trim() && !photoUrl.trim().startsWith('https://')) {
      setErrorMsg('Custom photo URL must start with https:// (or leave blank to use default).');
      return;
    }

    setSubmitting(true);
    const id = `lst_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const cleanState = stateCode.trim().toUpperCase();
    const images = photoUrl.trim() ? [photoUrl.trim()] : [fallbackImg];

    const newListing: MarketplaceListing = {
      id,
      codeName: codeName.trim(),
      headline: headline.trim(),
      city: city.trim(),
      state: cleanState,
      metroArea: `${city.trim()}, ${cleanState}`,
      corridorType: realEstateIncluded ? 'freestanding_pad' : 'suburban_anchor',
      archetype,
      status: 'published',
      featured: true,
      ndaRequired,
      askingPrice,
      annualGross,
      annualSde,
      monthlyRent: realEstateIncluded ? 0 : monthlyRent,
      leaseYearsRemaining: realEstateIncluded ? 0 : leaseYearsRemaining,
      realEstateIncluded,
      estimatedRealEstateValue: realEstateIncluded ? Math.round(askingPrice * 0.55) : 0,
      sbaEligible,
      sellerFinancingAvailable,
      washerCount,
      dryerCount,
      sqFt,
      avgEquipmentAgeYears: 4,
      equipmentBrands: ['Dexter Laundry', 'Speed Queen'],
      paymentSystem: 'Hybrid Coin/Card',
      wdfMonthlyRevenue: 0,
      attendedMode: 'Semi-Attended',
      hoursWeeklyOwner: 10,
      highlights: [
        sbaEligible ? 'SBA 7(a) bankability pre-screened' : 'Cash or conventional close',
        `${washerCount + dryerCount} commercial machines across ${sqFt.toLocaleString()} sq ft`,
        ndaRequired ? 'Confidential vault protected by 24-month Mutual NDA' : 'Open-address listing',
      ],
      summary:
        summary.trim() ||
        `Broker-listed ${ARCHETYPE_LABELS[archetype].toLowerCase()} laundromat opportunity in ${city.trim()}, ${cleanState}.`,
      images,
      videoUrl: videoUrl.trim() || null,
      videoDurationLabel: videoUrl.trim() ? 'Video Walkthrough' : 'Photo Gallery',
      walkthroughChapters: [],
      publicAddress: ndaRequired ? null : exactStreetAddress.trim(),
      confidentialVault: {
        exactStreetAddress: exactStreetAddress.trim(),
        plazaOrParcelName: plazaOrParcelName.trim() || `${city.trim()} Commercial Corridor`,
        verifiedPnlSummary:
          verifiedPnlSummary.trim() ||
          `Trailing 12-month gross $${annualGross.toLocaleString()} and recast SDE $${annualSde.toLocaleString()}.`,
        monthlyUtilitiesBreakdown: 'Utility & municipal water logs available on request.',
        waterAuditNotes: 'Water-bill verification packet ready for qualified LOI.',
        leaseAbstract:
          leaseAbstract.trim() ||
          (realEstateIncluded
            ? 'Fee-simple real estate included at closing.'
            : `${leaseYearsRemaining} years remaining lease control at $${monthlyRent.toLocaleString()}/mo.`),
        equipmentSerialSummary: `${washerCount} commercial washers + ${dryerCount} dryer pockets.`,
        brokerContactName: 'Nicholas Kremers — WashBizHub Desk',
        brokerDirectEmail: 'nick@washbizhub.com',
        brokerDirectPhone: 'Request Walkthrough via Desk',
      },
      listedAtIso: new Date().toISOString(),
      source: 'firestore_live',
    };

    try {
      await publishMarketplaceListingAsAdmin({ listing: newListing });

      let dealScoutSummary: string | null = null;
      if (notifyDealScoutSubscribers && auth.currentUser) {
        try {
          const idToken = await auth.currentUser.getIdToken();
          const alertResp = await fetch('/api/marketplace/deal-scout/notify-new-listing', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              id: newListing.id,
              codeName: newListing.codeName,
              headline: newListing.headline,
              city: newListing.city,
              state: newListing.state,
              metroArea: newListing.metroArea,
              corridorType: newListing.corridorType,
              archetype: newListing.archetype,
              askingPrice: newListing.askingPrice,
              annualGross: newListing.annualGross,
              annualSde: newListing.annualSde,
              monthlyRent: newListing.monthlyRent,
              leaseYearsRemaining: newListing.leaseYearsRemaining,
              realEstateIncluded: newListing.realEstateIncluded,
              estimatedRealEstateValue: newListing.estimatedRealEstateValue,
              sbaEligible: newListing.sbaEligible,
              sellerFinancingAvailable: newListing.sellerFinancingAvailable,
              washerCount: newListing.washerCount,
              dryerCount: newListing.dryerCount,
              sqFt: newListing.sqFt,
              avgEquipmentAgeYears: newListing.avgEquipmentAgeYears,
              paymentSystem: newListing.paymentSystem,
              wdfMonthlyRevenue: newListing.wdfMonthlyRevenue,
              hoursWeeklyOwner: newListing.hoursWeeklyOwner,
              ndaRequired: newListing.ndaRequired,
              listedAtIso: newListing.listedAtIso,
            }),
          });
          const alertJson = (await alertResp.json().catch(() => ({}))) as {
            ok?: boolean;
            matchedBuyers?: number;
            emailsSent?: number;
          };
          if (alertResp.ok && alertJson.ok) {
            dealScoutSummary = `Published live · Deal Scout alerted ${alertJson.emailsSent ?? 0} of ${alertJson.matchedBuyers ?? 0} matching buyer mandates.`;
          }
        } catch (notifyErr) {
          console.warn('[PublishListing] Deal Scout broadcast warning:', notifyErr);
        }
      }

      onPublished(newListing, dealScoutSummary);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Failed to publish listing to Firestore. Ensure you are signed in as a verified Broker Admin.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  const dialogRef = useFocusTrap<HTMLDivElement>(true, onClose);

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="publish-listing-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[#040914]/80 backdrop-blur-sm overflow-y-auto"
    >
      <div className="w-full max-w-2xl bg-white text-slate-900 rounded-xl border border-slate-200 shadow-2xl overflow-hidden my-auto">
        <div className="bg-[#0A1628] text-white px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-4">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-[0.15em] text-[#C8A661] flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Broker Admin · Publish Live Listing</span>
            </div>
            <h2 id="publish-listing-title" className="text-lg font-bold text-white">
              Add Listing to WashBizHub Marketplace
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close publish modal"
            className="min-h-[38px] min-w-[38px] rounded-lg border border-slate-700 bg-[#0F172A] text-slate-300 hover:text-white flex items-center justify-center"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700">Public Code Name *</span>
              <input
                type="text"
                required
                value={codeName}
                onChange={(e) => setCodeName(e.target.value)}
                placeholder="North Dallas Express 72"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700">Store Archetype *</span>
              <select
                value={archetype}
                onChange={(e) => setArchetype(e.target.value as MarketplaceArchetype)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm"
              >
                {(Object.keys(ARCHETYPE_LABELS) as MarketplaceArchetype[]).map((k) => (
                  <option key={k} value={k}>
                    {ARCHETYPE_LABELS[k]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-700">Marketplace Headline *</span>
            <input
              type="text"
              required
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder="High-Spin Dexter Flagship with 12-Year Lease & Card Telemetry"
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
            />
          </label>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <label className="block space-y-1 col-span-2">
              <span className="text-xs font-semibold text-slate-700">City *</span>
              <input
                type="text"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Plano"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700">State (2-Letter) *</span>
              <input
                type="text"
                required
                maxLength={2}
                value={stateCode}
                onChange={(e) => setStateCode(e.target.value.toUpperCase())}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-mono uppercase"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700">Sq Ft</span>
              <input
                type="number"
                value={sqFt}
                onChange={(e) => setSqFt(Math.max(0, Number(e.target.value) || 0))}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-mono"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700">Asking Price ($)</span>
              <input
                type="number"
                value={askingPrice}
                onChange={(e) => setAskingPrice(Math.max(0, Number(e.target.value) || 0))}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-mono"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700">Annual Gross ($)</span>
              <input
                type="number"
                value={annualGross}
                onChange={(e) => setAnnualGross(Math.max(0, Number(e.target.value) || 0))}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-mono"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700">Annual SDE ($)</span>
              <input
                type="number"
                value={annualSde}
                onChange={(e) => setAnnualSde(Math.max(0, Number(e.target.value) || 0))}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-mono"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700">Monthly Rent ($)</span>
              <input
                type="number"
                value={monthlyRent}
                disabled={realEstateIncluded}
                onChange={(e) => setMonthlyRent(Math.max(0, Number(e.target.value) || 0))}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-mono disabled:bg-slate-100"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700">Washers / Dryers</span>
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="number"
                  value={washerCount}
                  onChange={(e) => setWasherCount(Math.max(0, Number(e.target.value) || 0))}
                  placeholder="W"
                  className="w-full h-10 px-2 rounded-lg border border-slate-300 text-sm font-mono"
                />
                <input
                  type="number"
                  value={dryerCount}
                  onChange={(e) => setDryerCount(Math.max(0, Number(e.target.value) || 0))}
                  placeholder="D"
                  className="w-full h-10 px-2 rounded-lg border border-slate-300 text-sm font-mono"
                />
              </div>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700">Lease Yrs Left</span>
              <input
                type="number"
                value={leaseYearsRemaining}
                disabled={realEstateIncluded}
                onChange={(e) => setLeaseYearsRemaining(Math.max(0, Number(e.target.value) || 0))}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-mono disabled:bg-slate-100"
              />
            </label>
          </div>

          <div className="flex flex-wrap gap-4 pt-1">
            {[
              ['NDA Required', ndaRequired, setNdaRequired],
              ['Real Estate Included', realEstateIncluded, setRealEstateIncluded],
              ['SBA Eligible', sbaEligible, setSbaEligible],
              ['Seller Financing', sellerFinancingAvailable, setSellerFinancingAvailable],
              ['Email Matching Deal Scout Subscribers', notifyDealScoutSubscribers, setNotifyDealScoutSubscribers],
            ].map(([label, checked, setter]) => (
              <label key={label as string} className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={checked as boolean}
                  onChange={(e) => (setter as (v: boolean) => void)(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                <span>{label as string}</span>
              </label>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700">Photo HTTPS URL (Optional)</span>
              <input
                type="url"
                value={photoUrl}
                onChange={(e) => setPhotoUrl(e.target.value)}
                placeholder="https://..."
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700">
                Video Walkthrough URL (YouTube/Vimeo/MP4)
              </span>
              <input
                type="url"
                value={videoUrl}
                onChange={(e) => setVideoUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-700">Public Listing Summary</span>
            <textarea
              rows={2}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Teaser overview visible before NDA execution (never include street address here)."
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </label>

          {/* Confidential Vault Section */}
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-4 space-y-3">
            <div className="text-xs font-bold text-[#0A1628] uppercase tracking-wider">
              Confidential Vault (Stored in Isolated NDA Subcollection)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-slate-700">Exact Street Address *</span>
                <input
                  type="text"
                  required
                  value={exactStreetAddress}
                  onChange={(e) => setExactStreetAddress(e.target.value)}
                  placeholder="1234 Main St, Plano, TX 75024"
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-slate-700">Plaza / Parcel Name</span>
                <input
                  type="text"
                  value={plazaOrParcelName}
                  onChange={(e) => setPlazaOrParcelName(e.target.value)}
                  placeholder="Legacy Corner Shopping Center"
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm"
                />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700">Lease &amp; Verified P&amp;L Notes</span>
              <textarea
                rows={2}
                value={leaseAbstract}
                onChange={(e) => {
                  setLeaseAbstract(e.target.value);
                  setVerifiedPnlSummary(e.target.value);
                }}
                placeholder="12-yr transferable lease, 24-month bank & water bills verified."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
              />
            </label>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-800 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-10 px-5 rounded-lg bg-gradient-to-b from-[#D5B56E] to-[#B89246] text-[#0A1628] text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Publishing...</span>
                </>
              ) : (
                <>
                  <PlusCircle className="w-4 h-4" aria-hidden="true" />
                  <span>Publish Listing Live</span>
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
