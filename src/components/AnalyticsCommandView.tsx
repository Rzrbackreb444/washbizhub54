import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Mail,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShoppingCart,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
  timestampToIso,
  WORKSPACE_SCOPE,
} from '../lib/firebase';
import { ADMIN_ALERT_EMAIL } from '../config/brand-constants';
import { InstitutionalEmptyState } from './InstitutionalStates';

export interface AnalyticsCommandViewProps {
  getIdToken: () => Promise<string>;
}

type AnalyticsRange = '24h' | '7d' | '30d' | 'all';
type CartFilter = 'needs_outreach' | 'all' | 'completed_recovered';
type ActivityFilter = 'all' | 'cleanbi' | 'revenue' | 'unread';
type OfferPresetId = 'bonus_credits' | 'broker_sanity_check' | 'vip_discount' | 'custom';

interface SiteVisitDoc {
  id: string;
  sessionId: string;
  path: string;
  referrer: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  deviceType: 'desktop' | 'mobile' | 'tablet';
  createdAt: string;
}

interface FunnelEventDoc {
  id: string;
  step:
    | 'address_submitted'
    | 'free_grade_viewed'
    | 'checkout_clicked'
    | 'purchase_completed'
    | 'buyer_lead_submitted'
    | 'seller_lead_submitted';
  tierId: string;
  address: string;
  cleanbiGrade: string;
  amountUsd: number;
  createdAt: string;
}

interface CheckoutCartDoc {
  id: string;
  stripeSessionId: string;
  customerEmail: string;
  customerName: string;
  customerUid: string;
  productType: 'pricing_tier' | 'credit_pack' | 'template';
  itemId: string;
  itemName: string;
  amountCents: number;
  address: string;
  checkoutUrl: string;
  status: 'open' | 'completed' | 'abandoned' | 'recovered';
  recoveryEmailCount: number;
  lastRecoveryOffer: string;
  lastRecoverySentAt: string;
  createdAt: string;
  updatedAt: string;
}

interface ActivityAlertDoc {
  id: string;
  eventType:
    | 'cleanbi_scan'
    | 'cleanbi_email_unlock'
    | 'checkout_started'
    | 'purchase_completed'
    | 'abandoned_cart'
    | 'nda_signed'
    | 'lead_captured';
  title: string;
  summary: string;
  actorEmail: string;
  address: string;
  cleanbiGrade: string;
  cleanbiScore: number;
  amountCents: number;
  read: boolean;
  emailAlertStatus: 'sent' | 'skipped' | 'failed';
  createdAt: string;
}

interface RecoveryEmailLogDoc {
  id: string;
  templateKey: string;
  to: string;
  status: 'sent' | 'failed' | 'queued';
  createdAt: string;
}

interface AlertPreferencesState {
  alertEmail: string;
  webhookUrl: string;
  webhookEnabled: boolean;
  alertOnCleanbiScan: boolean;
  alertOnEmailUnlock: boolean;
  alertOnCheckoutStarted: boolean;
  alertOnPurchase: boolean;
  alertOnAbandonedCart: boolean;
  autoRecoverAbandonedCarts: boolean;
}

interface OfferPresetDefinition {
  id: OfferPresetId;
  label: string;
  headline: string;
  details: string;
  defaultPromoCode: string;
}

const OFFER_PRESETS: OfferPresetDefinition[] = [
  {
    id: 'bonus_credits',
    label: '2 Bonus CLEANBI™ Credits Free',
    headline: 'Complimentary 2 Bonus CLEANBI™ Location Credits',
    details:
      'Complete your order in the next 48 hours and reply to this email — we will add 2 extra CLEANBI™ location credits to your account at no additional charge.',
    defaultPromoCode: '',
  },
  {
    id: 'broker_sanity_check',
    label: '15-Min Pre-LOI Broker Sanity Check',
    headline: 'Complimentary 15-Min Pre-LOI Deal Sanity Check with Nick Kremers',
    details:
      'Finish your checkout and send over the store P&L or water bill — I will personally review the lease, utility ratio, and asking multiple with you before you submit an LOI.',
    defaultPromoCode: '',
  },
  {
    id: 'vip_discount',
    label: '15% Come-Back Courtesy Offer',
    headline: '15% Operator Courtesy Discount Reserved for 48 Hours',
    details:
      'Still comparing stores? Complete your WashBizHub underwriting access within 48 hours using your courtesy code below (or reply directly if you want us to apply it manually).',
    defaultPromoCode: 'COMEBACK15',
  },
  {
    id: 'custom',
    label: 'Custom Broker Note / Offer',
    headline: 'Direct Note from WashBizHub Deal Desk',
    details:
      'Saw you were underwriting a deal on WashBizHub — reply directly if you want a quick broker sanity check before completing your order.',
    defaultPromoCode: '',
  },
];

const RANGE_OPTIONS: { id: AnalyticsRange; label: string }[] = [
  { id: '24h', label: 'Last 24h' },
  { id: '7d', label: '7 Days' },
  { id: '30d', label: '30 Days' },
  { id: 'all', label: 'All Time' },
];

const EVENT_TYPE_LABELS: Record<ActivityAlertDoc['eventType'], string> = {
  cleanbi_scan: 'CLEANBI™ Analysis',
  cleanbi_email_unlock: 'Free Grade Unlock',
  checkout_started: 'Checkout Started',
  purchase_completed: 'Purchase Completed',
  abandoned_cart: 'Abandoned Cart',
  nda_signed: 'Mutual NDA Signed',
  lead_captured: 'Lead Captured',
};

const PRODUCT_TYPE_LABELS: Record<CheckoutCartDoc['productType'], string> = {
  pricing_tier: 'Report / Pro Plan',
  credit_pack: 'CLEANBI™ Credit Pack',
  template: 'Deal Template',
};

function formatCents(cents: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

function formatShortTimestamp(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  return new Date(ms).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function getCutoffMs(range: AnalyticsRange, nowMs: number): number {
  if (range === '24h') return nowMs - 24 * 60 * 60 * 1000;
  if (range === '7d') return nowMs - 7 * 24 * 60 * 60 * 1000;
  if (range === '30d') return nowMs - 30 * 24 * 60 * 60 * 1000;
  return 0;
}

function extractReferrerHost(referrer: string): string {
  if (!referrer) return 'Direct / Bookmark';
  try {
    const parsed = new URL(referrer);
    return parsed.hostname.replace(/^www\./, '') || 'Direct / Bookmark';
  } catch {
    return referrer.slice(0, 48) || 'Direct / Bookmark';
  }
}

interface DailyTrendPoint {
  dateKey: string;
  label: string;
  visits: number;
  scans: number;
  checkouts: number;
}

function ActivityChartTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: DailyTrendPoint }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0].payload;
  return (
    <div className="bg-white border border-slate-200 rounded-md px-3.5 py-2.5 text-xs text-[#0A1628] shadow-sm min-w-[184px]">
      <div className="font-semibold pb-1.5 mb-1.5 border-b border-slate-100">{pt.label}</div>
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-600">Website Visits</span>
          <span className="font-mono tabular-nums font-semibold text-[#0A1628]">{pt.visits}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-600">CLEANBI™ Scans</span>
          <span className="font-mono tabular-nums font-semibold text-[#2BB5B2]">{pt.scans}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-600">Checkouts Opened</span>
          <span className="font-mono tabular-nums font-semibold text-[#9A742B]">
            {pt.checkouts}
          </span>
        </div>
      </div>
    </div>
  );
}

