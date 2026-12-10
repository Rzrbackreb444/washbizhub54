import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  Loader2,
  Minus,
  Package,
  Plus,
  RefreshCw,
  Search,
  ShoppingCart,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import Header from '../components/Header';
import GlobalPublicFooter from '../components/GlobalPublicFooter';
import {
  buildAmazonMultiItemCartUrl,
  getSuperstoreDepartmentById,
  SUPERSTORE_DEPARTMENTS,
  SUPERSTORE_OPERATOR_KITS,
  SUPERSTORE_PARTNER_OFFERS,
  SUPERSTORE_QUICK_SEARCHES,
  type SuperstoreDepartmentId,
  type SuperstoreOperatorKit,
} from '../config/superstore-catalog';
import { AADVANTAGE_DISTRIBUTOR_URL, AMAZON_ASSOCIATES_TAG } from '../config/oem-parts-links';

interface SuperstorePageProps {
  onNavigate: (path: string) => void;
  isAdmin?: boolean;
  userEmail?: string | null;
}

interface LiveAmazonProduct {
  asin: string;
  title: string;
  brand: string | null;
  detailPageUrl: string;
  imageUrl: string | null;
  priceDisplay: string | null;
  priceAmount: number | null;
  currency: string | null;
  savingsPercent: number | null;
  availabilityMessage: string | null;
  isPrimeEligible: boolean;
  isFreeShippingEligible: boolean;
}

interface SuperstoreShelfResponse {
  configured: boolean;
  source: 'creators_api_live' | 'creators_api_cache' | 'fallback_search_only';
  query: string;
  partnerTag: string;
  marketplace: string;
  totalResultCount: number;
  fallbackSearchUrl: string;
  departmentId: string;
  departmentName: string;
  subcategoryId: string | null;
  subcategoryLabel: string | null;
  page: number;
  items: LiveAmazonProduct[];
  errorMessage?: string;
}

interface HydratedKitResponse {
  configured: boolean;
  partnerTag: string;
  kitId: string;
  kitName: string;
  estimatedTotal: number;
  multiItemCartUrl: string | null;
  items: Array<{
    slotLabel: string;
    recommendedQty: number;
    whyItMatters: string;
    fallbackSearchUrl: string;
    product: LiveAmazonProduct | null;
  }>;
}

interface CartEntry {
  asin: string;
  title: string;
  brand: string | null;
  detailPageUrl: string;
  imageUrl: string | null;
  priceDisplay: string | null;
  priceAmount: number | null;
  quantity: number;
}

const CART_STORAGE_KEY = 'wbh_superstore_cart_v1';

function loadSavedCart(): CartEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CartEntry =>
        Boolean(item) &&
        typeof item.asin === 'string' &&
        /^[A-Z0-9]{10}$/.test(item.asin) &&
        typeof item.title === 'string' &&
        typeof item.quantity === 'number' &&
        item.quantity >= 1
    );
  } catch {
    return [];
  }
}