export default function AnalyticsCommandView({ getIdToken }: AnalyticsCommandViewProps) {
  const [range, setRange] = useState<AnalyticsRange>('30d');
  const [visits, setVisits] = useState<SiteVisitDoc[]>([]);
  const [funnelEvents, setFunnelEvents] = useState<FunnelEventDoc[]>([]);
  const [carts, setCarts] = useState<CheckoutCartDoc[]>([]);
  const [alerts, setAlerts] = useState<ActivityAlertDoc[]>([]);
  const [recoveryLogs, setRecoveryLogs] = useState<RecoveryEmailLogDoc[]>([]);
  const [initialLoading, setInitialLoading] = useState<boolean>(true);

  // Cart Queue Filter & Search
  const [cartFilter, setCartFilter] = useState<CartFilter>('needs_outreach');
  const [cartSearch, setCartSearch] = useState<string>('');

  // Activity Stream Filter
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>('all');

  // Sweep & Test Feedback
  const [sweepingCarts, setSweepingCarts] = useState<boolean>(false);
  const [testingAlert, setTestingAlert] = useState<boolean>(false);
  const [markingAllRead, setMarkingAllRead] = useState<boolean>(false);
  const [actionBanner, setActionBanner] = useState<{
    tone: 'success' | 'error';
    message: string;
  } | null>(null);

  // Win-Back Offer Modal State
  const [selectedCart, setSelectedCart] = useState<CheckoutCartDoc | null>(null);
  const [offerPreset, setOfferPreset] = useState<OfferPresetId>('bonus_credits');
  const [offerHeadline, setOfferHeadline] = useState<string>(OFFER_PRESETS[0].headline);
  const [offerDetails, setOfferDetails] = useState<string>(OFFER_PRESETS[0].details);
  const [offerPromoCode, setOfferPromoCode] = useState<string>('');
  const [sendingOffer, setSendingOffer] = useState<boolean>(false);
  const [offerModalError, setOfferModalError] = useState<string | null>(null);

  // Real-Time Alert & Auto-Recovery Preferences
  const [preferences, setPreferences] = useState<AlertPreferencesState>({
    alertEmail: ADMIN_ALERT_EMAIL,
    webhookUrl: '',
    webhookEnabled: false,
    alertOnCleanbiScan: true,
    alertOnEmailUnlock: true,
    alertOnCheckoutStarted: true,
    alertOnPurchase: true,
    alertOnAbandonedCart: true,
    autoRecoverAbandonedCarts: true,
  });
  const [savingPreferences, setSavingPreferences] = useState<boolean>(false);
  const [preferencesFeedback, setPreferencesFeedback] = useState<{
    tone: 'success' | 'error';
    message: string;
  } | null>(null);

  const pushPreferencesToServer = useCallback(
    async (nextPrefs: AlertPreferencesState): Promise<boolean> => {
      const token = await getIdToken();
      if (!token) return false;
      const resp = await fetch('/api/analytics/alert-preferences', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          alertEmail: nextPrefs.alertEmail,
          alertOnCleanbiScan: nextPrefs.alertOnCleanbiScan,
          alertOnEmailUnlock: nextPrefs.alertOnEmailUnlock,
          alertOnCheckoutStarted: nextPrefs.alertOnCheckoutStarted,
          alertOnPurchase: nextPrefs.alertOnPurchase,
          alertOnAbandonedCart: nextPrefs.alertOnAbandonedCart,
          autoRecoverAbandonedCarts: nextPrefs.autoRecoverAbandonedCarts,
        }),
      });
      return resp.ok;
    },
    [getIdToken]
  );

  // Live Firestore subscriptions
  useEffect(() => {
    let resolvedCount = 0;
    const markResolved = () => {
      resolvedCount += 1;
      if (resolvedCount >= 4) {
        setInitialLoading(false);
      }
    };

    const visitsQuery = query(
      collection(db, 'site_visits'),
      where('workspaceScope', '==', WORKSPACE_SCOPE)
    );
    const funnelQuery = query(
      collection(db, 'funnel_events'),
      where('workspaceScope', '==', WORKSPACE_SCOPE)
    );
    const cartsQuery = query(
      collection(db, 'checkout_carts'),
      where('workspaceScope', '==', WORKSPACE_SCOPE)
    );
    const alertsQuery = query(
      collection(db, 'activity_alerts'),
      where('workspaceScope', '==', WORKSPACE_SCOPE)
    );
    const logsQuery = query(
      collection(db, 'email_logs'),
      where('workspaceScope', '==', WORKSPACE_SCOPE)
    );

    const unsubVisits = onSnapshot(
      visitsQuery,
      (snap) => {
        const rows: SiteVisitDoc[] = snap.docs
          .map((d) => {
            const data = d.data() as Record<string, unknown>;
            const rawDevice = String(data.deviceType ?? 'desktop');
            const deviceType: SiteVisitDoc['deviceType'] =
              rawDevice === 'mobile' || rawDevice === 'tablet' ? rawDevice : 'desktop';
            return {
              id: d.id,
              sessionId: String(data.sessionId ?? ''),
              path: String(data.path ?? '/'),
              referrer: String(data.referrer ?? ''),
              utmSource: String(data.utmSource ?? ''),
              utmMedium: String(data.utmMedium ?? ''),
              utmCampaign: String(data.utmCampaign ?? ''),
              deviceType,
              createdAt: timestampToIso(data.createdAt),
            };
          })
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setVisits(rows);
        markResolved();
      },
      (err) => {
        setInitialLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'site_visits');
      }
    );

    const unsubFunnel = onSnapshot(
      funnelQuery,
      (snap) => {
        const rows: FunnelEventDoc[] = snap.docs
          .map((d) => {
            const data = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              step: (data.step as FunnelEventDoc['step']) ?? 'address_submitted',
              tierId: String(data.tierId ?? ''),
              address: String(data.address ?? ''),
              cleanbiGrade: String(data.cleanbiGrade ?? ''),
              amountUsd: Number(data.amountUsd ?? 0),
              createdAt: timestampToIso(data.createdAt),
            };
          })
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setFunnelEvents(rows);
        markResolved();
      },
      (err) => {
        setInitialLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'funnel_events');
      }
    );

    const unsubCarts = onSnapshot(
      cartsQuery,
      (snap) => {
        const rows: CheckoutCartDoc[] = snap.docs
          .map((d) => {
            const data = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              stripeSessionId: String(data.stripeSessionId ?? d.id),
              customerEmail: String(data.customerEmail ?? ''),
              customerName: String(data.customerName ?? ''),
              customerUid: String(data.customerUid ?? ''),
              productType: (data.productType as CheckoutCartDoc['productType']) ?? 'pricing_tier',
              itemId: String(data.itemId ?? ''),
              itemName: String(data.itemName ?? 'WashBizHub Order'),
              amountCents: Number(data.amountCents ?? 0),
              address: String(data.address ?? ''),
              checkoutUrl: String(data.checkoutUrl ?? ''),
              status: (data.status as CheckoutCartDoc['status']) ?? 'open',
              recoveryEmailCount: Number(data.recoveryEmailCount ?? 0),
              lastRecoveryOffer: String(data.lastRecoveryOffer ?? ''),
              lastRecoverySentAt: String(data.lastRecoverySentAt ?? ''),
              createdAt: timestampToIso(data.createdAt),
              updatedAt: timestampToIso(data.updatedAt),
            };
          })
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setCarts(rows);
        markResolved();
      },
      (err) => {
        setInitialLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'checkout_carts');
      }
    );

    const unsubAlerts = onSnapshot(
      alertsQuery,
      (snap) => {
        const rows: ActivityAlertDoc[] = snap.docs
          .map((d) => {
            const data = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              eventType: (data.eventType as ActivityAlertDoc['eventType']) ?? 'cleanbi_scan',
              title: String(data.title ?? ''),
              summary: String(data.summary ?? ''),
              actorEmail: String(data.actorEmail ?? ''),
              address: String(data.address ?? ''),
              cleanbiGrade: String(data.cleanbiGrade ?? ''),
              cleanbiScore: Number(data.cleanbiScore ?? 0),
              amountCents: Number(data.amountCents ?? 0),
              read: Boolean(data.read),
              emailAlertStatus:
                (data.emailAlertStatus as ActivityAlertDoc['emailAlertStatus']) ?? 'skipped',
              createdAt: timestampToIso(data.createdAt),
            };
          })
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setAlerts(rows);
        markResolved();
      },
      (err) => {
        setInitialLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'activity_alerts');
      }
    );

    const unsubLogs = onSnapshot(
      logsQuery,
      (snap) => {
        const rows: RecoveryEmailLogDoc[] = snap.docs
          .map((d) => {
            const data = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              templateKey: String(data.templateKey ?? ''),
              to: String(data.to ?? ''),
              status: (data.status as RecoveryEmailLogDoc['status']) ?? 'sent',
              createdAt: timestampToIso(data.createdAt),
            };
          })
          .filter((r) => r.templateKey === 'abandoned_cart_recovery');
        setRecoveryLogs(rows);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'email_logs');
      }
    );

    const unsubSettings = onSnapshot(
      doc(db, 'broker_settings', 'lead_routing'),
      (snap) => {
        if (!snap.exists()) return;
        const d = snap.data() as Record<string, unknown>;
        const next: AlertPreferencesState = {
          alertEmail: String(d.alertEmail ?? ADMIN_ALERT_EMAIL),
          webhookUrl: String(d.webhookUrl ?? ''),
          webhookEnabled: Boolean(d.webhookEnabled),
          alertOnCleanbiScan:
            typeof d.alertOnCleanbiScan === 'boolean' ? d.alertOnCleanbiScan : true,
          alertOnEmailUnlock:
            typeof d.alertOnEmailUnlock === 'boolean' ? d.alertOnEmailUnlock : true,
          alertOnCheckoutStarted:
            typeof d.alertOnCheckoutStarted === 'boolean' ? d.alertOnCheckoutStarted : true,
          alertOnPurchase: typeof d.alertOnPurchase === 'boolean' ? d.alertOnPurchase : true,
          alertOnAbandonedCart:
            typeof d.alertOnAbandonedCart === 'boolean' ? d.alertOnAbandonedCart : true,
          autoRecoverAbandonedCarts:
            typeof d.autoRecoverAbandonedCarts === 'boolean'
              ? d.autoRecoverAbandonedCarts
              : true,
        };
        setPreferences(next);
        void pushPreferencesToServer(next).catch(() => undefined);
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, 'broker_settings/lead_routing');
      }
    );

    return () => {
      unsubVisits();
      unsubFunnel();
      unsubCarts();
      unsubAlerts();
      unsubLogs();
      unsubSettings();
    };
  }, [pushPreferencesToServer]);

  // Also fetch runtime server preferences on mount if Firestore doc wasn't written yet
  useEffect(() => {
    let cancelled = false;
    async function fetchServerPrefs() {
      try {
        const token = await getIdToken();
        if (!token) return;
        const resp = await fetch('/api/analytics/alert-preferences', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!resp.ok || cancelled) return;
        const data = (await resp.json()) as {
          preferences?: Partial<AlertPreferencesState>;
        };
        if (data.preferences && !cancelled) {
          setPreferences((prev) => ({
            ...prev,
            alertEmail: data.preferences?.alertEmail || prev.alertEmail,
            alertOnCleanbiScan:
              typeof data.preferences?.alertOnCleanbiScan === 'boolean'
                ? data.preferences.alertOnCleanbiScan
                : prev.alertOnCleanbiScan,
            alertOnEmailUnlock:
              typeof data.preferences?.alertOnEmailUnlock === 'boolean'
                ? data.preferences.alertOnEmailUnlock
                : prev.alertOnEmailUnlock,
            alertOnCheckoutStarted:
              typeof data.preferences?.alertOnCheckoutStarted === 'boolean'
                ? data.preferences.alertOnCheckoutStarted
                : prev.alertOnCheckoutStarted,
            alertOnPurchase:
              typeof data.preferences?.alertOnPurchase === 'boolean'
                ? data.preferences.alertOnPurchase
                : prev.alertOnPurchase,
            alertOnAbandonedCart:
              typeof data.preferences?.alertOnAbandonedCart === 'boolean'
                ? data.preferences.alertOnAbandonedCart
                : prev.alertOnAbandonedCart,
            autoRecoverAbandonedCarts:
              typeof data.preferences?.autoRecoverAbandonedCarts === 'boolean'
                ? data.preferences.autoRecoverAbandonedCarts
                : prev.autoRecoverAbandonedCarts,
          }));
        }
      } catch {
        // Non-blocking fallback
      }
    }
    void fetchServerPrefs();
    return () => {
      cancelled = true;
    };
  }, [getIdToken]);

  const nowMs = Date.now();
  const cutoffMs = getCutoffMs(range, nowMs);

  const rangeVisits = useMemo(
    () =>
      cutoffMs === 0
        ? visits
        : visits.filter((v) => {
            const ms = Date.parse(v.createdAt);
            return Number.isFinite(ms) && ms >= cutoffMs;
          }),
    [visits, cutoffMs]
  );

  const rangeFunnel = useMemo(
    () =>
      cutoffMs === 0
        ? funnelEvents
        : funnelEvents.filter((f) => {
            const ms = Date.parse(f.createdAt);
            return Number.isFinite(ms) && ms >= cutoffMs;
          }),
    [funnelEvents, cutoffMs]
  );

  const rangeCarts = useMemo(
    () =>
      cutoffMs === 0
        ? carts
        : carts.filter((c) => {
            const ms = Date.parse(c.createdAt);
            return Number.isFinite(ms) && ms >= cutoffMs;
          }),
    [carts, cutoffMs]
  );

  const rangeAlerts = useMemo(
    () =>
      cutoffMs === 0
        ? alerts
        : alerts.filter((a) => {
            const ms = Date.parse(a.createdAt);
            return Number.isFinite(ms) && ms >= cutoffMs;
          }),
    [alerts, cutoffMs]
  );

  const rangeRecoveryLogs = useMemo(
    () =>
      cutoffMs === 0
        ? recoveryLogs
        : recoveryLogs.filter((l) => {
            const ms = Date.parse(l.createdAt);
            return Number.isFinite(ms) && ms >= cutoffMs;
          }),
    [recoveryLogs, cutoffMs]
  );

  // Core KPI Summary Calculations
  const kpis = useMemo(() => {
    const uniqueSessions = new Set(rangeVisits.map((v) => v.sessionId).filter(Boolean)).size;
    const cleanbiScansAlertCount = rangeAlerts.filter(
      (a) => a.eventType === 'cleanbi_scan'
    ).length;
    const funnelGradeCount = rangeFunnel.filter((f) => f.step === 'free_grade_viewed').length;
    const totalCleanbiAnalyses = Math.max(cleanbiScansAlertCount, funnelGradeCount);
    const emailUnlocks = rangeAlerts.filter((a) => a.eventType === 'cleanbi_email_unlock').length;

    const totalCarts = rangeCarts.length;
    const totalPipelineCents = rangeCarts.reduce((sum, c) => sum + c.amountCents, 0);

    const paidCarts = rangeCarts.filter(
      (c) => c.status === 'completed' || c.status === 'recovered'
    );
    const recoveredCarts = rangeCarts.filter((c) => c.status === 'recovered');
    const paidRevenueCents = paidCarts.reduce((sum, c) => sum + c.amountCents, 0);
    const recoveredRevenueCents = recoveredCarts.reduce((sum, c) => sum + c.amountCents, 0);

    // Carts that are explicitly abandoned OR open > 30 mins without completion
    const thirtyMinAgo = Date.now() - 30 * 60 * 1000;
    const atRiskCarts = rangeCarts.filter((c) => {
      if (c.status === 'abandoned') return true;
      if (c.status === 'open') {
        const createdMs = Date.parse(c.createdAt);
        return !Number.isFinite(createdMs) || createdMs <= thirtyMinAgo;
      }
      return false;
    });
    const atRiskCents = atRiskCarts.reduce((sum, c) => sum + c.amountCents, 0);
    const abandonmentRate =
      totalCarts > 0
        ? Math.round(((totalCarts - paidCarts.length) / totalCarts) * 1000) / 10
        : 0;

    const outreachSentCount = Math.max(
      rangeRecoveryLogs.filter((l) => l.status === 'sent').length,
      rangeCarts.reduce((sum, c) => sum + c.recoveryEmailCount, 0)
    );

    return {
      pageviews: rangeVisits.length,
      uniqueSessions,
      totalCleanbiAnalyses,
      emailUnlocks,
      totalCarts,
      totalPipelineCents,
      paidCount: paidCarts.length,
      paidRevenueCents,
      recoveredCount: recoveredCarts.length,
      recoveredRevenueCents,
      atRiskCount: atRiskCarts.length,
      atRiskCents,
      abandonmentRate,
      outreachSentCount,
    };
  }, [rangeVisits, rangeAlerts, rangeFunnel, rangeCarts, rangeRecoveryLogs]);

  // Conversion Funnel Steps
  const conversionSteps = useMemo(() => {
    const visitsCount = rangeVisits.length;
    const addressSubmittedCount = Math.max(
      rangeFunnel.filter((f) => f.step === 'address_submitted').length,
      kpis.totalCleanbiAnalyses
    );
    const gradeViewedCount = kpis.totalCleanbiAnalyses;
    const checkoutsStarted = Math.max(
      rangeCarts.length,
      rangeFunnel.filter((f) => f.step === 'checkout_clicked').length
    );
    const purchasesCompleted = Math.max(
      kpis.paidCount,
      rangeFunnel.filter((f) => f.step === 'purchase_completed').length
    );

    const maxCount = Math.max(
      1,
      visitsCount,
      addressSubmittedCount,
      gradeViewedCount,
      checkoutsStarted,
      purchasesCompleted
    );

    const raw = [
      { id: 'visits', label: 'Website Visits', count: visitsCount },
      { id: 'submitted', label: 'Address Submitted', count: addressSubmittedCount },
      { id: 'graded', label: 'CLEANBI™ Grade Run', count: gradeViewedCount },
      { id: 'checkout', label: 'Checkout Started', count: checkoutsStarted },
      { id: 'purchased', label: 'Purchase Completed', count: purchasesCompleted },
    ];

    return raw.map((step, idx) => {
      const prev = idx > 0 ? raw[idx - 1].count : step.count;
      const stepConversion =
        idx === 0
          ? 100
          : prev > 0
            ? Math.min(100, Math.round((step.count / prev) * 1000) / 10)
            : 0;
      const barWidthPercent = Math.max(
        step.count > 0 ? 4 : 0,
        Math.round((step.count / maxCount) * 100)
      );
      return {
        ...step,
        stepConversion,
        barWidthPercent,
      };
    });
  }, [rangeVisits.length, rangeFunnel, kpis.totalCleanbiAnalyses, kpis.paidCount, rangeCarts.length]);

  // Daily Activity Trend Series (14 days or 7 days based on range)
  const dailySeries = useMemo<DailyTrendPoint[]>(() => {
    const daysCount = range === '24h' ? 2 : range === '7d' ? 7 : 14;
    const buckets = new Map<string, DailyTrendPoint>();
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    for (let i = daysCount - 1; i >= 0; i -= 1) {
      const d = new Date(today.getTime() - i * 24 * 60 * 60 * 1000);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      buckets.set(key, {
        dateKey: key,
        label,
        visits: 0,
        scans: 0,
        checkouts: 0,
      });
    }

    for (const v of visits) {
      const key = v.createdAt.slice(0, 10);
      const bucket = buckets.get(key);
      if (bucket) bucket.visits += 1;
    }

    for (const a of alerts) {
      if (a.eventType !== 'cleanbi_scan') continue;
      const key = a.createdAt.slice(0, 10);
      const bucket = buckets.get(key);
      if (bucket) bucket.scans += 1;
    }

    for (const c of carts) {
      const key = c.createdAt.slice(0, 10);
      const bucket = buckets.get(key);
      if (bucket) bucket.checkouts += 1;
    }

    return Array.from(buckets.values());
  }, [range, visits, alerts, carts]);

  // Top Pages, Referrers / UTM Sources & Device Breakdown
  const trafficBreakdown = useMemo(() => {
    const pageCounts = new Map<string, number>();
    const sourceCounts = new Map<string, number>();
    let desktop = 0;
    let mobile = 0;
    let tablet = 0;

    for (const v of rangeVisits) {
      pageCounts.set(v.path || '/', (pageCounts.get(v.path || '/') ?? 0) + 1);
      const sourceLabel = v.utmSource
        ? `${v.utmSource}${v.utmMedium ? ` / ${v.utmMedium}` : ''}`
        : extractReferrerHost(v.referrer);
      sourceCounts.set(sourceLabel, (sourceCounts.get(sourceLabel) ?? 0) + 1);

      if (v.deviceType === 'mobile') mobile += 1;
      else if (v.deviceType === 'tablet') tablet += 1;
      else desktop += 1;
    }

    const total = Math.max(1, rangeVisits.length);
    const topPages = Array.from(pageCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([path, count]) => ({
        path,
        count,
        sharePercent: Math.round((count / total) * 1000) / 10,
      }));

    const topSources = Array.from(sourceCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([source, count]) => ({
        source,
        count,
        sharePercent: Math.round((count / total) * 1000) / 10,
      }));

    return {
      topPages,
      topSources,
      desktopPercent: rangeVisits.length > 0 ? Math.round((desktop / total) * 100) : 0,
      mobilePercent: rangeVisits.length > 0 ? Math.round((mobile / total) * 100) : 0,
      tabletPercent: rangeVisits.length > 0 ? Math.round((tablet / total) * 100) : 0,
    };
  }, [rangeVisits]);

  // Filtered Carts Queue
  const filteredCarts = useMemo(() => {
    const q = cartSearch.trim().toLowerCase();
    return carts.filter((cart) => {
      if (cartFilter === 'needs_outreach') {
        if (cart.status === 'completed' || cart.status === 'recovered') return false;
      } else if (cartFilter === 'completed_recovered') {
        if (cart.status !== 'completed' && cart.status !== 'recovered') return false;
      }

      if (!q) return true;
      return (
        cart.customerEmail.toLowerCase().includes(q) ||
        cart.customerName.toLowerCase().includes(q) ||
        cart.itemName.toLowerCase().includes(q) ||
        cart.address.toLowerCase().includes(q) ||
        cart.stripeSessionId.toLowerCase().includes(q)
      );
    });
  }, [carts, cartFilter, cartSearch]);

  // Filtered Activity Alerts Stream
  const filteredAlerts = useMemo(() => {
    return rangeAlerts.filter((a) => {
      if (activityFilter === 'unread') return !a.read;
      if (activityFilter === 'cleanbi') {
        return a.eventType === 'cleanbi_scan' || a.eventType === 'cleanbi_email_unlock';
      }
      if (activityFilter === 'revenue') {
        return (
          a.eventType === 'checkout_started' ||
          a.eventType === 'purchase_completed' ||
          a.eventType === 'abandoned_cart' ||
          a.eventType === 'nda_signed'
        );
      }
      return true;
    });
  }, [rangeAlerts, activityFilter]);

  const unreadAlertsCount = useMemo(
    () => alerts.filter((a) => !a.read).length,
    [alerts]
  );

  function openOfferModal(cart: CheckoutCartDoc): void {
    const defaultPreset = OFFER_PRESETS[0];
    setSelectedCart(cart);
    setOfferPreset(defaultPreset.id);
    setOfferHeadline(defaultPreset.headline);
    setOfferDetails(defaultPreset.details);
    setOfferPromoCode(defaultPreset.defaultPromoCode);
    setOfferModalError(null);
  }

  function handleSelectPreset(presetId: OfferPresetId): void {
    const found = OFFER_PRESETS.find((p) => p.id === presetId) ?? OFFER_PRESETS[0];
    setOfferPreset(found.id);
    setOfferHeadline(found.headline);
    setOfferDetails(found.details);
    setOfferPromoCode(found.defaultPromoCode);
  }

  async function handleSendWinBackOffer(e: React.FormEvent<HTMLFormElement>): Promise<void> {
    e.preventDefault();
    if (!selectedCart || sendingOffer) return;

    setSendingOffer(true);
    setOfferModalError(null);
    try {
      const token = await getIdToken();
      if (!token) {
        setOfferModalError('Admin Firebase session token unavailable.');
        return;
      }

      const resp = await fetch('/api/analytics/abandoned-cart/recover', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          cartId: selectedCart.stripeSessionId,
          presetId: offerPreset,
          customHeadline: offerHeadline.trim(),
          customDetails: offerDetails.trim(),
          promoCode: offerPromoCode.trim(),
        }),
      });

      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };

      if (!resp.ok || !data.ok) {
        setOfferModalError(data.error || 'Could not dispatch win-back email.');
        return;
      }

      const recipient = selectedCart.customerEmail;
      setSelectedCart(null);
      setActionBanner({
        tone: 'success',
        message: `Win-back offer emailed to ${recipient} and logged in email_logs.`,
      });
    } catch {
      setOfferModalError('Network error calling /api/analytics/abandoned-cart/recover.');
    } finally {
      setSendingOffer(false);
    }
  }

  async function handleSweepAbandonedCarts(): Promise<void> {
    if (sweepingCarts) return;
    setSweepingCarts(true);
    setActionBanner(null);
    try {
      const token = await getIdToken();
      if (!token) {
        setActionBanner({
          tone: 'error',
          message: 'Admin Firebase session token unavailable.',
        });
        return;
      }

      const resp = await fetch('/api/analytics/abandoned-cart/sweep', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          minAgeMinutes: 30,
          presetId: 'bonus_credits',
          sendRecoveryEmails: true,
        }),
      });

      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        scanned?: number;
        newlyAbandoned?: number;
        recoveryEmailsSent?: number;
        skippedUnsubscribed?: number;
        failedEmails?: number;
        error?: string;
      };

      if (!resp.ok || !data.ok) {
        setActionBanner({
          tone: 'error',
          message: data.error || 'Abandoned cart sweep failed.',
        });
        return;
      }

      setActionBanner({
        tone: 'success',
        message: `Cart sweep complete: scanned ${data.scanned ?? 0} session(s), flagged ${
          data.newlyAbandoned ?? 0
        } abandoned, sent ${data.recoveryEmailsSent ?? 0} win-back offer(s).`,
      });
    } catch {
      setActionBanner({
        tone: 'error',
        message: 'Could not reach POST /api/analytics/abandoned-cart/sweep.',
      });
    } finally {
      setSweepingCarts(false);
    }
  }

  async function handleSendTestActivityAlert(): Promise<void> {
    if (testingAlert) return;
    setTestingAlert(true);
    setActionBanner(null);
    try {
      const token = await getIdToken();
      if (!token) {
        setActionBanner({
          tone: 'error',
          message: 'Admin Firebase session token unavailable.',
        });
        return;
      }

      const resp = await fetch('/api/analytics/alerts/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        emailDelivered?: boolean;
        emailStatus?: string;
        errorMessage?: string;
        error?: string;
      };

      if (!resp.ok || !data.ok) {
        setActionBanner({
          tone: 'error',
          message: data.error || 'Test alert request failed.',
        });
        return;
      }

      setActionBanner({
        tone: 'success',
        message: data.emailDelivered
          ? `Live CLEANBI™ alert recorded and emailed to ${preferences.alertEmail}.`
          : `Live CLEANBI™ alert recorded in feed (email status: ${
              data.emailStatus ?? 'skipped'
            }${data.errorMessage ? ` — ${data.errorMessage}` : ''}).`,
      });
    } catch {
      setActionBanner({
        tone: 'error',
        message: 'Could not reach POST /api/analytics/alerts/test.',
      });
    } finally {
      setTestingAlert(false);
    }
  }

  async function handleMarkAlertRead(alertId: string): Promise<void> {
    try {
      await updateDoc(doc(db, 'activity_alerts', alertId), {
        read: true,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `activity_alerts/${alertId}`);
    }
  }

  async function handleMarkAllAlertsRead(): Promise<void> {
    const unread = alerts.filter((a) => !a.read);
    if (unread.length === 0 || markingAllRead) return;
    setMarkingAllRead(true);
    try {
      const CHUNK = 400;
      for (let i = 0; i < unread.length; i += CHUNK) {
        const batch = writeBatch(db);
        for (const item of unread.slice(i, i + CHUNK)) {
          batch.update(doc(db, 'activity_alerts', item.id), {
            read: true,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'activity_alerts');
    } finally {
      setMarkingAllRead(false);
    }
  }

  async function handleSavePreferences(next: AlertPreferencesState): Promise<void> {
    const trimmedEmail = next.alertEmail.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@') || trimmedEmail.length > 160) {
      setPreferencesFeedback({
        tone: 'error',
        message: 'Enter a valid alert recipient email address (3–160 characters).',
      });
      return;
    }

    const sanitized: AlertPreferencesState = {
      ...next,
      alertEmail: trimmedEmail,
      webhookUrl: next.webhookUrl.trim().slice(0, 500),
    };

    setPreferences(sanitized);
    setSavingPreferences(true);
    setPreferencesFeedback(null);
    try {
      const serverOk = await pushPreferencesToServer(sanitized);
      await setDoc(doc(db, 'broker_settings', 'lead_routing'), {
        id: 'lead_routing',
        workspaceScope: WORKSPACE_SCOPE,
        alertEmail: sanitized.alertEmail,
        webhookUrl: sanitized.webhookUrl,
        webhookEnabled: sanitized.webhookEnabled,
        alertOnCleanbiScan: sanitized.alertOnCleanbiScan,
        alertOnEmailUnlock: sanitized.alertOnEmailUnlock,
        alertOnCheckoutStarted: sanitized.alertOnCheckoutStarted,
        alertOnPurchase: sanitized.alertOnPurchase,
        alertOnAbandonedCart: sanitized.alertOnAbandonedCart,
        autoRecoverAbandonedCarts: sanitized.autoRecoverAbandonedCarts,
        updatedAt: serverTimestamp(),
      });
      setPreferencesFeedback({
        tone: serverOk ? 'success' : 'error',
        message: serverOk
          ? 'Alert routing & auto-recovery preferences saved.'
          : 'Saved to Firestore, but server runtime sync returned an error.',
      });
    } catch (err) {
      setPreferencesFeedback({
        tone: 'error',
        message: 'Failed to save alert preferences.',
      });
      handleFirestoreError(err, OperationType.WRITE, 'broker_settings/lead_routing');
    } finally {
      setSavingPreferences(false);
    }
  }

  function handleTogglePreference(
    key: keyof Omit<AlertPreferencesState, 'alertEmail' | 'webhookUrl' | 'webhookEnabled'>
  ): void {
    const next = {
      ...preferences,
      [key]: !preferences[key],
    };
    void handleSavePreferences(next);
  }

  return (
    <div className="space-y-8" data-testid="analytics-command-view">
      {/* Header + Timeframe Selector + Primary Cart Sweep CTA */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <div className="text-xs font-semibold text-[#2BB5B2]">
            Revenue, Traffic &amp; Real-Time Telemetry
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0A1628] mt-0.5">
            Analytics &amp; Abandoned Cart Recovery
          </h1>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            Monitor website visits, CLEANBI&trade; property scans, Stripe checkouts, completed
            purchases, and send 1-click win-back offers to recover abandoned carts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div
            role="tablist"
            aria-label="Analytics timeframe"
            className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-md"
          >
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={range === opt.id}
                onClick={() => setRange(opt.id)}
                className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 ${
                  range === opt.id
                    ? 'bg-white text-[#0A1628] shadow-xs'
                    : 'text-slate-600 hover:text-[#0A1628]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void handleSweepAbandonedCarts()}
            disabled={sweepingCarts}
            data-testid="button-sweep-carts"
            className="min-h-[38px] px-4 py-2 rounded-md bg-[#0A1628] hover:bg-[#1D3461] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-[#C8A661] ${sweepingCarts ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>
              {sweepingCarts ? 'Sweeping Stale Carts...' : 'Sweep & Recover Abandoned Carts'}
            </span>
          </button>
        </div>
      </div>

      {actionBanner && (
        <div
          role="status"
          className={`px-4 py-3 rounded-lg border text-xs flex items-center justify-between gap-3 ${
            actionBanner.tone === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <span className="font-medium">{actionBanner.message}</span>
          <button
            type="button"
            onClick={() => setActionBanner(null)}
            className="text-slate-500 hover:text-slate-800 shrink-0"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* 6-Metric High-Density KPI Strip */}
      <section
        aria-label="Key funnel and revenue metrics"
        className="grid grid-cols-2 lg:grid-cols-6 border border-slate-200 rounded-lg divide-y lg:divide-y-0 sm:divide-x divide-slate-200 bg-white"
      >
        <div className="p-4">
          <div className="text-xs font-medium text-slate-500">Website Visits</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#0A1628]">
            {initialLoading ? '—' : kpis.pageviews.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {kpis.uniqueSessions.toLocaleString()} unique session
            {kpis.uniqueSessions === 1 ? '' : 's'}
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs font-medium text-slate-500">CLEANBI&trade; Analyses</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#0A1628]">
            {initialLoading ? '—' : kpis.totalCleanbiAnalyses.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {kpis.emailUnlocks} email unlock{kpis.emailUnlocks === 1 ? '' : 's'}
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs font-medium text-slate-500">Checkouts Started</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#0A1628]">
            {initialLoading ? '—' : kpis.totalCarts.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {formatCents(kpis.totalPipelineCents)} gross pipeline
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs font-medium text-slate-500">Completed Revenue</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-emerald-700">
            {initialLoading ? '—' : formatCents(kpis.paidRevenueCents)}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {kpis.paidCount} paid order{kpis.paidCount === 1 ? '' : 's'}
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs font-medium text-slate-500">Abandoned / At Risk</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-amber-700">
            {initialLoading ? '—' : formatCents(kpis.atRiskCents)}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {kpis.atRiskCount} cart{kpis.atRiskCount === 1 ? '' : 's'} &middot;{' '}
            {kpis.abandonmentRate.toFixed(1)}% drop
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs font-medium text-slate-500">Win-Back Outreach</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#1D3461]">
            {initialLoading ? '—' : kpis.outreachSentCount.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-emerald-700 font-mono tabular-nums">
            {kpis.recoveredCount} recovered ({formatCents(kpis.recoveredRevenueCents)})
          </div>
        </div>
      </section>

      {/* Conversion Funnel + Daily Activity Chart */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-5 border border-slate-200 rounded-lg bg-white p-5 flex flex-col justify-between space-y-5">
          <div>
            <h2 className="text-base font-bold text-[#0A1628]">Full-Funnel Conversion</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Step-to-step progression from public site arrival through paid checkout.
            </p>
          </div>

          <div className="space-y-3.5">
            {conversionSteps.map((step, index) => (
              <div key={step.id} className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-3 text-xs">
                  <span className="font-medium text-[#0A1628]">
                    0{index + 1}. {step.label}
                  </span>
                  <span className="font-mono tabular-nums text-slate-600">
                    <strong className="text-[#0A1628]">{step.count.toLocaleString()}</strong>
                    {index > 0 ? ` · ${step.stepConversion.toFixed(1)}% step` : ''}
                  </span>
                </div>
                <div className="h-2 w-full bg-slate-100 rounded overflow-hidden">
                  <div
                    className={`h-full rounded transition-opacity ${
                      step.id === 'purchased'
                        ? 'bg-emerald-600'
                        : step.id === 'checkout'
                          ? 'bg-[#C8A661]'
                          : 'bg-[#0A1628]'
                    }`}
                    style={{ width: `${step.barWidthPercent}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500 font-mono tabular-nums">
            <span>Devices</span>
            <span>
              Desktop {trafficBreakdown.desktopPercent}% &middot; Mobile{' '}
              {trafficBreakdown.mobilePercent}% &middot; Tablet {trafficBreakdown.tabletPercent}%
            </span>
          </div>
        </div>

        <div className="lg:col-span-7 border border-slate-200 rounded-lg bg-white p-5 flex flex-col justify-between space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#0A1628]">
                Daily Visits, CLEANBI&trade; Scans &amp; Checkouts
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Side-by-side daily volume across top-of-funnel traffic and checkout intent.
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-600 shrink-0">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#0A1628] inline-block" />
                <span>Visits</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#2BB5B2] inline-block" />
                <span>CLEANBI™</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#C8A661] inline-block" />
                <span>Checkouts</span>
              </span>
            </div>
          </div>

          <div className="h-[240px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart data={dailySeries} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#475569' }}
                  axisLine={{ stroke: '#CBD5E1' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{
                    fontSize: 11,
                    fill: '#0A1628',
                    fontFamily: 'Schibsted Grotesk Variable, system-ui, sans-serif',
                  }}
                  axisLine={false}
                  tickLine={false}
                  width={36}
                />
                <Tooltip
                  isAnimationActive={false}
                  content={<ActivityChartTooltip />}
                  cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
                />
                <Bar dataKey="visits" name="Visits" fill="#0A1628" radius={[2, 2, 0, 0]} />
                <Bar dataKey="scans" name="CLEANBI™ Scans" fill="#2BB5B2" radius={[2, 2, 0, 0]} />
                <Bar dataKey="checkouts" name="Checkouts" fill="#C8A661" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Top Public Pages & Traffic Sources */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="border border-slate-200 rounded-lg bg-white overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0A1628]">Top Visited Public Pages</h2>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {rangeVisits.length} total views
            </span>
          </div>
          {trafficBreakdown.topPages.length === 0 ? (
            <div className="p-6 text-xs text-slate-500">
              Public pageviews appear automatically as visitors browse the homepage, calculators,
              marketplace, funding hub, and blog.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 px-5 font-medium">Route</th>
                  <th className="py-2.5 px-4 font-medium text-right">Views</th>
                  <th className="py-2.5 px-5 font-medium text-right">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {trafficBreakdown.topPages.map((row) => (
                  <tr key={row.path} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-5 font-mono text-[#0A1628]">{row.path}</td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-right text-[#0A1628] font-medium">
                      {row.count}
                    </td>
                    <td className="py-2.5 px-5 font-mono tabular-nums text-right text-slate-500">
                      {row.sharePercent.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="border border-slate-200 rounded-lg bg-white overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0A1628]">
              Top Referrers &amp; UTM Attribution
            </h2>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {trafficBreakdown.topSources.length} source
              {trafficBreakdown.topSources.length === 1 ? '' : 's'}
            </span>
          </div>
          {trafficBreakdown.topSources.length === 0 ? (
            <div className="p-6 text-xs text-slate-500">
              Referrer domains and <span className="font-mono">utm_source</span> parameters appear
              here as external campaigns drive traffic.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 px-5 font-medium">Source / Referrer</th>
                  <th className="py-2.5 px-4 font-medium text-right">Visits</th>
                  <th className="py-2.5 px-5 font-medium text-right">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {trafficBreakdown.topSources.map((row) => (
                  <tr key={row.source} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-5 font-medium text-[#0A1628] truncate max-w-[240px]">
                      {row.source}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-right text-[#0A1628] font-medium">
                      {row.count}
                    </td>
                    <td className="py-2.5 px-5 font-mono tabular-nums text-right text-slate-500">
                      {row.sharePercent.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Abandoned Carts & Win-Back Email Outreach Queue */}
      <section className="space-y-3" aria-label="Checkout sessions and abandoned cart outreach">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0A1628] flex items-center gap-2">
              <ShoppingCart className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
              <span>Checkouts, Purchases &amp; Abandoned Cart Win-Back Queue</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Send personalized incentives (bonus CLEANBI&trade; credits, 15-min broker deal
              review, or 15% courtesy discount) to bring buyers back to complete checkout.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={cartSearch}
                onChange={(e) => setCartSearch(e.target.value)}
                placeholder="Search buyer, product, address..."
                aria-label="Search checkout carts"
                className="min-h-[36px] pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#C8A661] w-56"
              />
            </div>

            <div className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-md">
              {(
                [
                  { id: 'needs_outreach', label: 'Open & Abandoned' },
                  { id: 'completed_recovered', label: 'Paid & Recovered' },
                  { id: 'all', label: 'All Sessions' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCartFilter(tab.id)}
                  className={`min-h-[34px] px-3 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 ${
                    cartFilter === tab.id
                      ? 'bg-[#0A1628] text-white'
                      : 'text-slate-600 hover:text-[#0A1628]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {initialLoading ? (
          <div className="border border-slate-200 rounded-lg bg-white divide-y divide-slate-100">
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="h-11 px-4 flex items-center justify-between gap-4">
                <div className="h-3 w-48 bg-slate-100 rounded animate-pulse" />
                <div className="h-3 w-32 bg-slate-100 rounded animate-pulse" />
                <div className="h-3 w-20 bg-slate-100 rounded animate-pulse" />
              </div>
            ))}
          </div>
        ) : filteredCarts.length === 0 ? (
          <InstitutionalEmptyState
            schematic="pipeline"
            compact
            eyebrow="Checkout & Cart Recovery"
            title={
              cartFilter === 'needs_outreach'
                ? 'No open or abandoned carts awaiting outreach'
                : 'No checkout sessions match your current filter'
            }
            description="Every Stripe Checkout session across CLEANBI™ reports, Pro subscriptions, templates, and credit packs appears here automatically with live fulfillment and win-back outreach controls."
            primaryAction={
              cartFilter !== 'all' || cartSearch
                ? {
                    label: 'Show All Checkout Sessions',
                    onClick: () => {
                      setCartFilter('all');
                      setCartSearch('');
                    },
                  }
                : undefined
            }
          />
        ) : (
          <div className="border border-slate-200 rounded-lg bg-white overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                  <th className="py-3 px-4 font-medium">Started</th>
                  <th className="py-3 px-4 font-medium">Customer</th>
                  <th className="py-3 px-4 font-medium">Product &amp; Target Property</th>
                  <th className="py-3 px-4 font-medium text-right">Amount</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">Win-Back Outreach</th>
                  <th className="py-3 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredCarts.map((cart) => {
                  const canSendOffer =
                    (cart.status === 'open' || cart.status === 'abandoned') &&
                    Boolean(cart.customerEmail) &&
                    cart.recoveryEmailCount < 3;

                  return (
                    <tr key={cart.id} className="hover:bg-slate-50/70 align-middle">
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {formatShortTimestamp(cart.createdAt)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#0A1628]">
                          {cart.customerEmail || 'Guest checkout'}
                        </div>
                        {cart.customerName && (
                          <div className="text-slate-500">{cart.customerName}</div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#0A1628]">{cart.itemName}</div>
                        <div className="text-slate-500">
                          {PRODUCT_TYPE_LABELS[cart.productType]}
                          {cart.address ? ` · ${cart.address}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums font-semibold text-right text-[#0A1628] whitespace-nowrap">
                        {formatCents(cart.amountCents)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {cart.status === 'recovered' ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Recovered</span>
                          </span>
                        ) : cart.status === 'completed' ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Completed</span>
                          </span>
                        ) : cart.status === 'abandoned' ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                            <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Abandoned</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Checkout Open</span>
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-mono tabular-nums text-[#0A1628]">
                          {cart.recoveryEmailCount} / 3 sent
                        </div>
                        {cart.lastRecoveryOffer && (
                          <div
                            className="text-slate-500 truncate max-w-[220px]"
                            title={cart.lastRecoveryOffer}
                          >
                            {cart.lastRecoveryOffer}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {canSendOffer ? (
                          <button
                            type="button"
                            onClick={() => openOfferModal(cart)}
                            data-testid={`button-recover-${cart.id}`}
                            className="min-h-[34px] px-3 py-1.5 rounded-md bg-[#0A1628] hover:bg-[#1D3461] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <Send className="w-3 h-3 text-[#C8A661]" aria-hidden="true" />
                            <span>Send Offer</span>
                          </button>
                        ) : cart.status === 'completed' || cart.status === 'recovered' ? (
                          <span className="text-slate-400">Paid</span>
                        ) : !cart.customerEmail ? (
                          <span className="text-slate-400">No email</span>
                        ) : (
                          <span className="text-slate-400 font-mono tabular-nums">Max sent</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Live Activity Stream & Real-Time Alert Configuration */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#0A1628] flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#2BB5B2]" aria-hidden="true" />
                <span>Live CLEANBI&trade; Scan &amp; Platform Activity Feed</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Every property graded on CLEANBI&trade;, email unlock, checkout, purchase, and NDA
                execution in real time.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {unreadAlertsCount > 0 && (
                <button
                  type="button"
                  onClick={() => void handleMarkAllAlertsRead()}
                  disabled={markingAllRead}
                  className="min-h-[34px] px-3 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0A1628] inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                  <span>Mark All Read ({unreadAlertsCount})</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleSendTestActivityAlert()}
                disabled={testingAlert}
                data-testid="button-send-test-alert"
                className="min-h-[34px] px-3 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0A1628] inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Mail className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                <span>{testingAlert ? 'Sending...' : 'Send Test Alert'}</span>
              </button>
            </div>
          </div>

          <div className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-md">
            {(
              [
                { id: 'all', label: 'All Activity' },
                { id: 'cleanbi', label: 'CLEANBI™ Scans' },
                { id: 'revenue', label: 'Checkouts & NDAs' },
                { id: 'unread', label: `Unread (${unreadAlertsCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActivityFilter(tab.id)}
                className={`min-h-[34px] px-3 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 ${
                  activityFilter === tab.id
                    ? 'bg-[#0A1628] text-white'
                    : 'text-slate-600 hover:text-[#0A1628]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {filteredAlerts.length === 0 ? (
            <InstitutionalEmptyState
              schematic="radar"
              compact
              eyebrow="Live Activity Feed"
              title="No activity alerts in this view yet"
              description="Run a CLEANBI™ location grade on the homepage or click Send Test Alert above to verify instant dashboard and inbox notifications."
              primaryAction={{
                label: 'Send Test CLEANBI™ Alert',
                onClick: () => void handleSendTestActivityAlert(),
              }}
            />
          ) : (
            <div className="border border-slate-200 rounded-lg bg-white divide-y divide-slate-200 max-h-[540px] overflow-y-auto">
              {filteredAlerts.map((item) => (
                <div
                  key={item.id}
                  className={`p-4 flex items-start justify-between gap-4 ${
                    item.read ? 'bg-white' : 'bg-slate-50/80'
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                      <span className="font-semibold text-[#2BB5B2]">
                        {EVENT_TYPE_LABELS[item.eventType]}
                      </span>
                      <span aria-hidden="true">&middot;</span>
                      <span className="font-mono tabular-nums">
                        {formatShortTimestamp(item.createdAt)}
                      </span>
                      {item.cleanbiGrade && (
                        <>
                          <span aria-hidden="true">&middot;</span>
                          <span className="font-mono tabular-nums font-semibold text-[#0A1628]">
                            Grade {item.cleanbiGrade} ({item.cleanbiScore}/100)
                          </span>
                        </>
                      )}
                      {item.amountCents > 0 && (
                        <>
                          <span aria-hidden="true">&middot;</span>
                          <span className="font-mono tabular-nums font-semibold text-emerald-700">
                            {formatCents(item.amountCents)}
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">&middot;</span>
                      <span>
                        Alert email:{' '}
                        <strong
                          className={
                            item.emailAlertStatus === 'sent'
                              ? 'text-emerald-700'
                              : item.emailAlertStatus === 'failed'
                                ? 'text-red-700'
                                : 'text-slate-600'
                          }
                        >
                          {item.emailAlertStatus}
                        </strong>
                      </span>
                    </div>

                    <div className="text-sm font-semibold text-[#0A1628]">{item.title}</div>
                    <p className="text-xs text-slate-600">{item.summary}</p>
                    {(item.actorEmail || item.address) && (
                      <div className="text-xs text-slate-500 font-mono">
                        {item.actorEmail ? item.actorEmail : 'Anonymous visitor'}
                        {item.address ? ` · ${item.address}` : ''}
                      </div>
                    )}
                  </div>

                  {!item.read && (
                    <button
                      type="button"
                      onClick={() => void handleMarkAlertRead(item.id)}
                      className="text-xs font-semibold text-[#0A1628] hover:text-[#2BB5B2] whitespace-nowrap shrink-0"
                    >
                      Mark read
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Real-Time Alert & Auto-Recovery Settings */}
        <div className="lg:col-span-5 border border-slate-200 rounded-lg bg-white p-5 space-y-5">
          <div>
            <h2 className="text-base font-bold text-[#0A1628]">
              Instant Alert &amp; Auto-Recovery Rules
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Choose which live visitor actions email your deal desk immediately and whether
              expired Stripe carts receive an automatic win-back offer.
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSavePreferences(preferences);
            }}
            className="space-y-3 pb-4 border-b border-slate-200"
          >
            <label
              htmlFor="alert-recipient-email"
              className="block text-xs font-medium text-slate-700"
            >
              Alert Destination Email
            </label>
            <div className="flex items-center gap-2">
              <input
                id="alert-recipient-email"
                type="email"
                required
                value={preferences.alertEmail}
                onChange={(e) =>
                  setPreferences((prev) => ({ ...prev, alertEmail: e.target.value }))
                }
                className="flex-1 min-h-[38px] px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
              />
              <button
                type="submit"
                disabled={savingPreferences}
                className="min-h-[38px] px-3.5 py-1.5 rounded-md bg-[#0A1628] hover:bg-[#1D3461] disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                {savingPreferences ? 'Saving...' : 'Save'}
              </button>
            </div>
          </form>

          <div className="divide-y divide-slate-100">
            {(
              [
                {
                  key: 'alertOnCleanbiScan',
                  label: 'CLEANBI™ Location Scan Alerts',
                  desc: 'Email alert when someone runs a CLEANBI™ address score (10-min per-property dedup).',
                },
                {
                  key: 'alertOnEmailUnlock',
                  label: 'CLEANBI™ Free Email Unlock Alerts',
                  desc: 'Email alert when a prospect enters their email to unlock Grades #2 & #3.',
                },
                {
                  key: 'alertOnCheckoutStarted',
                  label: 'Checkout Started Alerts',
                  desc: 'Email alert as soon as a buyer opens a Stripe Checkout session.',
                },
                {
                  key: 'alertOnPurchase',
                  label: 'Completed & Recovered Purchase Alerts',
                  desc: 'Email alert when Stripe confirms payment or a recovered cart converts.',
                },
                {
                  key: 'alertOnAbandonedCart',
                  label: 'Abandoned Cart Alerts',
                  desc: 'Email alert when a checkout session expires without payment.',
                },
                {
                  key: 'autoRecoverAbandonedCarts',
                  label: 'Auto-Send Win-Back Offer on Abandoned Checkout',
                  desc: 'Automatically email the 2 Bonus CLEANBI™ Credits offer when a Stripe session expires.',
                },
              ] as const
            ).map((row) => {
              const enabled = preferences[row.key];
              return (
                <div
                  key={row.key}
                  className="py-3 flex items-start justify-between gap-4 first:pt-0 last:pb-0"
                >
                  <div>
                    <div className="text-xs font-semibold text-[#0A1628]">{row.label}</div>
                    <p className="text-xs text-slate-500 mt-0.5">{row.desc}</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={enabled}
                    aria-label={row.label}
                    onClick={() => handleTogglePreference(row.key)}
                    className={`min-h-[28px] w-11 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                      enabled ? 'bg-[#0A1628] justify-end' : 'bg-slate-200 justify-start'
                    }`}
                  >
                    <span className="w-5 h-5 rounded-full bg-white shadow-xs block" />
                  </button>
                </div>
              );
            })}
          </div>

          {preferencesFeedback && (
            <div
              role="status"
              className={`p-3 rounded-md border text-xs ${
                preferencesFeedback.tone === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              {preferencesFeedback.message}
            </div>
          )}
        </div>
      </section>

      {/* Win-Back Offer Outreach Modal */}
      {selectedCart && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="winback-modal-title"
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-lg max-w-xl w-full overflow-hidden">
            <div className="px-6 py-4 bg-[#0A1628] text-white flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-medium text-[#C8A661]">
                  Abandoned Checkout Outreach
                </div>
                <h3 id="winback-modal-title" className="text-base font-bold mt-0.5">
                  Send Win-Back Offer to {selectedCart.customerEmail}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCart(null)}
                className="text-white/75 hover:text-white p-1"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSendWinBackOffer(e)} className="p-6 space-y-4">
              <div className="p-3.5 rounded-md bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-semibold text-[#0A1628]">{selectedCart.itemName}</span>
                  {selectedCart.address && (
                    <span className="text-slate-500"> &middot; {selectedCart.address}</span>
                  )}
                </div>
                <span className="font-mono tabular-nums font-bold text-[#0A1628]">
                  {formatCents(selectedCart.amountCents)}
                </span>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700">
                  Select Win-Back Incentive Preset
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {OFFER_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectPreset(preset.id)}
                      className={`p-2.5 rounded-md border text-left text-xs font-medium transition-colors ${
                        offerPreset === preset.id
                          ? 'border-[#0A1628] bg-[#0A1628] text-white'
                          : 'border-slate-200 bg-white text-[#0A1628] hover:bg-slate-50'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="offer-headline-input"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Offer Headline
                </label>
                <input
                  id="offer-headline-input"
                  type="text"
                  required
                  maxLength={160}
                  value={offerHeadline}
                  onChange={(e) => setOfferHeadline(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
              </div>

              <div>
                <label
                  htmlFor="offer-details-input"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Offer Message &amp; Call-to-Action Copy
                </label>
                <textarea
                  id="offer-details-input"
                  rows={3}
                  required
                  maxLength={800}
                  value={offerDetails}
                  onChange={(e) => setOfferDetails(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
              </div>

              <div>
                <label
                  htmlFor="offer-promo-input"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Courtesy Promo Code (Optional)
                </label>
                <input
                  id="offer-promo-input"
                  type="text"
                  maxLength={40}
                  value={offerPromoCode}
                  onChange={(e) =>
                    setOfferPromoCode(e.target.value.replace(/[^a-zA-Z0-9_-]/g, ''))
                  }
                  placeholder="e.g. COMEBACK15"
                  className="w-full min-h-[40px] px-3 py-2 text-sm font-mono border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
              </div>

              {offerModalError && (
                <div
                  role="alert"
                  className="p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-900"
                >
                  {offerModalError}
                </div>
              )}

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setSelectedCart(null)}
                  className="min-h-[40px] px-4 py-2 rounded-md border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={sendingOffer}
                  className="min-h-[40px] px-4 py-2 rounded-md bg-[#0A1628] hover:bg-[#1D3461] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-2"
                >
                  <Send className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                  <span>{sendingOffer ? 'Sending Offer...' : 'Send Win-Back Email'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