function fmtMoney(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

function ProductImageStage({
  imageUrl,
  title,
  asin,
}: {
  imageUrl: string | null;
  title: string;
  asin: string;
}) {
  const [failed, setFailed] = useState(false);

  if (!imageUrl || failed) {
    return (
      <div className="aspect-[4/3] w-full bg-slate-50 border-b border-slate-100 flex flex-col items-center justify-center p-6 text-center gap-2">
        <Package className="w-8 h-8 text-slate-400" aria-hidden="true" />
        <span className="text-[11px] font-mono text-slate-500">ASIN {asin}</span>
      </div>
    );
  }

  return (
    <div className="aspect-[4/3] w-full bg-white border-b border-slate-100 flex items-center justify-center p-5 overflow-hidden">
      <img
        src={imageUrl}
        alt={title}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="max-h-full max-w-full object-contain transition-transform duration-200 group-hover:scale-[1.03]"
      />
    </div>
  );
}

export default function SuperstorePage({
  onNavigate,
  isAdmin = false,
  userEmail = null,
}: SuperstorePageProps) {
  const initialParams = useMemo(() => {
    if (typeof window === 'undefined') {
      return { dept: 'oem-parts' as SuperstoreDepartmentId, q: '' };
    }
    const sp = new URLSearchParams(window.location.search);
    const deptParam = sp.get('dept') || 'oem-parts';
    const validDept = getSuperstoreDepartmentById(deptParam)?.id ?? 'oem-parts';
    const qParam = (sp.get('q') || '').trim().slice(0, 120);
    return { dept: validDept, q: qParam };
  }, []);

  const [activeDeptId, setActiveDeptId] = useState<SuperstoreDepartmentId>(initialParams.dept);
  const [activeSubId, setActiveSubId] = useState<string>(() => {
    const dept = getSuperstoreDepartmentById(initialParams.dept);
    return dept?.subcategories[0]?.id ?? '';
  });
  const [searchDraft, setSearchDraft] = useState<string>(initialParams.q);
  const [activeSearchQuery, setActiveSearchQuery] = useState<string>(initialParams.q);
  const [page, setPage] = useState<number>(1);

  const [shelf, setShelf] = useState<SuperstoreShelfResponse | null>(null);
  const [loadingShelf, setLoadingShelf] = useState<boolean>(false);
  const [shelfError, setShelfError] = useState<string | null>(null);

  const [cart, setCart] = useState<CartEntry[]>(() => loadSavedCart());
  const [cartOpen, setCartOpen] = useState<boolean>(false);
  const [justAddedAsin, setJustAddedAsin] = useState<string | null>(null);
  const [copiedPo, setCopiedPo] = useState<boolean>(false);

  const [loadingKitId, setLoadingKitId] = useState<string | null>(null);
  const [kitStatusNote, setKitStatusNote] = useState<string | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // ignore storage quota errors
    }
  }, [cart]);

  const activeDepartment = useMemo(
    () => getSuperstoreDepartmentById(activeDeptId) ?? SUPERSTORE_DEPARTMENTS[0],
    [activeDeptId]
  );

  const fetchShelf = useCallback(
    async (opts: {
      deptId: SuperstoreDepartmentId;
      subId: string;
      customQuery: string;
      pageNum: number;
    }) => {
      const dept = getSuperstoreDepartmentById(opts.deptId);
      if (!opts.customQuery && dept?.isPartnerDesk) {
        setShelf(null);
        setShelfError(null);
        setLoadingShelf(false);
        return;
      }

      setLoadingShelf(true);
      setShelfError(null);
      try {
        const params = new URLSearchParams();
        params.set('limit', '9');
        params.set('page', String(opts.pageNum));
        if (opts.customQuery) {
          params.set('q', opts.customQuery);
        } else {
          params.set('dept', opts.deptId);
          if (opts.subId) params.set('sub', opts.subId);
        }
        const resp = await fetch(`/api/amazon/superstore?${params.toString()}`);
        const json = (await resp.json()) as SuperstoreShelfResponse & { error?: string };
        if (!resp.ok) {
          throw new Error(json.error || `Superstore catalog returned HTTP ${resp.status}`);
        }
        setShelf(json);
      } catch (err) {
        setShelfError(
          err instanceof Error ? err.message : 'Unable to load live Amazon products right now.'
        );
      } finally {
        setLoadingShelf(false);
      }
    },
    []
  );

  useEffect(() => {
    void fetchShelf({
      deptId: activeDeptId,
      subId: activeSubId,
      customQuery: activeSearchQuery,
      pageNum: page,
    });
  }, [activeDeptId, activeSubId, activeSearchQuery, page, fetchShelf]);

  function handleSelectDepartment(deptId: SuperstoreDepartmentId) {
    const dept = getSuperstoreDepartmentById(deptId);
    setActiveSearchQuery('');
    setSearchDraft('');
    setActiveDeptId(deptId);
    setActiveSubId(dept?.subcategories[0]?.id ?? '');
    setPage(1);
  }

  function handleSelectSubcategory(subId: string) {
    setActiveSearchQuery('');
    setActiveSubId(subId);
    setPage(1);
  }

  function handleSearchSubmit(e: FormEvent) {
    e.preventDefault();
    const cleaned = searchDraft.trim().slice(0, 120);
    if (cleaned.length < 2) {
      setActiveSearchQuery('');
      setPage(1);
      return;
    }
    setActiveSearchQuery(cleaned);
    setPage(1);
  }

  function handleQuickSearch(term: string) {
    setSearchDraft(term);
    setActiveSearchQuery(term);
    setPage(1);
  }

  function addProductToCart(product: LiveAmazonProduct, qty = 1) {
    setCart((prev) => {
      const existing = prev.find((item) => item.asin === product.asin);
      if (existing) {
        return prev.map((item) =>
          item.asin === product.asin
            ? { ...item, quantity: Math.min(99, item.quantity + qty) }
            : item
        );
      }
      return [
        ...prev,
        {
          asin: product.asin,
          title: product.title,
          brand: product.brand,
          detailPageUrl: product.detailPageUrl,
          imageUrl: product.imageUrl,
          priceDisplay: product.priceDisplay,
          priceAmount: product.priceAmount,
          quantity: Math.max(1, Math.min(99, qty)),
        },
      ];
    });
    setJustAddedAsin(product.asin);
    window.setTimeout(() => {
      setJustAddedAsin((curr) => (curr === product.asin ? null : curr));
    }, 1500);
  }

  function updateCartQty(asin: string, delta: number) {
    setCart((prev) =>
      prev
        .map((item) =>
          item.asin === asin ? { ...item, quantity: item.quantity + delta } : item
        )
        .filter((item) => item.quantity > 0)
    );
  }

  function removeCartItem(asin: string) {
    setCart((prev) => prev.filter((item) => item.asin !== asin));
  }

  async function handleLoadOperatorKit(kit: SuperstoreOperatorKit) {
    if (loadingKitId) return;
    setLoadingKitId(kit.id);
    setKitStatusNote(null);
    try {
      const resp = await fetch(`/api/amazon/superstore/kit/${encodeURIComponent(kit.id)}`);
      const data = (await resp.json()) as HydratedKitResponse & { error?: string };
      if (!resp.ok) {
        throw new Error(data.error || 'Could not load operator kit right now.');
      }

      let addedCount = 0;
      for (const entry of data.items) {
        if (entry.product) {
          addProductToCart(entry.product, entry.recommendedQty);
          addedCount += 1;
        }
      }

      if (addedCount > 0) {
        setKitStatusNote(
          `Loaded ${addedCount} live Amazon items from ${kit.name} into your Supply Cart.`
        );
        setCartOpen(true);
      } else {
        setKitStatusNote(
          'No live ASINs returned for this kit right now—try searching an individual part above.'
        );
      }
    } catch (err) {
      setKitStatusNote(
        err instanceof Error ? err.message : 'Unable to hydrate kit items right now.'
      );
    } finally {
      setLoadingKitId(null);
    }
  }

  const cartItemCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  );

  const cartSubtotal = useMemo(
    () =>
      cart.reduce((sum, item) => sum + (item.priceAmount ?? 0) * item.quantity, 0),
    [cart]
  );

  const partnerTag = shelf?.partnerTag || AMAZON_ASSOCIATES_TAG;
  const multiItemAmazonCartUrl = useMemo(
    () =>
      buildAmazonMultiItemCartUrl(
        cart.map((c) => ({ asin: c.asin, quantity: c.quantity })),
        partnerTag
      ),
    [cart, partnerTag]
  );

  function handleCopySupplyPo() {
    if (cart.length === 0) return;
    const lines = [
      'WashBizHub Operator Supply Order List',
      '-------------------------------------',
      ...cart.map(
        (item, idx) =>
          `${idx + 1}. [Qty ${item.quantity}] ${item.title} (ASIN: ${item.asin}) — ${
            item.priceDisplay ?? 'See Amazon'
          }\n   ${item.detailPageUrl}`
      ),
      '',
      `Estimated Subtotal: ${fmtMoney(cartSubtotal)}`,
      multiItemAmazonCartUrl ? `One-Click Amazon Cart: ${multiItemAmazonCartUrl}` : '',
    ].filter(Boolean);

    navigator.clipboard?.writeText(lines.join('\n')).then(() => {
      setCopiedPo(true);
      window.setTimeout(() => setCopiedPo(false), 2000);
    });
  }

  const isPartnerDeskView = !activeSearchQuery && Boolean(activeDepartment.isPartnerDesk);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0A1628] flex flex-col">
      <Header
        activePath="/superstore"
        onNavigate={onNavigate}
        isAdmin={isAdmin}
        userEmail={userEmail}
      />

      <main className="flex-1">
        {/* Storefront Hero & Live Search Header */}
        <section className="bg-[#0A1628] text-white border-b border-slate-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 sm:py-12 space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
              <div className="max-w-3xl space-y-2.5">
                <p className="text-xs font-mono font-semibold uppercase tracking-[0.14em] text-[#C8A661]">
                  WashBizHub Operator Superstore · Live Commercial Catalog
                </p>
                <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white text-balance">
                  Commercial parts, field tools, WDF supplies &amp; heavy-iron desk—priced live.
                </h1>
                <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-2xl">
                  Search live Amazon commercial laundry inventory, load one-click operator kits into a single Supply Cart, or request direct distributor quotes on Dexter and Continental equipment.
                </p>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  data-testid="superstore-cart-trigger"
                  onClick={() => setCartOpen(true)}
                  className="min-h-[44px] px-4 py-2.5 rounded-lg bg-[#C8A661] hover:bg-[#D4B675] text-[#0A1628] text-sm font-bold inline-flex items-center gap-2.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ShoppingCart className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Supply Cart</span>
                  <span className="font-mono tabular-nums px-2 py-0.5 rounded bg-[#0A1628] text-white text-xs">
                    {cartItemCount}
                  </span>
                  {cartSubtotal > 0 && (
                    <span className="hidden sm:inline font-mono tabular-nums text-xs font-semibold text-[#0A1628]/80">
                      {fmtMoney(cartSubtotal)}
                    </span>
                  )}
                </button>
              </div>
            </div>

            {/* Live Catalog Search Bar */}
            <form
              onSubmit={handleSearchSubmit}
              className="flex flex-col sm:flex-row gap-2.5 max-w-4xl"
            >
              <div className="relative flex-1">
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchDraft}
                  onChange={(e) => setSearchDraft(e.target.value)}
                  placeholder="Search part number, brand, or supply (e.g., Speed Queen M401182P, Klein clamp meter, Tide vend)..."
                  aria-label="Search live commercial laundry products on Amazon"
                  className="w-full min-h-[46px] pl-10 pr-4 py-2.5 rounded-lg bg-white text-[#0A1628] placeholder:text-slate-400 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
              </div>
              <button
                type="submit"
                className="min-h-[46px] px-6 py-2.5 rounded-lg bg-[#2BB5B2] hover:bg-[#239E9B] text-[#0A1628] text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Search Live Catalog
              </button>
              {activeSearchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchDraft('');
                    setActiveSearchQuery('');
                    setPage(1);
                  }}
                  className="min-h-[46px] px-4 py-2.5 rounded-lg border border-slate-700 hover:border-slate-500 text-slate-200 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Clear Search
                </button>
              )}
            </form>

            {/* Quick-Search Functional Presets */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs text-slate-400 mr-1">Popular searches:</span>
              {SUPERSTORE_QUICK_SEARCHES.map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => handleQuickSearch(term)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    activeSearchQuery.toLowerCase() === term.toLowerCase()
                      ? 'bg-[#C8A661] text-[#0A1628] font-semibold'
                      : 'bg-slate-800/90 hover:bg-slate-700 text-slate-200'
                  }`}
                >
                  {term}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Department Tabs + Subcategories + Live 3-Column Product Grid */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-8">
          {/* Department Segmented Bar */}
          <div className="space-y-4">
            <div
              role="tablist"
              aria-label="Superstore departments"
              className="flex flex-wrap items-center gap-1.5 p-1.5 bg-slate-200/70 rounded-xl border border-slate-200"
            >
              {SUPERSTORE_DEPARTMENTS.map((dept) => {
                const isSelected = !activeSearchQuery && activeDeptId === dept.id;
                return (
                  <button
                    key={dept.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => handleSelectDepartment(dept.id)}
                    className={`min-h-[40px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isSelected
                        ? 'bg-[#0A1628] text-white shadow-sm'
                        : 'text-slate-700 hover:text-[#0A1628] hover:bg-white/70'
                    }`}
                  >
                    {dept.shortLabel}
                  </button>
                );
              })}
            </div>

            {/* Active Department Summary & Subcategory Filter Buttons */}
            {!activeSearchQuery ? (
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 pb-5">
                <div className="space-y-1">
                  <div className="text-xs font-medium text-slate-500">
                    {activeDepartment.tagline}
                  </div>
                  <h2 className="text-2xl font-bold tracking-tight text-[#0A1628]">
                    {activeDepartment.name}
                  </h2>
                  <p className="text-sm text-slate-600 max-w-2xl">
                    {activeDepartment.description}
                  </p>
                </div>

                {activeDepartment.subcategories.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {activeDepartment.subcategories.map((sub) => (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => handleSelectSubcategory(sub.id)}
                        className={`min-h-[36px] px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                          activeSubId === sub.id
                            ? 'bg-[#0A1628] text-white border-[#0A1628]'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                        }`}
                      >
                        {sub.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
                <div>
                  <div className="text-xs text-slate-500">Live Amazon Commercial Search</div>
                  <h2 className="text-xl font-bold text-[#0A1628]">
                    Results for &ldquo;{activeSearchQuery}&rdquo;
                  </h2>
                </div>
                {shelf && (
                  <div className="text-xs text-slate-500 font-mono tabular-nums">
                    {shelf.totalResultCount.toLocaleString()} matches · Page {page}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Heavy Iron & Capital Partner Desk View */}
          {isPartnerDeskView ? (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {SUPERSTORE_PARTNER_OFFERS.map((offer) => (
                  <article
                    key={offer.id}
                    className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col justify-between gap-5 shadow-xs"
                  >
                    <div className="space-y-2.5">
                      <div className="text-xs font-semibold uppercase tracking-wide text-[#2BB5B2]">
                        {offer.category}
                      </div>
                      <h3 className="text-lg font-bold text-[#0A1628] leading-snug">
                        {offer.title}
                      </h3>
                      <p className="text-sm text-slate-600 leading-relaxed">{offer.summary}</p>
                    </div>
                    <div className="space-y-4 pt-4 border-t border-slate-100">
                      <div className="text-xs font-mono font-semibold text-slate-700">
                        {offer.highlightMetric}
                      </div>
                      {offer.external ? (
                        <a
                          href={offer.href}
                          target="_blank"
                          rel="noopener noreferrer sponsored"
                          className="w-full min-h-[42px] px-4 py-2.5 rounded-lg bg-[#0A1628] hover:bg-[#162742] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                        >
                          <span>{offer.ctaLabel}</span>
                          <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onNavigate(offer.href)}
                          className="w-full min-h-[42px] px-4 py-2.5 rounded-lg bg-[#0A1628] hover:bg-[#162742] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                        >
                          <span>{offer.ctaLabel}</span>
                          <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>

              <div className="rounded-xl bg-[#0A1628] text-white p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="space-y-1.5 max-w-2xl">
                  <div className="text-xs font-mono uppercase tracking-wider text-[#C8A661]">
                    Need Service Troubleshooting First?
                  </div>
                  <h3 className="text-xl font-bold">
                    Diagnose fault codes in Service Guy AI before ordering expensive boards.
                  </h3>
                  <p className="text-sm text-slate-300">
                    Look up 39+ Speed Queen, Dexter, Huebsch, Girbau, and Maytag fault codes with exact OEM part numbers, repair cost estimators, and live Amazon prices.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('/error-codes')}
                  className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[#C8A661] hover:bg-[#D4B675] text-[#0A1628] text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Wrench className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Open Service Guy AI</span>
                </button>
              </div>
            </div>
          ) : (
            /* Live Amazon Product Shelf Grid */
            <div className="space-y-6">
              {loadingShelf && (
                <div
                  role="status"
                  aria-live="polite"
                  className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
                >
                  {Array.from({ length: 6 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-200 bg-white overflow-hidden animate-pulse"
                    >
                      <div className="aspect-[4/3] bg-slate-100" />
                      <div className="p-5 space-y-3">
                        <div className="h-3 w-28 bg-slate-200 rounded" />
                        <div className="h-4 w-full bg-slate-200 rounded" />
                        <div className="h-4 w-3/4 bg-slate-200 rounded" />
                        <div className="pt-3 flex items-center justify-between">
                          <div className="h-6 w-20 bg-slate-200 rounded" />
                          <div className="h-9 w-28 bg-slate-200 rounded" />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {!loadingShelf && shelfError && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="text-sm font-bold text-amber-950">
                      Live shelf temporarily busy
                    </div>
                    <p className="text-xs text-amber-900">{shelfError}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void fetchShelf({
                        deptId: activeDeptId,
                        subId: activeSubId,
                        customQuery: activeSearchQuery,
                        pageNum: page,
                      })
                    }
                    className="min-h-[40px] px-4 py-2 rounded-lg bg-[#0A1628] text-white text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Retry Shelf</span>
                  </button>
                </div>
              )}

              {!loadingShelf && !shelfError && shelf && shelf.items.length === 0 && (
                <div className="rounded-xl border border-slate-200 bg-white p-8 text-center space-y-3">
                  <p className="text-base font-bold text-[#0A1628]">
                    No direct catalog items returned for &ldquo;{shelf.query}&rdquo;
                  </p>
                  <p className="text-sm text-slate-600 max-w-lg mx-auto">
                    Try a shorter part number or open the live Amazon commercial search directly.
                  </p>
                  <div className="pt-2">
                    <a
                      href={shelf.fallbackSearchUrl}
                      target="_blank"
                      rel="noopener noreferrer sponsored"
                      className="min-h-[42px] px-5 py-2.5 rounded-lg bg-[#0A1628] text-white text-sm font-semibold inline-flex items-center gap-2"
                    >
                      <span>Search on Amazon</span>
                      <ExternalLink className="w-4 h-4" aria-hidden="true" />
                    </a>
                  </div>
                </div>
              )}

              {!loadingShelf && !shelfError && shelf && shelf.items.length > 0 && (
                <>
                  <div
                    data-testid="superstore-product-grid"
                    className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
                  >
                    {shelf.items.map((product) => {
                      const isAdded = justAddedAsin === product.asin;
                      const inCartEntry = cart.find((c) => c.asin === product.asin);
                      return (
                        <article
                          key={product.asin}
                          className="group rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col justify-between transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md hover:border-slate-300"
                        >
                          <div>
                            <a
                              href={product.detailPageUrl}
                              target="_blank"
                              rel="noopener noreferrer sponsored"
                              className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661]"
                            >
                              <ProductImageStage
                                imageUrl={product.imageUrl}
                                title={product.title}
                                asin={product.asin}
                              />
                            </a>
                            <div className="p-5 pb-3 space-y-2">
                              <div className="text-xs text-slate-500 flex items-center gap-1.5 truncate">
                                <span className="font-medium text-slate-700 truncate">
                                  {product.brand || 'Commercial Supply'}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono text-[11px]">{product.asin}</span>
                              </div>
                              <h3 className="text-[15px] font-semibold text-[#0A1628] leading-snug line-clamp-2 min-h-[2.6rem]">
                                <a
                                  href={product.detailPageUrl}
                                  target="_blank"
                                  rel="noopener noreferrer sponsored"
                                  className="hover:text-[#1D3461] transition-colors"
                                >
                                  {product.title}
                                </a>
                              </h3>
                            </div>
                          </div>

                          <div className="px-5 pb-5 pt-2 space-y-3.5">
                            <div className="flex items-baseline justify-between gap-2 pt-3 border-t border-slate-100">
                              <div className="flex items-baseline gap-2">
                                <span className="text-lg font-extrabold font-mono tabular-nums text-[#0A1628]">
                                  {product.priceDisplay ?? 'Check Amazon'}
                                </span>
                                {product.savingsPercent ? (
                                  <span className="text-xs font-semibold text-emerald-700">
                                    Save {product.savingsPercent}%
                                  </span>
                                ) : null}
                              </div>
                              {product.availabilityMessage && (
                                <span className="text-xs text-slate-500 truncate">
                                  {product.availabilityMessage}
                                </span>
                              )}
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() => addProductToCart(product, 1)}
                                className={`min-h-[40px] px-3 py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                                  isAdded
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-[#0A1628] hover:bg-[#162742] text-white'
                                }`}
                              >
                                {isAdded ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                    <span>Added</span>
                                  </>
                                ) : (
                                  <>
                                    <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                    <span>
                                      {inCartEntry
                                        ? `In Cart (${inCartEntry.quantity})`
                                        : 'Add to Cart'}
                                    </span>
                                  </>
                                )}
                              </button>
                              <a
                                href={product.detailPageUrl}
                                target="_blank"
                                rel="noopener noreferrer sponsored"
                                className="min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 hover:border-[#0A1628] bg-white text-[#0A1628] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                              >
                                <span>Order Now</span>
                                <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              </a>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>

                  {/* Shelf Pagination & Full Amazon Search Escape Hatch */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-slate-200">
                    <div className="text-xs text-slate-500 font-mono tabular-nums">
                      Showing page {page} of live results ({shelf.totalResultCount.toLocaleString()}{' '}
                      matching Amazon listings)
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={page <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-md border border-slate-200 bg-white text-xs font-semibold text-[#0A1628] disabled:opacity-40 hover:border-slate-400 transition-colors cursor-pointer disabled:cursor-not-allowed"
                      >
                        Previous Page
                      </button>
                      <button
                        type="button"
                        disabled={page >= 5 || shelf.items.length < 9}
                        onClick={() => setPage((p) => Math.min(5, p + 1))}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-md border border-slate-200 bg-white text-xs font-semibold text-[#0A1628] disabled:opacity-40 hover:border-slate-400 transition-colors cursor-pointer disabled:cursor-not-allowed"
                      >
                        Next Page
                      </button>
                      <a
                        href={shelf.fallbackSearchUrl}
                        target="_blank"
                        rel="noopener noreferrer sponsored"
                        className="min-h-[38px] px-3.5 py-1.5 rounded-md bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-[#0A1628] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <span>View All on Amazon</span>
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      </a>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </section>

        {/* Curated One-Click Operator Kits (High-AOV Multi-Item Cart Multipliers) */}
        <section
          aria-labelledby="operator-kits-heading"
          className="bg-white border-y border-slate-200"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14 space-y-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="space-y-1.5 max-w-2xl">
                <p className="text-xs font-mono font-semibold uppercase tracking-[0.12em] text-[#9E7C38]">
                  One-Click Operator Kits · Single Amazon Cart Checkout
                </p>
                <h2
                  id="operator-kits-heading"
                  className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0A1628] text-balance"
                >
                  Pre-built store kits ready to load in one click.
                </h2>
              </div>
              <p className="text-sm text-slate-600 max-w-md">
                Each kit pulls real, in-stock Amazon items straight into your Supply Cart so you can verify prices and send the whole list to Amazon at once.
              </p>
            </div>

            {kitStatusNote && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-950 flex items-center justify-between gap-3">
                <span>{kitStatusNote}</span>
                <button
                  type="button"
                  onClick={() => setCartOpen(true)}
                  className="text-xs font-bold underline underline-offset-4 whitespace-nowrap cursor-pointer"
                >
                  Open Supply Cart
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {SUPERSTORE_OPERATOR_KITS.map((kit) => {
                const isHydrating = loadingKitId === kit.id;
                return (
                  <article
                    key={kit.id}
                    className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-6 flex flex-col justify-between gap-6"
                  >
                    <div className="space-y-3">
                      <div className="text-xs font-semibold text-[#2BB5B2]">{kit.audience}</div>
                      <h3 className="text-lg font-bold text-[#0A1628]">{kit.name}</h3>
                      <p className="text-sm text-slate-600 leading-relaxed">{kit.summary}</p>
                      <ul className="space-y-2 pt-2 border-t border-slate-200/80 text-xs text-slate-700">
                        {kit.items.map((slot) => (
                          <li key={slot.slotLabel} className="flex items-start justify-between gap-2">
                            <span className="font-medium text-[#0A1628]">
                              {slot.recommendedQty}× {slot.slotLabel}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="space-y-3 pt-4 border-t border-slate-200">
                      <div className="text-xs text-slate-500">{kit.estimatedSavingsNote}</div>
                      <button
                        type="button"
                        disabled={Boolean(loadingKitId)}
                        onClick={() => void handleLoadOperatorKit(kit)}
                        className="w-full min-h-[42px] px-4 py-2.5 rounded-lg bg-[#0A1628] hover:bg-[#162742] disabled:opacity-60 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                      >
                        {isHydrating ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                            <span>Loading Live Prices...</span>
                          </>
                        ) : (
                          <>
                            <ShoppingCart className="w-4 h-4" aria-hidden="true" />
                            <span>Load Live Kit into Cart</span>
                          </>
                        )}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* High-Ticket Commercial Equipment, Financing & Templates Strip */}
        {!isPartnerDeskView && (
          <section className="max-w-7xl mx-auto px-4 sm:px-6 py-14 space-y-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
              <div>
                <p className="text-xs font-mono font-semibold uppercase tracking-[0.12em] text-[#9E7C38]">
                  Commercial Desk · Beyond Amazon Parts
                </p>
                <h2 className="text-2xl font-extrabold tracking-tight text-[#0A1628]">
                  Retooling machines, financing a store, or need SBA workbooks?
                </h2>
              </div>
              <a
                href={AADVANTAGE_DISTRIBUTOR_URL}
                target="_blank"
                rel="noopener noreferrer sponsored"
                className="text-xs font-bold text-[#0A1628] hover:text-[#9E7C38] inline-flex items-center gap-1 whitespace-nowrap"
              >
                <span>Direct AAdvantage Commercial Parts</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {SUPERSTORE_PARTNER_OFFERS.map((offer) => (
                <article
                  key={offer.id}
                  className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-slate-500">{offer.category}</div>
                    <h3 className="text-base font-bold text-[#0A1628]">{offer.title}</h3>
                    <p className="text-xs text-slate-600 leading-relaxed">{offer.summary}</p>
                  </div>
                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                    <span className="text-[11px] font-mono text-slate-500 truncate">
                      {offer.highlightMetric}
                    </span>
                    {offer.external ? (
                      <a
                        href={offer.href}
                        target="_blank"
                        rel="noopener noreferrer sponsored"
                        className="text-xs font-bold text-[#0A1628] hover:text-[#9E7C38] inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                      >
                        <span>{offer.ctaLabel}</span>
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onNavigate(offer.href)}
                        className="text-xs font-bold text-[#0A1628] hover:text-[#9E7C38] inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <span>{offer.ctaLabel}</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>

            {/* Required Amazon Associates FTC Disclosure */}
            <p className="text-xs text-slate-500 pt-2">
              Disclosure: As an Amazon Associate, WashBizHub earns from qualifying purchases. Product prices and availability are accurate as of the date/time displayed and are subject to change on Amazon.com. Commercial equipment distributor and lender referrals may earn a partner commission at no additional cost to you.
            </p>
          </section>
        )}
      </main>

      {/* Slide-Over Store Supply Cart Drawer */}
      {cartOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#0A1628]/60 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="Store Supply Cart"
        >
          <div className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-[#0A1628] text-white">
              <div>
                <h2 className="text-base font-bold">Store Supply Cart</h2>
                <p className="text-xs text-slate-300">
                  Saved locally for fast monthly store reorders
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                aria-label="Close Supply Cart"
                className="w-9 h-9 rounded-lg hover:bg-slate-800 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {cart.length === 0 ? (
                <div className="py-16 text-center space-y-3">
                  <ShoppingCart className="w-10 h-10 text-slate-300 mx-auto" aria-hidden="true" />
                  <p className="text-sm font-semibold text-[#0A1628]">Your Supply Cart is empty</p>
                  <p className="text-xs text-slate-500 max-w-xs mx-auto">
                    Add commercial parts, tools, or load a one-click Operator Kit to send everything to your Amazon cart together.
                  </p>
                </div>
              ) : (
                cart.map((item) => (
                  <div
                    key={item.asin}
                    className="flex gap-3.5 pb-4 border-b border-slate-100 last:border-b-0"
                  >
                    <div className="w-16 h-16 rounded-md border border-slate-200 bg-white flex items-center justify-center p-1.5 shrink-0">
                      {item.imageUrl ? (
                        <img
                          src={item.imageUrl}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="max-h-full max-w-full object-contain"
                        />
                      ) : (
                        <Package className="w-6 h-6 text-slate-400" aria-hidden="true" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <a
                        href={item.detailPageUrl}
                        target="_blank"
                        rel="noopener noreferrer sponsored"
                        className="text-xs font-semibold text-[#0A1628] hover:underline line-clamp-2"
                      >
                        {item.title}
                      </a>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-mono font-bold tabular-nums text-[#0A1628]">
                          {item.priceDisplay ?? 'See Amazon'}
                        </span>
                        <div className="inline-flex items-center gap-1 border border-slate-200 rounded-md bg-slate-50">
                          <button
                            type="button"
                            onClick={() => updateCartQty(item.asin, -1)}
                            aria-label={`Decrease quantity for ${item.title}`}
                            className="w-7 h-7 flex items-center justify-center text-slate-600 hover:text-[#0A1628] cursor-pointer"
                          >
                            <Minus className="w-3 h-3" aria-hidden="true" />
                          </button>
                          <span className="w-6 text-center text-xs font-mono tabular-nums font-semibold">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateCartQty(item.asin, 1)}
                            aria-label={`Increase quantity for ${item.title}`}
                            className="w-7 h-7 flex items-center justify-center text-slate-600 hover:text-[#0A1628] cursor-pointer"
                          >
                            <Plus className="w-3 h-3" aria-hidden="true" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeCartItem(item.asin)}
                          aria-label={`Remove ${item.title}`}
                          className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {cart.length > 0 && (
              <div className="p-5 border-t border-slate-200 bg-slate-50 space-y-3">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-slate-600">
                    Estimated Subtotal ({cartItemCount} {cartItemCount === 1 ? 'item' : 'items'})
                  </span>
                  <span className="text-lg font-extrabold font-mono tabular-nums text-[#0A1628]">
                    {fmtMoney(cartSubtotal)}
                  </span>
                </div>

                {multiItemAmazonCartUrl && (
                  <a
                    href={multiItemAmazonCartUrl}
                    target="_blank"
                    rel="noopener noreferrer sponsored"
                    data-testid="superstore-amazon-checkout-link"
                    className="w-full min-h-[46px] px-4 py-3 rounded-lg bg-[#C8A661] hover:bg-[#D4B675] text-[#0A1628] text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <span>Send All {cartItemCount} Items to Amazon Cart</span>
                    <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
                  </a>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleCopySupplyPo}
                    className="min-h-[38px] px-3 py-2 rounded-lg border border-slate-300 bg-white hover:border-[#0A1628] text-xs font-semibold text-[#0A1628] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {copiedPo ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                        <span>Copied PO List</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Copy PO List</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCart([])}
                    className="min-h-[38px] px-3 py-2 rounded-lg border border-slate-200 bg-white hover:border-red-300 hover:text-red-700 text-xs font-semibold text-slate-600 cursor-pointer"
                  >
                    Clear Cart
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <GlobalPublicFooter onNavigate={onNavigate} />
    </div>
  );
}
