import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Award,
  Bookmark,
  BookmarkCheck,
  Building2,
  Calculator,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Filter,
  Flame,
  Footprints,
  Globe,
  Loader2,
  MapPin,
  MessageSquare,
  Phone,
  Printer,
  Radar,
  RefreshCw,
  Save,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Star,
  Sun,
  Trash2,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { db, timestampToIso, WORKSPACE_SCOPE } from '../../lib/firebase';
import { saveBovHandoffSession } from '../BovValuationCalculatorView';
import { downloadScoutTearSheetPdf } from '../../lib/scoutTearSheetPdf';
import {
  buildFeelingOutTemplates,
  buildScoutGseIntakeUrl,
  buildScoutLeadsCsv,
  formatFullUsd,
  formatShortUsd,
  GSE_BROKER_EMAIL,
  GSE_BROKER_NAME,
  GSE_INTAKE_BASE_URL,
  GSE_TOLL_FREE_PHONE,
  OWNERSHIP_EVIDENCE_SOURCES,
  SCOUT_LEAD_STAGES,
  SCOUT_RADIUS_OPTIONS,
  SELLER_ARCHETYPES,
  WBH_BOV_URL,
  type OwnershipEvidenceSource,
  type ScoutLeadRecord,
  type ScoutLeadStage,
  type ScoutOwnershipEvidence,
  type ScoutRadiusMiles,
  type ScoutTargetResult,
  type ScoutTargetsResponse,
  type ScoutTerritorySummary,
  type SellerArchetype,
} from '../../../shared/schemas/dealScout';

interface DealScoutOutreachTabProps {
  getIdToken: () => Promise<string>;
  onNavigate?: (path: string) => void;
}

type SubView = 'scout' | 'pipeline';
type OutreachFormatTab = 'buyer_demand_match' | 'market_multiple_bov' | 'tear_sheet';
type CompetitionModeFilter = 'all' | 'high_squeeze' | 'low_monopoly';

const QUICK_TERRITORY_PRESETS = [
  'Fayetteville, AR',
  'Dallas, TX',
  'Houston, TX',
  'Atlanta, GA',
  'Phoenix, AZ',
  'Columbus, OH',
];

function safeExternalUrl(raw: string): string | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  try {
    const u = new URL(trimmed);
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
    return null;
  } catch {
    return null;
  }
}

function normalizeFirestoreScoutLead(
  id: string,
  d: Record<string, unknown>
): ScoutLeadRecord | null {
  const storeName = String(d.storeName ?? '').trim();
  if (!storeName) return null;
  const rawStage = String(d.stage ?? 'Scouted');
  const stage: ScoutLeadStage = SCOUT_LEAD_STAGES.includes(rawStage as ScoutLeadStage)
    ? (rawStage as ScoutLeadStage)
    : 'Scouted';
  const rawArch = String(d.sellerArchetype ?? 'Burned-Out Value-Add');
  const sellerArchetype: SellerArchetype = SELLER_ARCHETYPES.includes(rawArch as SellerArchetype)
    ? (rawArch as SellerArchetype)
    : 'Burned-Out Value-Add';
  return {
    id,
    workspaceScope: 'broker_admin',
    placeId: String(d.placeId ?? ''),
    storeName,
    address: String(d.address ?? ''),
    city: String(d.city ?? ''),
    state: String(d.state ?? ''),
    zipCode: String(d.zipCode ?? ''),
    phone: String(d.phone ?? ''),
    website: String(d.website ?? ''),
    googleRating: Number(d.googleRating ?? 0),
    reviewCount: Number(d.reviewCount ?? 0),
    exitScore: Number(d.exitScore ?? 50),
    sellerArchetype,
    triggerLabel: String(d.triggerLabel ?? 'Off-Market Target'),
    triggerTags: Array.isArray(d.triggerTags)
      ? d.triggerTags.map((t) => String(t)).filter(Boolean).slice(0, 6)
      : [],
    evidenceTags: Array.isArray(d.evidenceTags)
      ? d.evidenceTags.map((t) => String(t)).filter(Boolean).slice(0, 6)
      : [],
    bovLowUsd: Number(d.bovLowUsd ?? 0),
    bovHighUsd: Number(d.bovHighUsd ?? 0),
    estMultiple: Number(d.estMultiple ?? 3.5),
    matchedBuyerCount: Number(d.matchedBuyerCount ?? 0),
    matchedBudgetSummary: String(d.matchedBudgetSummary ?? ''),
    renterPct: Number(d.renterPct ?? 0),
    stage,
    ownerName: String(d.ownerName ?? ''),
    ownerEmail: String(d.ownerEmail ?? ''),
    ownerPhone: String(d.ownerPhone ?? ''),
    ownerContactNotes: String(d.ownerContactNotes ?? ''),
    lastContactedAt: String(d.lastContactedAt ?? ''),
    ownershipEvidence: parseOwnershipEvidence(d.ownershipEvidence),
    createdAtIso: timestampToIso(d.createdAt),
    updatedAtIso: timestampToIso(d.updatedAt),
  };
}

function parseOwnershipEvidence(raw: unknown): ScoutLeadRecord['ownershipEvidence'] {
  if (!raw || typeof raw !== 'object') return null;
  const ev = raw as Record<string, unknown>;
  const sourceType = String(ev.sourceType ?? '');
  if (!OWNERSHIP_EVIDENCE_SOURCES.includes(sourceType as OwnershipEvidenceSource)) {
    return null;
  }
  const yearsOwned = Number(ev.yearsOwned ?? NaN);
  if (!Number.isFinite(yearsOwned) || yearsOwned < 0) return null;
  return {
    sourceType: sourceType as OwnershipEvidenceSource,
    yearsOwned,
    sourceNote: String(ev.sourceNote ?? ''),
    verifiedAtIso: String(ev.verifiedAtIso ?? ''),
  };
}

const OWNERSHIP_SOURCE_LABELS: Record<OwnershipEvidenceSource, string> = {
  deed_property_record: 'Deed / Property Record',
  business_registration: 'Business Registration',
  manual_verification: 'Manual Verification',
};

function scoreToneClass(score: number): string {
  if (score >= 80) return 'text-emerald-700 bg-emerald-50 border-emerald-200';
  if (score >= 65) return 'text-amber-800 bg-amber-50 border-amber-200';
  return 'text-slate-700 bg-slate-100 border-slate-200';
}

function archetypeToneClass(archetype: SellerArchetype): string {
  switch (archetype) {
    case 'Burned-Out Value-Add':
      return 'text-rose-800 bg-rose-50 border-rose-200';
    case 'Squeezed Coin Operator':
      return 'text-amber-900 bg-amber-50 border-amber-300';
    case 'Established Store — Long Review History':
      return 'text-emerald-800 bg-emerald-50 border-emerald-200';
  }
}

function ArchetypeIcon({ archetype }: { archetype: SellerArchetype }) {
  switch (archetype) {
    case 'Burned-Out Value-Add':
      return <Flame className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
    case 'Squeezed Coin Operator':
      return <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
    case 'Established Store — Long Review History':
      return <Award className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
  }
}

function dimensionBarTone(score: number): string {
  if (score >= 76) return 'bg-emerald-600';
  if (score >= 56) return 'bg-[#C8A661]';
  return 'bg-slate-400';
}

function apiStatusTone(status: string): string {
  if (status === 'live') return 'text-emerald-700';
  if (status === 'calibrated' || status === 'heuristic') return 'text-amber-700';
  return 'text-slate-400';
}

function stageToneClass(stage: ScoutLeadStage): string {
  switch (stage) {
    case 'Sent to GSE Intake':
      return 'text-emerald-800 bg-emerald-50 border-emerald-200';
    case 'BOV Delivered':
      return 'text-teal-800 bg-teal-50 border-teal-200';
    case 'Warm Reply':
      return 'text-amber-800 bg-amber-50 border-amber-200';
    case 'Feeling-Out Sent':
      return 'text-blue-800 bg-blue-50 border-blue-200';
    default:
      return 'text-slate-700 bg-slate-100 border-slate-200';
  }
}

export default function DealScoutOutreachTab({
  getIdToken,
  onNavigate,
}: DealScoutOutreachTabProps) {
  const [subView, setSubView] = useState<SubView>('scout');

  // Territory Deal Scout form state
  const [territoryQuery, setTerritoryQuery] = useState('Fayetteville, AR');
  const [radiusMiles, setRadiusMiles] = useState<ScoutRadiusMiles>(30);
  const [buyerOverlapOnly, setBuyerOverlapOnly] = useState(false);
  const [valueAddAgingOnly, setValueAddAgingOnly] = useState(false);
  const [highMultipleSbaOnly, setHighMultipleSbaOnly] = useState(false);
  const [archetypeFilter, setArchetypeFilter] = useState<'all' | SellerArchetype>('all');
  const [competitionMode, setCompetitionMode] = useState<CompetitionModeFilter>('all');
  const [longReviewHistoryOnly, setLongReviewHistoryOnly] = useState(false);

  const [scouting, setScouting] = useState(false);
  const [scoutError, setScoutError] = useState<string | null>(null);
  const [territory, setTerritory] = useState<ScoutTerritorySummary | null>(null);
  const [targets, setTargets] = useState<ScoutTargetResult[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  // Off-Market Seller Outreach Pipeline (`scout_leads`) state
  const [apiLeads, setApiLeads] = useState<ScoutLeadRecord[]>([]);
  const [firestoreLeads, setFirestoreLeads] = useState<ScoutLeadRecord[]>([]);
  const [loadingLeads, setLoadingLeads] = useState(true);
  const [pipelineStageFilter, setPipelineStageFilter] = useState<'all' | ScoutLeadStage>('all');
  const [pipelineSearch, setPipelineSearch] = useState('');
  const [savingLeadId, setSavingLeadId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [leadDrafts, setLeadDrafts] = useState<
    Record<
      string,
      {
        ownerName: string;
        ownerEmail: string;
        ownerPhone: string;
        ownerContactNotes: string;
        ownershipSource: string;
        ownershipYears: string;
        ownershipNote: string;
      }
    >
  >({});

  // Slide-over "Feeling-Out" Outreach Drawer state
  const [drawerTarget, setDrawerTarget] = useState<ScoutTargetResult | null>(null);
  const [drawerFormat, setDrawerFormat] = useState<OutreachFormatTab>('buyer_demand_match');
  const [drawerOwnerName, setDrawerOwnerName] = useState('');
  const [drawerOwnerEmail, setDrawerOwnerEmail] = useState('');
  const [drawerSubject, setDrawerSubject] = useState('');
  const [drawerBody, setDrawerBody] = useState('');
  const [drawerSmsBody, setDrawerSmsBody] = useState('');
  const [sendingEmail, setSendingEmail] = useState(false);
  const [drawerError, setDrawerError] = useState<string | null>(null);
  const [drawerSuccess, setDrawerSuccess] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Merge Firestore live snapshot + API scout leads cleanly
  const pipelineLeads = useMemo(() => {
    const map = new Map<string, ScoutLeadRecord>();
    for (const l of apiLeads) map.set(l.id, l);
    for (const l of firestoreLeads) map.set(l.id, l);
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.updatedAtIso).getTime() - new Date(a.updatedAtIso).getTime()
    );
  }, [apiLeads, firestoreLeads]);

  const savedIdSet = useMemo(() => {
    const ids = new Set<string>();
    for (const l of pipelineLeads) {
      ids.add(l.id);
      if (l.placeId) ids.add(l.placeId);
    }
    return ids;
  }, [pipelineLeads]);

  const loadApiScoutLeads = useCallback(async () => {
    setLoadingLeads(true);
    try {
      const token = await getIdToken();
      if (!token) return;
      const resp = await fetch('/api/broker/scout-leads', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!resp.ok) return;
      const data = (await resp.json()) as { leads?: ScoutLeadRecord[] };
      if (Array.isArray(data.leads)) {
        setApiLeads(data.leads);
      }
    } catch {
      // non-blocking; Firestore snapshot still populates if available
    } finally {
      setLoadingLeads(false);
    }
  }, [getIdToken]);

  useEffect(() => {
    void loadApiScoutLeads();
  }, [loadApiScoutLeads]);

  // Live Firestore listener for scout_leads (when Firebase Admin session is active)
  useEffect(() => {
    const q = query(
      collection(db, 'scout_leads'),
      where('workspaceScope', '==', WORKSPACE_SCOPE),
      limit(200)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: ScoutLeadRecord[] = [];
        snap.forEach((docSnap) => {
          const normalized = normalizeFirestoreScoutLead(
            docSnap.id,
            docSnap.data() as Record<string, unknown>
          );
          if (normalized) list.push(normalized);
        });
        setFirestoreLeads(list);
        setLoadingLeads(false);
      },
      () => {
        // OTP-only broker sessions rely on /api/broker/scout-leads; ignore permission error silently
        setLoadingLeads(false);
      }
    );
    return () => unsub();
  }, []);

  // Close drawer on Escape
  useEffect(() => {
    if (!drawerTarget) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerTarget(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerTarget]);

  const activeOutreachBundle = useMemo(() => {
    if (!drawerTarget) return null;
    return buildFeelingOutTemplates(
      drawerTarget,
      territory?.radiusMiles ?? radiusMiles,
      drawerOwnerName
    );
  }, [drawerTarget, territory?.radiusMiles, radiusMiles, drawerOwnerName]);

  // Sync drawer editable subject/body when target or format changes
  const openFeelingOutDrawer = useCallback(
    (
      target: ScoutTargetResult,
      existingLead?: { ownerName?: string; ownerEmail?: string }
    ) => {
      const ownerName = existingLead?.ownerName ?? '';
      const ownerEmail = existingLead?.ownerEmail ?? '';
      const bundle = buildFeelingOutTemplates(
        target,
        territory?.radiusMiles ?? radiusMiles,
        ownerName
      );
      setDrawerTarget(target);
      setDrawerFormat('buyer_demand_match');
      setDrawerOwnerName(ownerName);
      setDrawerOwnerEmail(ownerEmail);
      setDrawerSubject(bundle.buyerDemandMatch.emailSubject);
      setDrawerBody(bundle.buyerDemandMatch.emailBody);
      setDrawerSmsBody(bundle.buyerDemandMatch.smsBody);
      setDrawerError(null);
      setDrawerSuccess(null);
    },
    [radiusMiles, territory?.radiusMiles]
  );

  const handleSwitchDrawerFormat = useCallback(
    (next: OutreachFormatTab) => {
      setDrawerFormat(next);
      setDrawerError(null);
      if (!drawerTarget) return;
      const bundle = buildFeelingOutTemplates(
        drawerTarget,
        territory?.radiusMiles ?? radiusMiles,
        drawerOwnerName
      );
      if (next === 'buyer_demand_match') {
        setDrawerSubject(bundle.buyerDemandMatch.emailSubject);
        setDrawerBody(bundle.buyerDemandMatch.emailBody);
        setDrawerSmsBody(bundle.buyerDemandMatch.smsBody);
      } else if (next === 'market_multiple_bov') {
        setDrawerSubject(bundle.marketMultipleBov.emailSubject);
        setDrawerBody(bundle.marketMultipleBov.emailBody);
      }
    },
    [drawerTarget, drawerOwnerName, radiusMiles, territory?.radiusMiles]
  );

  const handleOwnerNameRegenerate = useCallback(
    (nextName: string) => {
      setDrawerOwnerName(nextName);
      if (!drawerTarget) return;
      const bundle = buildFeelingOutTemplates(
        drawerTarget,
        territory?.radiusMiles ?? radiusMiles,
        nextName
      );
      if (drawerFormat === 'buyer_demand_match') {
        setDrawerSubject(bundle.buyerDemandMatch.emailSubject);
        setDrawerBody(bundle.buyerDemandMatch.emailBody);
        setDrawerSmsBody(bundle.buyerDemandMatch.smsBody);
      } else if (drawerFormat === 'market_multiple_bov') {
        setDrawerSubject(bundle.marketMultipleBov.emailSubject);
        setDrawerBody(bundle.marketMultipleBov.emailBody);
      }
    },
    [drawerTarget, drawerFormat, radiusMiles, territory?.radiusMiles]
  );

  const runTerritoryScout = useCallback(
    async (overrides?: {
      query?: string;
      radius?: ScoutRadiusMiles;
      buyerOverlapOnly?: boolean;
      valueAddAgingOnly?: boolean;
      highMultipleSbaOnly?: boolean;
      archetype?: 'all' | SellerArchetype;
      competitionMode?: CompetitionModeFilter;
      longReviewHistoryOnly?: boolean;
    }) => {
      const qText = (overrides?.query ?? territoryQuery).trim();
      if (qText.length < 2) {
        setScoutError('Enter a U.S. city, ZIP code, or state to scout.');
        return;
      }
      setScouting(true);
      setScoutError(null);
      setNotice(null);
      try {
        const token = await getIdToken();
        const resp = await fetch('/api/broker/scout-targets', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            query: qText,
            radiusMiles: overrides?.radius ?? radiusMiles,
            filters: {
              buyerOverlapOnly: overrides?.buyerOverlapOnly ?? buyerOverlapOnly,
              valueAddAgingOnly: overrides?.valueAddAgingOnly ?? valueAddAgingOnly,
              highMultipleSbaOnly: overrides?.highMultipleSbaOnly ?? highMultipleSbaOnly,
              archetype: overrides?.archetype ?? archetypeFilter,
              competitionMode: overrides?.competitionMode ?? competitionMode,
              longReviewHistoryOnly: overrides?.longReviewHistoryOnly ?? longReviewHistoryOnly,
            },
            maxResults: 24,
          }),
        });
        const data = (await resp.json()) as ScoutTargetsResponse & { error?: string };
        if (!resp.ok) {
          throw new Error(data.error || `Territory scout failed (HTTP ${resp.status}).`);
        }
        setTerritory(data.territory);
        setTargets(data.targets);
      } catch (err) {
        setScoutError(
          err instanceof Error ? err.message : 'Unable to complete territory scout.'
        );
      } finally {
        setScouting(false);
      }
    },
    [
      archetypeFilter,
      buyerOverlapOnly,
      competitionMode,
      getIdToken,
      highMultipleSbaOnly,
      longReviewHistoryOnly,
      radiusMiles,
      territoryQuery,
      valueAddAgingOnly,
    ]
  );

  const handleOpenInBovStudio = useCallback(
    (store: {
      storeName: string;
      address: string;
      city: string;
      state: string;
      estAnnualGrossUsd?: number;
      estAnnualSdeUsd?: number;
      bovLowUsd?: number;
      bovHighUsd?: number;
      estMultiple?: number;
      googleRating?: number;
    }) => {
      const estMid =
        store.bovLowUsd && store.bovHighUsd
          ? Math.round((store.bovLowUsd + store.bovHighUsd) / 2)
          : 360_000;
      const estSde =
        store.estAnnualSdeUsd && store.estAnnualSdeUsd > 0
          ? store.estAnnualSdeUsd
          : Math.round(estMid / Math.max(2.6, store.estMultiple || 3.6));
      const estGross =
        store.estAnnualGrossUsd && store.estAnnualGrossUsd > 0
          ? store.estAnnualGrossUsd
          : Math.round(estSde / 0.32);

      saveBovHandoffSession({
        locationQuery: `${store.storeName} — ${store.address}`,
        annualGrossRevenue: estGross,
        sellerReportedSde: estSde,
        annualRent: Math.round(estGross * 0.16),
        annualUtilities: Math.round(estGross * 0.18),
        equipmentAgeBand:
          store.googleRating && store.googleRating > 0 && store.googleRating < 3.8
            ? '10_14'
            : '5_9',
      });
      if (onNavigate) {
        onNavigate('/laundromat-valuation-calculator');
      } else {
        window.location.href = '/laundromat-valuation-calculator';
      }
    },
    [onNavigate]
  );

  const handleSaveTargetToPipeline = useCallback(
    async (target: ScoutTargetResult) => {
      setSavingLeadId(target.id);
      setNotice(null);
      try {
        const token = await getIdToken();
        const resp = await fetch('/api/broker/scout-leads', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            id: target.id,
            placeId: target.placeId,
            storeName: target.storeName,
            address: target.address,
            city: target.city,
            state: target.state,
            zipCode: target.zipCode,
            phone: target.phone,
            website: target.website,
            googleRating: target.googleRating,
            reviewCount: target.reviewCount,
            exitScore: target.exitScore,
            sellerArchetype: target.sellerArchetype,
            triggerLabel: target.triggerLabel,
            triggerTags: target.triggerTags,
            evidenceTags: target.evidenceChips,
            bovLowUsd: target.bovLowUsd,
            bovHighUsd: target.bovHighUsd,
            estMultiple: target.estMultiple,
            matchedBuyerCount: target.matchedBuyerCount,
            matchedBudgetSummary: target.matchedBudgetSummary,
            renterPct: target.renterPct,
            ownershipEvidence: target.ownershipEvidence ?? null,
            stage: 'Scouted',
          }),
        });
        const data = (await resp.json()) as { lead?: ScoutLeadRecord; error?: string };
        if (!resp.ok || !data.lead) {
          throw new Error(data.error || 'Failed to save lead to pipeline.');
        }
        setApiLeads((prev) => [data.lead!, ...prev.filter((l) => l.id !== data.lead!.id)]);
        setNotice(`Saved "${target.storeName}" (${target.sellerArchetype}) to your Off-Market Pipeline.`);
      } catch (err) {
        setScoutError(err instanceof Error ? err.message : 'Failed to save lead.');
      } finally {
        setSavingLeadId(null);
      }
    },
    [getIdToken]
  );

  const handleSendOutreachEmail = useCallback(async () => {
    if (!drawerTarget || drawerFormat === 'tear_sheet') return;
    const email = drawerOwnerEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      setDrawerError('Enter a valid owner email address to send via Resend.');
      return;
    }
    setSendingEmail(true);
    setDrawerError(null);
    setDrawerSuccess(null);
    try {
      const token = await getIdToken();
      const resp = await fetch('/api/broker/scout-outreach/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          leadId: drawerTarget.id,
          placeId: drawerTarget.placeId,
          storeName: drawerTarget.storeName,
          storeAddress: drawerTarget.address,
          storeCity: drawerTarget.city,
          storeState: drawerTarget.state,
          storeZipCode: drawerTarget.zipCode,
          storePhone: drawerTarget.phone,
          storeWebsite: drawerTarget.website,
          googleRating: drawerTarget.googleRating,
          reviewCount: drawerTarget.reviewCount,
          ownerEmail: email,
          ownerName: drawerOwnerName.trim(),
          templateType: drawerFormat,
          subject: drawerSubject.trim(),
          bodyText: drawerBody.trim(),
          exitScore: drawerTarget.exitScore,
          sellerArchetype: drawerTarget.sellerArchetype,
          triggerLabel: drawerTarget.triggerLabel,
          triggerTags: drawerTarget.triggerTags,
          evidenceTags: drawerTarget.evidenceChips,
          bovLowUsd: drawerTarget.bovLowUsd,
          bovHighUsd: drawerTarget.bovHighUsd,
          estMultiple: drawerTarget.estMultiple,
          matchedBuyerCount: drawerTarget.matchedBuyerCount,
          matchedBudgetSummary: drawerTarget.matchedBudgetSummary,
          renterPct: drawerTarget.renterPct,
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        lead?: ScoutLeadRecord;
        rateLimitRemaining?: number;
        error?: string;
      };
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || `Email dispatch failed (HTTP ${resp.status}).`);
      }
      if (data.lead) {
        setApiLeads((prev) => [data.lead!, ...prev.filter((l) => l.id !== data.lead!.id)]);
      }
      setDrawerSuccess(
        `Sent via Resend to ${email} (CC: ${GSE_BROKER_EMAIL}) and logged as "Feeling-Out Sent" in your pipeline.`
      );
    } catch (err) {
      setDrawerError(err instanceof Error ? err.message : 'Failed to send outreach email.');
    } finally {
      setSendingEmail(false);
    }
  }, [
    drawerBody,
    drawerFormat,
    drawerOwnerEmail,
    drawerOwnerName,
    drawerSubject,
    drawerTarget,
    getIdToken,
  ]);

  const handleCopyText = useCallback(async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2200);
    } catch {
      setDrawerError('Clipboard access was blocked by your browser.');
    }
  }, []);

  const handleUpdateLead = useCallback(
    async (
      leadId: string,
      patch: Partial<{
        stage: ScoutLeadStage;
        ownerName: string;
        ownerEmail: string;
        ownerPhone: string;
        ownerContactNotes: string;
        lastContactedAt: string;
        ownershipEvidence: ScoutOwnershipEvidence | null;
      }>
    ) => {
      setSavingLeadId(leadId);
      setNotice(null);
      try {
        const token = await getIdToken();
        const resp = await fetch(`/api/broker/scout-leads/${encodeURIComponent(leadId)}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(patch),
        });
        const data = (await resp.json()) as { lead?: ScoutLeadRecord; error?: string };
        if (!resp.ok || !data.lead) {
          throw new Error(data.error || 'Failed to update scout lead.');
        }
        setApiLeads((prev) => prev.map((l) => (l.id === leadId ? data.lead! : l)));
        setFirestoreLeads((prev) => prev.map((l) => (l.id === leadId ? data.lead! : l)));
        setNotice(`Updated "${data.lead.storeName}" (${data.lead.stage}).`);
      } catch (err) {
        setScoutError(err instanceof Error ? err.message : 'Update failed.');
      } finally {
        setSavingLeadId(null);
      }
    },
    [getIdToken]
  );

  const handleDeleteLead = useCallback(
    async (leadId: string) => {
      setSavingLeadId(leadId);
      try {
        const token = await getIdToken();
        const resp = await fetch(`/api/broker/scout-leads/${encodeURIComponent(leadId)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!resp.ok) {
          throw new Error('Failed to remove lead.');
        }
        setApiLeads((prev) => prev.filter((l) => l.id !== leadId));
        setFirestoreLeads((prev) => prev.filter((l) => l.id !== leadId));
        setConfirmDeleteId(null);
        setNotice('Removed store from off-market pipeline.');
      } catch (err) {
        setScoutError(err instanceof Error ? err.message : 'Failed to delete lead.');
      } finally {
        setSavingLeadId(null);
      }
    },
    [getIdToken]
  );

  const handleExportPipelineCsv = useCallback(() => {
    const csv = buildScoutLeadsCsv(pipelineLeads);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `GrandStageExits-DealScout-Pipeline-${new Date().toISOString().slice(0, 10)}.csv`;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  }, [pipelineLeads]);

  const filteredPipelineLeads = useMemo(() => {
    const q = pipelineSearch.trim().toLowerCase();
    return pipelineLeads.filter((lead) => {
      if (pipelineStageFilter !== 'all' && lead.stage !== pipelineStageFilter) return false;
      if (!q) return true;
      return (
        lead.storeName.toLowerCase().includes(q) ||
        lead.address.toLowerCase().includes(q) ||
        lead.city.toLowerCase().includes(q) ||
        lead.state.toLowerCase().includes(q) ||
        lead.ownerName.toLowerCase().includes(q) ||
        lead.ownerEmail.toLowerCase().includes(q) ||
        lead.sellerArchetype.toLowerCase().includes(q) ||
        lead.evidenceTags.some((tag) => tag.toLowerCase().includes(q))
      );
    });
  }, [pipelineLeads, pipelineSearch, pipelineStageFilter]);

  const stageCounts = useMemo(() => {
    const counts: Record<ScoutLeadStage, number> = {
      Scouted: 0,
      'Feeling-Out Sent': 0,
      'Warm Reply': 0,
      'BOV Delivered': 0,
      'Sent to GSE Intake': 0,
    };
    for (const l of pipelineLeads) {
      counts[l.stage] = (counts[l.stage] || 0) + 1;
    }
    return counts;
  }, [pipelineLeads]);

  const getDraftForLead = (lead: ScoutLeadRecord) =>
    leadDrafts[lead.id] ?? {
      ownerName: lead.ownerName,
      ownerEmail: lead.ownerEmail,
      ownerPhone: lead.ownerPhone,
      ownerContactNotes: lead.ownerContactNotes,
      ownershipSource: lead.ownershipEvidence?.sourceType ?? '',
      ownershipYears: lead.ownershipEvidence ? String(lead.ownershipEvidence.yearsOwned) : '',
      ownershipNote: lead.ownershipEvidence?.sourceNote ?? '',
    };

  const updateLeadDraft = (
    lead: ScoutLeadRecord,
    field:
      | 'ownerName'
      | 'ownerEmail'
      | 'ownerPhone'
      | 'ownerContactNotes'
      | 'ownershipSource'
      | 'ownershipYears'
      | 'ownershipNote',
    value: string
  ) => {
    setLeadDrafts((prev) => ({
      ...prev,
      [lead.id]: {
        ...getDraftForLead(lead),
        [field]: value,
      },
    }));
  };

  return (
    <div className="space-y-6">
      {/* Top Executive Header */}
      <div className="bg-[#0A1628] text-white rounded-xl border border-[#C8A661]/30 p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <div className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#C8A661]">
              Grand Stage Exits · Off-Market Origination Desk
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
              Territory Deal Scout &amp; Feeling-Out Outreach Engine
            </h1>
            <p className="text-sm text-slate-300 max-w-2xl">
              Triangulates Google Places review history &amp; Gemini review fatigue, Google Solar
              standalone/strip-center footprint, Perplexity Sonar web intelligence, Census ACS, HUD
              SAFMR, Walk Score, NREL/EIA tariffs, and active{' '}
              <span className="font-mono text-[#E5C989]">/buy</span> mandates to classify seller
              archetypes and generate zero-pressure BOV &amp; Retirement Exit outreach.
            </p>
          </div>

          {/* Sub-view Switcher */}
          <div className="inline-flex items-center rounded-lg bg-white/10 p-1 border border-white/15 self-start lg:self-auto shrink-0">
            <button
              type="button"
              onClick={() => setSubView('scout')}
              className={`px-3.5 py-2 rounded-md text-xs font-semibold flex items-center gap-2 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] ${
                subView === 'scout'
                  ? 'bg-[#C8A661] text-[#0A1628]'
                  : 'text-slate-200 hover:text-white'
              }`}
            >
              <Radar className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Territory Scout</span>
            </button>
            <button
              type="button"
              onClick={() => setSubView('pipeline')}
              className={`px-3.5 py-2 rounded-md text-xs font-semibold flex items-center gap-2 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] ${
                subView === 'pipeline'
                  ? 'bg-[#C8A661] text-[#0A1628]'
                  : 'text-slate-200 hover:text-white'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Off-Market Pipeline</span>
              <span className="font-mono text-[11px] tabular-nums opacity-90">
                ({pipelineLeads.length})
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Global Feedback Banners */}
      {scoutError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 flex items-center justify-between gap-3"
        >
          <span>{scoutError}</span>
          <button
            type="button"
            onClick={() => setScoutError(null)}
            className="text-rose-700 hover:text-rose-900 p-1"
            aria-label="Dismiss error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-center justify-between gap-3"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{notice}</span>
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-emerald-700 hover:text-emerald-900 p-1"
            aria-label="Dismiss notice"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ================================================================= */}
      {/* VIEW 1: TERRITORY DEAL SCOUT                                      */}
      {/* ================================================================= */}
      {subView === 'scout' && (
        <div className="space-y-5">
          {/* Territory Query & Filter Controls */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runTerritoryScout();
            }}
            className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 shadow-xs"
          >
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-6">
                <label
                  htmlFor="scout-territory-input"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5"
                >
                  Target U.S. City, ZIP, or State
                </label>
                <div className="relative">
                  <MapPin
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="scout-territory-input"
                    type="text"
                    value={territoryQuery}
                    onChange={(e) => setTerritoryQuery(e.target.value)}
                    placeholder="e.g., Fayetteville, AR · 75201 · Atlanta, GA"
                    className="w-full pl-9 pr-3 py-2.5 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#C8A661] focus:border-[#0A1628]"
                  />
                </div>
              </div>

              <div className="md:col-span-3">
                <span className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                  Search Radius
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {SCOUT_RADIUS_OPTIONS.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRadiusMiles(r)}
                      className={`py-2.5 text-xs font-semibold rounded-lg border whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] ${
                        radiusMiles === r
                          ? 'bg-[#0A1628] text-white border-[#0A1628]'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {r} mi
                    </button>
                  ))}
                </div>
              </div>

              <div className="md:col-span-3">
                <button
                  type="submit"
                  disabled={scouting}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#0A1628] hover:bg-[#132847] disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661]"
                >
                  {scouting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-[#C8A661]" aria-hidden="true" />
                      <span>Scouting Territory…</span>
                    </>
                  ) : (
                    <>
                      <Search className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                      <span>Scout Territory</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Multi-API Seller Archetype & Signal Filter Chips */}
            <div className="pt-3 border-t border-slate-100 space-y-3">
              {/* Row 1: Seller Archetype Quick Filters */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 mr-1">
                  <Sparkles className="w-3.5 h-3.5 text-[#9A742B]" aria-hidden="true" />
                  <span>Seller Archetype:</span>
                </span>

                <button
                  type="button"
                  onClick={() => {
                    setArchetypeFilter('all');
                    if (territory && !scouting) void runTerritoryScout({ archetype: 'all' });
                  }}
                  className={`px-3 py-1.5 rounded-md border text-xs font-semibold whitespace-nowrap transition-colors ${
                    archetypeFilter === 'all'
                      ? 'bg-[#0A1628] text-white border-[#0A1628]'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  All Archetypes
                  {territory ? ` (${territory.totalScanned})` : ''}
                </button>

                {SELLER_ARCHETYPES.map((arch) => {
                  const active = archetypeFilter === arch;
                  const count = territory?.archetypeCounts?.[arch];
                  return (
                    <button
                      key={arch}
                      type="button"
                      onClick={() => {
                        const next = active ? 'all' : arch;
                        setArchetypeFilter(next);
                        if (territory && !scouting) void runTerritoryScout({ archetype: next });
                      }}
                      className={`px-3 py-1.5 rounded-md border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                        active
                          ? 'bg-[#0A1628] text-[#E5C989] border-[#0A1628]'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <ArchetypeIcon archetype={arch} />
                      <span>{arch}</span>
                      {typeof count === 'number' && (
                        <span className="font-mono text-[11px] tabular-nums opacity-80">
                          ({count})
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Row 2: Competition, Long Review History, Buyer Match & Classic Exit Filters */}
              <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 mr-1">
                    <Filter className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Signal Filters:</span>
                  </span>

                  <button
                    type="button"
                    onClick={() => {
                      const next = !buyerOverlapOnly;
                      setBuyerOverlapOnly(next);
                      if (territory && !scouting) void runTerritoryScout({ buyerOverlapOnly: next });
                    }}
                    className={`px-3 py-1.5 rounded-md border text-xs font-semibold whitespace-nowrap transition-colors ${
                      buyerOverlapOnly
                        ? 'bg-[#0A1628] text-[#E5C989] border-[#0A1628]'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    Active Buyer Match
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const next = !longReviewHistoryOnly;
                      setLongReviewHistoryOnly(next);
                      if (territory && !scouting) void runTerritoryScout({ longReviewHistoryOnly: next });
                    }}
                    className={`px-3 py-1.5 rounded-md border text-xs font-semibold whitespace-nowrap transition-colors ${
                      longReviewHistoryOnly
                        ? 'bg-[#0A1628] text-[#E5C989] border-[#0A1628]'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    Long Review History (8yr+)
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const next: CompetitionModeFilter =
                        competitionMode === 'high_squeeze' ? 'all' : 'high_squeeze';
                      setCompetitionMode(next);
                      if (territory && !scouting) void runTerritoryScout({ competitionMode: next });
                    }}
                    className={`px-3 py-1.5 rounded-md border text-xs font-semibold whitespace-nowrap transition-colors ${
                      competitionMode === 'high_squeeze'
                        ? 'bg-[#0A1628] text-[#E5C989] border-[#0A1628]'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    High Competition (Squeezed)
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const next: CompetitionModeFilter =
                        competitionMode === 'low_monopoly' ? 'all' : 'low_monopoly';
                      setCompetitionMode(next);
                      if (territory && !scouting) void runTerritoryScout({ competitionMode: next });
                    }}
                    className={`px-3 py-1.5 rounded-md border text-xs font-semibold whitespace-nowrap transition-colors ${
                      competitionMode === 'low_monopoly'
                        ? 'bg-[#0A1628] text-[#E5C989] border-[#0A1628]'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    Low Competition (Monopoly)
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const next = !valueAddAgingOnly;
                      setValueAddAgingOnly(next);
                      if (territory && !scouting) void runTerritoryScout({ valueAddAgingOnly: next });
                    }}
                    className={`px-3 py-1.5 rounded-md border text-xs font-semibold whitespace-nowrap transition-colors ${
                      valueAddAgingOnly
                        ? 'bg-[#0A1628] text-[#E5C989] border-[#0A1628]'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    Value-Add / Aging
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const next = !highMultipleSbaOnly;
                      setHighMultipleSbaOnly(next);
                      if (territory && !scouting) {
                        void runTerritoryScout({ highMultipleSbaOnly: next });
                      }
                    }}
                    className={`px-3 py-1.5 rounded-md border text-xs font-semibold whitespace-nowrap transition-colors ${
                      highMultipleSbaOnly
                        ? 'bg-[#0A1628] text-[#E5C989] border-[#0A1628]'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    High-Multiple SBA
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                  <span className="font-medium">Quick Markets:</span>
                  {QUICK_TERRITORY_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setTerritoryQuery(preset);
                        void runTerritoryScout({ query: preset });
                      }}
                      className="px-2 py-1 rounded text-xs font-medium text-slate-600 hover:text-[#0A1628] hover:bg-slate-100 transition-colors whitespace-nowrap"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </form>

          {/* Territory Telemetry Summary Bar */}
          {territory && (
            <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 pb-4 border-b border-slate-100">
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500">
                    Active GSE Buyers ({territory.radiusMiles}mi)
                  </div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="text-2xl font-bold text-[#0A1628] tabular-nums">
                      {territory.activeBuyerCountInTerritory}
                    </span>
                    {territory.readyNowBuyerCount > 0 && (
                      <span className="text-xs font-semibold text-emerald-700">
                        {territory.readyNowBuyerCount} ready now
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {territory.buyerBudgetRangeLabel
                      ? `Budgets ${territory.buyerBudgetRangeLabel}`
                      : `Matched to ${territory.displayName}`}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500">
                    Corridor Dirt &amp; Rent Floor
                  </div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="text-2xl font-bold text-[#0A1628] tabular-nums">
                      {territory.renterPct}%
                    </span>
                    <span className="text-xs font-medium text-slate-500">renters</span>
                    {territory.walkScore !== null && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 tabular-nums">
                        <Footprints className="w-3 h-3" aria-hidden="true" />
                        Walk {territory.walkScore}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    Median HH {formatFullUsd(territory.medianIncomeUsd)} · 2BR FMR{' '}
                    {formatFullUsd(territory.hudTwoBrFmrUsd)}/mo
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500">
                    Targets Ranked &amp; Utility Tariff
                  </div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="text-2xl font-bold text-[#0A1628] tabular-nums">
                      {territory.totalMatched}
                    </span>
                    <span className="text-xs text-slate-500 tabular-nums">
                      of {territory.totalScanned} scanned
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5 tabular-nums flex items-center gap-1.5">
                    <Zap className="w-3 h-3 text-amber-600 shrink-0" aria-hidden="true" />
                    <span>
                      {territory.electricCentsKwh.toFixed(1)}¢/kWh · ${territory.gasDollarsMcf.toFixed(2)}/Mcf ({territory.tariffTier})
                    </span>
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500">
                    9-API Triangulation Status
                  </div>
                  <div className="mt-1.5 grid grid-cols-3 gap-x-2 gap-y-1 text-[11px]">
                    <span className="text-slate-600 truncate">
                      Places:{' '}
                      <strong className={`uppercase ${apiStatusTone(territory.apiSources.googlePlaces)}`}>
                        {territory.apiSources.googlePlaces}
                      </strong>
                    </span>
                    <span className="text-slate-600 truncate">
                      Gemini:{' '}
                      <strong className={`uppercase ${apiStatusTone(territory.apiSources.geminiReviews)}`}>
                        {territory.apiSources.geminiReviews}
                      </strong>
                    </span>
                    <span className="text-slate-600 truncate">
                      Perplexity:{' '}
                      <strong className={`uppercase ${apiStatusTone(territory.apiSources.perplexitySonar)}`}>
                        {territory.apiSources.perplexitySonar === 'not_configured' ? 'off' : territory.apiSources.perplexitySonar}
                      </strong>
                    </span>
                    <span className="text-slate-600 truncate">
                      Census:{' '}
                      <strong className={`uppercase ${apiStatusTone(territory.apiSources.censusAcs)}`}>
                        {territory.apiSources.censusAcs}
                      </strong>
                    </span>
                    <span className="text-slate-600 truncate">
                      HUD:{' '}
                      <strong className={`uppercase ${apiStatusTone(territory.apiSources.hudSafmr)}`}>
                        {territory.apiSources.hudSafmr}
                      </strong>
                    </span>
                    <span className="text-slate-600 truncate">
                      Walk:{' '}
                      <strong className={`uppercase ${apiStatusTone(territory.apiSources.walkScore)}`}>
                        {territory.apiSources.walkScore === 'not_configured' ? 'off' : territory.apiSources.walkScore}
                      </strong>
                    </span>
                    <span className="text-slate-600 truncate">
                      Tariff:{' '}
                      <strong className={`uppercase ${apiStatusTone(territory.apiSources.utilityTariffs)}`}>
                        {territory.apiSources.utilityTariffs}
                      </strong>
                    </span>
                    <span className="text-slate-600 truncate">
                      Solar:{' '}
                      <strong className={`uppercase ${apiStatusTone(territory.apiSources.googleSolar)}`}>
                        {territory.apiSources.googleSolar === 'not_configured' ? 'off' : territory.apiSources.googleSolar}
                      </strong>
                    </span>
                    <span className="text-slate-600 truncate">
                      /buy:{' '}
                      <strong className="uppercase text-emerald-700">
                        {territory.apiSources.buyerMandates}
                      </strong>
                    </span>
                  </div>
                </div>
              </div>

              {/* Ranked Target Results */}
              {targets.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <p className="text-sm font-semibold text-slate-800">
                    No stores matched all active filters in {territory.displayName}.
                  </p>
                  <p className="text-xs text-slate-500">
                    Try expanding the radius (up to 100 miles) or clearing one of the archetype or
                    signal filters.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-200 mt-2">
                  {targets.map((target, index) => {
                    const isSaved =
                      savedIdSet.has(target.id) ||
                      (target.placeId && savedIdSet.has(target.placeId));
                    const safeSite = safeExternalUrl(target.website);
                    const dimensionList = [
                      target.dimensions.reviewFatigue,
                      target.dimensions.reviewHistory,
                      target.dimensions.locationDivergence,
                      target.dimensions.competitiveDynamics,
                      target.dimensions.utilitySolarStress,
                      target.dimensions.buyerDemandOverlap,
                    ];

                    return (
                      <article
                        key={target.id}
                        className="py-5 first:pt-3 last:pb-0 flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4"
                      >
                        <div className="space-y-2.5 min-w-0 flex-1">
                          {/* Row 1: Rank, Store Name, Seller Archetype Badge, Exit Score, Rating */}
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs text-slate-400 tabular-nums">
                              #{String(index + 1).padStart(2, '0')}
                            </span>
                            <h2 className="text-base font-bold text-[#0A1628] truncate">
                              {target.storeName}
                            </h2>
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border text-xs font-semibold ${archetypeToneClass(
                                target.sellerArchetype
                              )}`}
                            >
                              <ArchetypeIcon archetype={target.sellerArchetype} />
                              <span>{target.sellerArchetype}</span>
                            </span>
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md border text-xs font-mono font-bold tabular-nums ${scoreToneClass(
                                target.exitScore
                              )}`}
                            >
                              Exit Score {target.exitScore}/100
                            </span>
                            {target.googleRating > 0 && (
                              <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 tabular-nums">
                                <Star
                                  className="w-3.5 h-3.5 text-amber-500 fill-amber-500"
                                  aria-hidden="true"
                                />
                                <span>{target.googleRating.toFixed(1)}</span>
                                <span className="text-slate-400">
                                  ({target.reviewCount} reviews)
                                </span>
                              </span>
                            )}
                          </div>

                          {/* Row 2: Trigger Label & Archetype Diagnosis */}
                          <div className="flex flex-wrap items-center gap-2">
                            <div className="text-xs font-semibold text-[#0A1628] bg-amber-50/80 border border-amber-200/80 rounded-md px-2.5 py-1 inline-flex items-center gap-1.5">
                              <Users className="w-3.5 h-3.5 text-[#9A742B] shrink-0" aria-hidden="true" />
                              <span>{target.triggerLabel}</span>
                            </div>
                            <span className="text-xs text-slate-600">{target.archetypeReason}</span>
                          </div>

                          {/* Row 3: Plain-English Multi-API Evidence Chips */}
                          {target.evidenceChips.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {target.evidenceChips.map((chip) => (
                                <span
                                  key={chip}
                                  className="px-2 py-0.5 rounded border border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-700"
                                >
                                  {chip}
                                </span>
                              ))}
                            </div>
                          )}

                          {/* Row 4: 6-Dimension Multi-API Breakdown Strip */}
                          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2 pt-0.5">
                            {dimensionList.map((dim) => (
                              <div
                                key={dim.label}
                                title={dim.summary}
                                className="rounded-md border border-slate-200/90 bg-slate-50/60 px-2.5 py-1.5 space-y-1"
                              >
                                <div className="flex items-center justify-between gap-1 text-[10px] font-semibold text-slate-600">
                                  <span className="truncate">{dim.label}</span>
                                  <span className="font-mono text-[#0A1628] tabular-nums shrink-0">
                                    {dim.score}
                                  </span>
                                </div>
                                <div className="h-1 w-full rounded-full bg-slate-200 overflow-hidden">
                                  <div
                                    className={`h-full ${dimensionBarTone(dim.score)}`}
                                    style={{ width: `${Math.max(6, Math.min(100, dim.score))}%` }}
                                  />
                                </div>
                                <div className="text-[10px] text-slate-500 truncate">
                                  {dim.summary}
                                </div>
                              </div>
                            ))}
                          </div>

                          {/* Row 5: Address, Phone, Website, Competition, Utility/Solar & Footprint Details */}
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                              <span>{target.address}</span>
                              <span className="text-slate-400 tabular-nums">
                                ({target.distanceMiles} mi)
                              </span>
                            </span>
                            {target.phone && (
                              <a
                                href={`tel:${target.phone.replace(/[^\d+]/g, '')}`}
                                className="inline-flex items-center gap-1 text-slate-700 hover:text-[#0A1628] font-medium"
                              >
                                <Phone className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                                <span>{target.phone}</span>
                              </a>
                            )}
                            {safeSite && (
                              <a
                                href={safeSite}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-teal-700 hover:underline font-medium"
                              >
                                <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Website</span>
                              </a>
                            )}
                            {target.squeezedByRivalName && target.squeezedByRivalDistanceMi !== null ? (
                              <span className="text-amber-800 font-medium tabular-nums">
                                Squeezed by {target.squeezedByRivalName} ({target.squeezedByRivalRating?.toFixed(1)}★ · {target.squeezedByRivalDistanceMi.toFixed(1)}mi)
                              </span>
                            ) : (
                              <span className="text-slate-500 tabular-nums">
                                {target.rivalsWithin15MiCount} rival{target.rivalsWithin15MiCount === 1 ? '' : 's'} within 1.5mi
                              </span>
                            )}
                          </div>

                          {/* Row 6: Gemini Review Analysis, Places Review History, Solar Building Footprint & Perplexity Sonar */}
                          {(target.geminiReviewSummary ||
                            target.agingReviewSignals.length > 0 ||
                            target.reviewInactivityDetected ||
                            target.buildingFootprint.reviewHistoryYears !== null ||
                            target.buildingFootprint.buildingFormat !== 'unknown' ||
                            target.buildingFootprint.estimatedSqFt !== null ||
                            target.buildingFootprint.perplexitySummary ||
                            target.buildingFootprint.webFootprintStatus === 'missing_website' ||
                            target.utilitySolar.solarAnnualOffsetUsd) && (
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                              {target.geminiReviewSummary ? (
                                <span className="text-slate-700">
                                  <strong className="text-[#0A1628]">Review Intel:</strong>{' '}
                                  {target.geminiReviewSummary}
                                </span>
                              ) : (
                                target.agingReviewSignals.length > 0 && (
                                  <span className="text-rose-700 font-medium">
                                    Review Signals: {target.agingReviewSignals.join(' · ')}
                                  </span>
                                )
                              )}
                              {target.reviewInactivityDetected && (
                                <span className="inline-flex items-center gap-1 text-rose-700 font-medium">
                                  <Clock className="w-3 h-3" aria-hidden="true" />
                                  No New Reviews in 12mo+
                                </span>
                              )}
                              {(target.buildingFootprint.reviewHistoryYears !== null ||
                                target.buildingFootprint.buildingFormat !== 'unknown' ||
                                target.buildingFootprint.estimatedSqFt !== null) && (
                                <span className="font-mono text-slate-700">
                                  Footprint:
                                  {target.buildingFootprint.reviewHistoryYears !== null
                                    ? ` Reviews span ~${target.buildingFootprint.reviewHistoryYears} yrs`
                                    : ''}
                                  {target.buildingFootprint.buildingFormat === 'standalone'
                                    ? ' · Standalone Bldg'
                                    : target.buildingFootprint.buildingFormat === 'strip_center'
                                      ? ' · Strip-Center Suite'
                                      : ''}
                                  {target.buildingFootprint.estimatedSqFt !== null
                                    ? ` · ~${target.buildingFootprint.estimatedSqFt.toLocaleString()} sf via Solar`
                                    : ''}
                                </span>
                              )}
                              {target.buildingFootprint.perplexitySummary ? (
                                <span className="text-slate-700">
                                  <strong className="text-[#0A1628]">Web Intel:</strong>{' '}
                                  {target.buildingFootprint.perplexitySummary}
                                </span>
                              ) : (
                                target.buildingFootprint.webFootprintStatus === 'missing_website' && (
                                  <span className="text-amber-800 font-medium">
                                    No Store Website
                                  </span>
                                )
                              )}
                              {target.utilitySolar.solarAnnualOffsetUsd && (
                                <span className="inline-flex items-center gap-1 text-teal-700 font-medium tabular-nums">
                                  <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>
                                    Solar: {target.utilitySolar.solarPotentialKw ?? '—'} kW (
                                    {formatShortUsd(target.utilitySolar.solarAnnualOffsetUsd)}/yr offset)
                                  </span>
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Right Column: Est BOV Range & Actions */}
                        <div className="lg:w-72 shrink-0 flex flex-col justify-between gap-3 lg:border-l lg:border-slate-100 lg:pl-4">
                          <div className="flex items-baseline justify-between lg:block">
                            <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500">
                              Est. Market BOV Range (Regional Model)
                            </div>
                            <div className="text-base font-bold text-[#0A1628] tabular-nums">
                              {formatShortUsd(target.bovLowUsd)}–{formatShortUsd(target.bovHighUsd)}
                              <span className="ml-1.5 text-xs font-mono font-medium text-teal-700">
                                (~{target.estMultiple.toFixed(1)}x SDE est.)
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => openFeelingOutDrawer(target)}
                              className="flex-1 min-w-[140px] px-3 py-2 rounded-lg bg-[#0A1628] hover:bg-[#162d52] text-white text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                            >
                              <MessageSquare className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                              <span>Feeling-Out Outreach</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleOpenInBovStudio(target)}
                              className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                            >
                              <Calculator className="w-3.5 h-3.5 text-[#9A742B]" aria-hidden="true" />
                              <span>Open in BOV Studio</span>
                            </button>

                            <button
                              type="button"
                              disabled={savingLeadId === target.id}
                              onClick={() => void handleSaveTargetToPipeline(target)}
                              className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                                isSaved
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                  : 'border-slate-300 bg-white hover:bg-slate-50 text-slate-700'
                              }`}
                            >
                              {savingLeadId === target.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                              ) : isSaved ? (
                                <BookmarkCheck className="w-3.5 h-3.5" aria-hidden="true" />
                              ) : (
                                <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                              )}
                              <span>{isSaved ? 'Saved in Pipeline' : 'Save Lead'}</span>
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Initial Empty State before first scan */}
          {!territory && !scouting && (
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center space-y-3">
              <div className="w-11 h-11 rounded-lg bg-[#0A1628] text-[#C8A661] mx-auto flex items-center justify-center">
                <Radar className="w-5 h-5" aria-hidden="true" />
              </div>
              <h2 className="text-base font-bold text-[#0A1628]">
                Triangulate All 9 Live Intelligence APIs to Uncover Off-Market Exit Targets
              </h2>
              <p className="text-sm text-slate-600 max-w-2xl mx-auto">
                Deal Scout combines Google Places operating age &amp; Gemini review fatigue
                analysis, Google Solar standalone/strip-center building footprint, Perplexity Sonar
                web intelligence, Census ACS, HUD SAFMR, Walk Score, NREL/EIA utility tariffs, and
                live <span className="font-mono text-[#0A1628]">/buy</span> mandates to classify
                every store by Seller Archetype and tailor complimentary BOV &amp; Retirement Exit
                outreach automatically.
              </p>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* VIEW 2: OFF-MARKET SELLER OUTREACH PIPELINE (`scout_leads`)       */}
      {/* ================================================================= */}
      {subView === 'pipeline' && (
        <div className="space-y-4">
          {/* Stage Summary + Controls */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#0A1628]">
                  Off-Market Seller Outreach Pipeline
                </h2>
                <p className="text-xs text-slate-500">
                  Persistent Firestore <span className="font-mono">scout_leads</span> tracker ·
                  Admin/Broker access only
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadApiScoutLeads()}
                  className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Refresh</span>
                </button>
                <button
                  type="button"
                  disabled={pipelineLeads.length === 0}
                  onClick={handleExportPipelineCsv}
                  className="px-3 py-2 rounded-lg bg-[#0A1628] hover:bg-[#162d52] disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                  <span>Export CSV ({pipelineLeads.length})</span>
                </button>
              </div>
            </div>

            {/* Stage Filter Row */}
            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setPipelineStageFilter('all')}
                className={`px-3 py-1.5 rounded-md border text-xs font-semibold whitespace-nowrap ${
                  pipelineStageFilter === 'all'
                    ? 'bg-[#0A1628] text-white border-[#0A1628]'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                All ({pipelineLeads.length})
              </button>
              {SCOUT_LEAD_STAGES.map((stage) => (
                <button
                  key={stage}
                  type="button"
                  onClick={() => setPipelineStageFilter(stage)}
                  className={`px-3 py-1.5 rounded-md border text-xs font-semibold whitespace-nowrap ${
                    pipelineStageFilter === stage
                      ? 'bg-[#0A1628] text-[#E5C989] border-[#0A1628]'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {stage} ({stageCounts[stage] ?? 0})
                </button>
              ))}
            </div>

            {/* Search Input */}
            <div className="relative max-w-md">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={pipelineSearch}
                onChange={(e) => setPipelineSearch(e.target.value)}
                placeholder="Filter pipeline by store, city, state, or owner…"
                className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
              />
            </div>
          </div>

          {/* Pipeline Records */}
          {loadingLeads ? (
            <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-[#0A1628]" aria-hidden="true" />
              <span>Loading off-market outreach pipeline…</span>
            </div>
          ) : filteredPipelineLeads.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-10 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-800">
                No off-market leads in this stage yet.
              </p>
              <p className="text-xs text-slate-500">
                Run a Territory Scout scan and save high-motivation targets or send a feeling-out
                email to populate your pipeline.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredPipelineLeads.map((lead) => {
                const draft = getDraftForLead(lead);
                const gseIntakeHref = buildScoutGseIntakeUrl({
                  storeName: lead.storeName,
                  address: lead.address,
                  city: lead.city,
                  state: lead.state,
                  bovLowUsd: lead.bovLowUsd,
                  bovHighUsd: lead.bovHighUsd,
                  sellerArchetype: lead.sellerArchetype,
                  evidenceTags: lead.evidenceTags,
                  triggerLabel: lead.triggerLabel,
                });

                const fallbackDim = (label: string, weightPct: number, score: number, summary: string) => ({
                  label,
                  weightPct,
                  score,
                  summary,
                });

                const asTarget: ScoutTargetResult = {
                  id: lead.id,
                  placeId: lead.placeId,
                  storeName: lead.storeName,
                  address: lead.address,
                  city: lead.city,
                  state: lead.state,
                  zipCode: lead.zipCode,
                  lat: 0,
                  lng: 0,
                  distanceMiles: 0,
                  phone: lead.phone,
                  website: lead.website,
                  googleRating: lead.googleRating,
                  reviewCount: lead.reviewCount,
                  businessStatus: 'OPERATIONAL',
                  source: 'google_places_live',
                  exitScore: lead.exitScore,
                  sellerArchetype: lead.sellerArchetype,
                  archetypeReason: lead.triggerLabel,
                  triggerLabel: lead.triggerLabel,
                  triggerTags: lead.triggerTags,
                  evidenceChips: lead.evidenceTags,
                  dimensions: {
                    reviewFatigue: fallbackDim('Review Fatigue', 22, lead.exitScore, 'Saved pipeline record'),
                    reviewHistory: fallbackDim('Review History & Footprint', 16, lead.exitScore, 'Saved pipeline record'),
                    locationDivergence: fallbackDim('Dirt vs. Store', 20, lead.exitScore, `${lead.renterPct || 52}% renter corridor`),
                    competitiveDynamics: fallbackDim('Competition', 14, lead.exitScore, 'Saved pipeline record'),
                    utilitySolarStress: fallbackDim('Utility & Solar', 10, lead.exitScore, 'Saved pipeline record'),
                    buyerDemandOverlap: fallbackDim('GSE Buyer Overlap', 18, lead.exitScore, `${lead.matchedBuyerCount} matched buyers`),
                  },
                  isBuyerOverlapMatch: lead.matchedBuyerCount > 0,
                  isValueAddAgingMatch:
                    lead.sellerArchetype === 'Burned-Out Value-Add' ||
                    (lead.googleRating > 0 && lead.googleRating < 3.8),
                  isHighMultipleSbaMatch: lead.estMultiple >= 3.8,
                  // A saved lead carries no review-date evidence here, so the
                  // long-review-history flag must NOT be inferred from its archetype.
                  isLongReviewHistoryMatch: false,
                  competitionProfile:
                    lead.sellerArchetype === 'Squeezed Coin Operator' ? 'squeezed' : 'balanced',
                  squeezedByRivalName: null,
                  squeezedByRivalDistanceMi: null,
                  squeezedByRivalRating: null,
                  agingReviewSignals: [],
                  reviewInactivityDetected: false,
                  ownershipEvidence: lead.ownershipEvidence ?? null,
                  geminiReviewSummary: null,
                  nearbyRivalCount: 0,
                  rivalsWithin15MiCount: 0,
                  matchedBuyerCount: lead.matchedBuyerCount,
                  readyNowBuyerCount: 0,
                  matchedBudgetSummary: lead.matchedBudgetSummary,
                  closestBuyerMiles: null,
                  bovLowUsd: lead.bovLowUsd,
                  bovMidUsd: Math.round((lead.bovLowUsd + lead.bovHighUsd) / 2),
                  bovHighUsd: lead.bovHighUsd,
                  estMultiple: lead.estMultiple,
                  estAnnualGrossUsd: 0,
                  estAnnualSdeUsd: 0,
                  renterPct: lead.renterPct || 52,
                  medianIncomeUsd: 62_000,
                  hudTwoBrFmrUsd: 1_350,
                  walkScore: null,
                  transitScore: null,
                  buildingFootprint: {
                    estimatedSqFt: null,
                    roofAreaSqFt: null,
                    buildingFormat: 'unknown',
                    buildingFormatReason: 'Saved pipeline record',
                    reviewHistoryYears: null,
                    oldestReviewDateIso: null,
                    reviewInactivityMonths: null,
                    webFootprintStatus: lead.website ? 'active_web_presence' : 'missing_website',
                    perplexitySummary: null,
                    localMarketMentions: [],
                  },
                  utilitySolar: {
                    electricCentsKwh: 13.8,
                    gasDollarsMcf: 10.6,
                    tariffTier: 'Moderate Tariff',
                    utilityProviderName: null,
                    roofAreaSqFt: null,
                    solarPotentialKw: null,
                    solarAnnualOffsetUsd: null,
                  },
                };

                return (
                  <div
                    key={lead.id}
                    className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-4"
                  >
                    {/* Header Row */}
                    <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-bold text-[#0A1628]">{lead.storeName}</h3>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-xs font-semibold ${archetypeToneClass(
                              lead.sellerArchetype
                            )}`}
                          >
                            <ArchetypeIcon archetype={lead.sellerArchetype} />
                            <span>{lead.sellerArchetype}</span>
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded border text-xs font-semibold ${stageToneClass(
                              lead.stage
                            )}`}
                          >
                            {lead.stage}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded border text-xs font-mono font-bold tabular-nums ${scoreToneClass(
                              lead.exitScore
                            )}`}
                          >
                            Score {lead.exitScore}/100
                          </span>
                        </div>
                        <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span>{lead.address}</span>
                          {lead.phone && <span className="font-mono">{lead.phone}</span>}
                          <span className="font-semibold text-[#0A1628] tabular-nums">
                            Est. BOV {formatShortUsd(lead.bovLowUsd)}–{formatShortUsd(lead.bovHighUsd)}
                          </span>
                          {lead.lastContactedAt && (
                            <span className="text-slate-500">
                              Last Contacted: {lead.lastContactedAt.slice(0, 10)}
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-medium text-[#9A742B]">
                          {lead.triggerLabel}
                        </div>
                        {lead.evidenceTags.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            {lead.evidenceTags.map((tag) => (
                              <span
                                key={tag}
                                className="px-2 py-0.5 rounded border border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-700"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Stage Select + Quick Actions */}
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <select
                          aria-label={`Pipeline stage for ${lead.storeName}`}
                          value={lead.stage}
                          disabled={savingLeadId === lead.id}
                          onChange={(e) =>
                            void handleUpdateLead(lead.id, {
                              stage: e.target.value as ScoutLeadStage,
                              ...(e.target.value === 'Feeling-Out Sent' && !lead.lastContactedAt
                                ? { lastContactedAt: new Date().toISOString() }
                                : {}),
                            })
                          }
                          className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                        >
                          {SCOUT_LEAD_STAGES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          onClick={() =>
                            openFeelingOutDrawer(asTarget, {
                              ownerName: draft.ownerName,
                              ownerEmail: draft.ownerEmail,
                            })
                          }
                          className="px-3 py-2 rounded-lg bg-[#0A1628] hover:bg-[#162d52] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <MessageSquare className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                          <span>Outreach</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleOpenInBovStudio(lead)}
                          className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <Calculator className="w-3.5 h-3.5 text-[#9A742B]" aria-hidden="true" />
                          <span>BOV Studio</span>
                        </button>

                        <a
                          href={gseIntakeHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => {
                            if (lead.stage !== 'Sent to GSE Intake') {
                              void handleUpdateLead(lead.id, {
                                stage: 'Sent to GSE Intake',
                                lastContactedAt: new Date().toISOString(),
                              });
                            }
                          }}
                          className="px-3 py-2 rounded-lg border border-[#C8A661] bg-[#C8A661]/15 hover:bg-[#C8A661]/25 text-[#0A1628] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <span>Forward to GSE Intake</span>
                          <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </a>

                        {confirmDeleteId === lead.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void handleDeleteLead(lead.id)}
                              className="px-2.5 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-2 rounded-lg border border-slate-300 text-xs text-slate-600"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(lead.id)}
                            aria-label={`Delete ${lead.storeName} from pipeline`}
                            className="p-2 rounded-lg border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-200"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Owner Contact Info & Notes Editor */}
                    <div className="pt-3 border-t border-slate-100 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                      <div className="md:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                          Owner Name
                        </label>
                        <input
                          type="text"
                          value={draft.ownerName}
                          onChange={(e) => updateLeadDraft(lead, 'ownerName', e.target.value)}
                          placeholder="e.g., Robert Miller"
                          className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                        />
                      </div>

                      <div className="md:col-span-3">
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                          Owner Email
                        </label>
                        <input
                          type="email"
                          value={draft.ownerEmail}
                          onChange={(e) => updateLeadDraft(lead, 'ownerEmail', e.target.value)}
                          placeholder="owner@domain.com"
                          className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                        />
                      </div>

                      <div className="md:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                          Owner Direct Phone
                        </label>
                        <input
                          type="tel"
                          value={draft.ownerPhone}
                          onChange={(e) => updateLeadDraft(lead, 'ownerPhone', e.target.value)}
                          placeholder="(479) 555-0140"
                          className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                        />
                      </div>

                      <div className="md:col-span-4">
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                          Owner Contact Notes
                        </label>
                        <input
                          type="text"
                          value={draft.ownerContactNotes}
                          onChange={(e) =>
                            updateLeadDraft(lead, 'ownerContactNotes', e.target.value)
                          }
                          placeholder="Call log, lease expiration notes, exit timing…"
                          className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                        />
                      </div>

                      <div className="md:col-span-1">
                        <button
                          type="button"
                          disabled={savingLeadId === lead.id}
                          onClick={() => {
                            const years = Number(draft.ownershipYears);
                            const ownershipEvidence: ScoutOwnershipEvidence | null =
                              draft.ownershipSource &&
                              OWNERSHIP_EVIDENCE_SOURCES.includes(
                                draft.ownershipSource as OwnershipEvidenceSource
                              ) &&
                              Number.isFinite(years) &&
                              years > 0
                                ? {
                                    sourceType: draft.ownershipSource as OwnershipEvidenceSource,
                                    yearsOwned: years,
                                    sourceNote: draft.ownershipNote.trim(),
                                    verifiedAtIso: new Date().toISOString(),
                                  }
                                : null;
                            void handleUpdateLead(lead.id, {
                              ownerName: draft.ownerName,
                              ownerEmail: draft.ownerEmail,
                              ownerPhone: draft.ownerPhone,
                              ownerContactNotes: draft.ownerContactNotes,
                              ownershipEvidence,
                            });
                          }}
                          className="w-full px-2.5 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-1 whitespace-nowrap"
                        >
                          <Save className="w-3 h-3" aria-hidden="true" />
                          <span>Save</span>
                        </button>
                      </div>
                    </div>

                    {/* Verified Ownership Evidence (manual entry — deed / registration / verified source only; never review math) */}
                    <div className="pt-3 border-t border-slate-100 space-y-2">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                          Verified Ownership Evidence
                        </span>
                        {lead.ownershipEvidence ? (
                          <span className="text-[11px] font-medium text-emerald-700">
                            {lead.ownershipEvidence.yearsOwned} yrs owned —{' '}
                            {OWNERSHIP_SOURCE_LABELS[lead.ownershipEvidence.sourceType]}
                            {lead.ownershipEvidence.verifiedAtIso
                              ? ` · verified ${lead.ownershipEvidence.verifiedAtIso.slice(0, 10)}`
                              : ''}
                            {lead.ownershipEvidence.sourceNote
                              ? ` · ${lead.ownershipEvidence.sourceNote}`
                              : ''}
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400">
                            Not recorded — Google review history is not ownership evidence.
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                        <div className="md:col-span-3">
                          <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                            Evidence Source
                          </label>
                          <select
                            aria-label={`Ownership evidence source for ${lead.storeName}`}
                            value={draft.ownershipSource}
                            onChange={(e) =>
                              updateLeadDraft(lead, 'ownershipSource', e.target.value)
                            }
                            className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                          >
                            <option value="">Not recorded</option>
                            {OWNERSHIP_EVIDENCE_SOURCES.map((src) => (
                              <option key={src} value={src}>
                                {OWNERSHIP_SOURCE_LABELS[src]}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="md:col-span-2">
                          <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                            Years Owned
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={120}
                            step="0.5"
                            value={draft.ownershipYears}
                            onChange={(e) =>
                              updateLeadDraft(lead, 'ownershipYears', e.target.value)
                            }
                            placeholder="e.g., 14"
                            className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                          />
                        </div>
                        <div className="md:col-span-7">
                          <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                            Source Note (deed book/page, SOS filing, county, etc.)
                          </label>
                          <input
                            type="text"
                            value={draft.ownershipNote}
                            onChange={(e) =>
                              updateLeadDraft(lead, 'ownershipNote', e.target.value)
                            }
                            placeholder="Where the ownership record was verified…"
                            className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* SLIDE-OVER "FEELING-OUT" OUTREACH GENERATOR DRAWER                */}
      {/* ================================================================= */}
      {drawerTarget && activeOutreachBundle && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="feeling-out-drawer-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerTarget(null);
          }}
        >
          <div className="w-full max-w-2xl bg-white h-full shadow-2xl flex flex-col overflow-hidden">
            {/* Drawer Header */}
            <div className="bg-[#0A1628] text-white px-5 py-4 border-b border-[#C8A661]/35 flex items-start justify-between gap-4 shrink-0">
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10px] font-mono uppercase tracking-[0.16em] text-[#C8A661]">
                    Archetype-Tailored “Feeling-Out” Outreach
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#C8A661]/50 bg-white/10 text-[11px] font-semibold text-[#E5C989]">
                    <ArchetypeIcon archetype={drawerTarget.sellerArchetype} />
                    <span>{drawerTarget.sellerArchetype}</span>
                  </span>
                </div>
                <h2
                  id="feeling-out-drawer-title"
                  className="text-lg font-bold text-white truncate"
                >
                  {drawerTarget.storeName}
                </h2>
                <p className="text-xs text-slate-300 truncate">
                  {drawerTarget.address} · {drawerTarget.triggerLabel}
                </p>
                {drawerTarget.evidenceChips.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {drawerTarget.evidenceChips.slice(0, 4).map((chip) => (
                      <span
                        key={chip}
                        className="px-2 py-0.5 rounded bg-white/10 border border-white/15 text-[10px] text-slate-200"
                      >
                        {chip}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setDrawerTarget(null)}
                aria-label="Close outreach drawer"
                className="p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Format Selector Tabs */}
            <div className="bg-slate-50 border-b border-slate-200 px-5 py-2.5 flex items-center gap-1.5 overflow-x-auto shrink-0">
              <button
                type="button"
                onClick={() => handleSwitchDrawerFormat('buyer_demand_match')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
                  drawerFormat === 'buyer_demand_match'
                    ? 'bg-[#0A1628] text-white'
                    : 'text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                1. Buyer-Demand Match (Email / SMS)
              </button>
              <button
                type="button"
                onClick={() => handleSwitchDrawerFormat('market_multiple_bov')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
                  drawerFormat === 'market_multiple_bov'
                    ? 'bg-[#0A1628] text-white'
                    : 'text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                2. 2026 Market Multiple &amp; BOV Note
              </button>
              <button
                type="button"
                onClick={() => handleSwitchDrawerFormat('tear_sheet')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
                  drawerFormat === 'tear_sheet'
                    ? 'bg-[#0A1628] text-white'
                    : 'text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                3. 1-Page Printable Tear-Sheet
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {drawerError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                  {drawerError}
                </div>
              )}
              {drawerSuccess && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{drawerSuccess}</span>
                </div>
              )}

              {/* Owner Personalization & Email Dispatch Inputs */}
              {drawerFormat !== 'tear_sheet' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
                  <div>
                    <label
                      htmlFor="drawer-owner-name"
                      className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1"
                    >
                      Owner Name (Optional)
                    </label>
                    <input
                      id="drawer-owner-name"
                      type="text"
                      value={drawerOwnerName}
                      onChange={(e) => handleOwnerNameRegenerate(e.target.value)}
                      placeholder="e.g., David"
                      className="w-full px-3 py-2 text-xs rounded-md border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="drawer-owner-email"
                      className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1"
                    >
                      Owner Email (For Resend Delivery)
                    </label>
                    <input
                      id="drawer-owner-email"
                      type="email"
                      value={drawerOwnerEmail}
                      onChange={(e) => setDrawerOwnerEmail(e.target.value)}
                      placeholder="owner@store-email.com"
                      className="w-full px-3 py-2 text-xs rounded-md border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                    />
                  </div>
                </div>
              )}

              {/* Format 1 & 2: Editable Email + SMS */}
              {drawerFormat !== 'tear_sheet' && (
                <div className="space-y-4">
                  <div>
                    <label
                      htmlFor="drawer-email-subject"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Email Subject
                    </label>
                    <input
                      id="drawer-email-subject"
                      type="text"
                      value={drawerSubject}
                      onChange={(e) => setDrawerSubject(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label
                        htmlFor="drawer-email-body"
                        className="text-xs font-semibold text-slate-700"
                      >
                        Email Body (Includes CAN-SPAM Opt-Out Footer)
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyText(
                            'email',
                            `Subject: ${drawerSubject}\n\n${drawerBody}`
                          )
                        }
                        className="text-xs font-semibold text-[#0A1628] hover:text-[#9A742B] inline-flex items-center gap-1"
                      >
                        {copiedKey === 'email' ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Copied Email</span>
                          </>
                        ) : (
                          <>
                            <ClipboardCopy className="w-3.5 h-3.5" />
                            <span>Copy Email</span>
                          </>
                        )}
                      </button>
                    </div>
                    <textarea
                      id="drawer-email-body"
                      rows={13}
                      value={drawerBody}
                      onChange={(e) => setDrawerBody(e.target.value)}
                      className="w-full px-3 py-2.5 text-xs font-mono leading-relaxed rounded-lg border border-slate-300 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                    />
                  </div>

                  {drawerFormat === 'buyer_demand_match' && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-800">
                          Short SMS / Text Message Version
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopyText('sms', drawerSmsBody)}
                          className="text-xs font-semibold text-[#0A1628] hover:text-[#9A742B] inline-flex items-center gap-1"
                        >
                          {copiedKey === 'sms' ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Copied SMS</span>
                            </>
                          ) : (
                            <>
                              <ClipboardCopy className="w-3.5 h-3.5" />
                              <span>Copy SMS</span>
                            </>
                          )}
                        </button>
                      </div>
                      <textarea
                        rows={3}
                        value={drawerSmsBody}
                        onChange={(e) => setDrawerSmsBody(e.target.value)}
                        className="w-full px-3 py-2 text-xs rounded-md border border-slate-300 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Format 3: 1-Page Executive Printable Drop-In / Direct Mail Tear-Sheet */}
              {drawerFormat === 'tear_sheet' && (
                <div className="rounded-xl border border-slate-300 bg-white overflow-hidden shadow-xs">
                  <div className="bg-[#0A1628] text-white px-5 py-4 border-b-4 border-[#C8A661]">
                    <div className="text-[10px] font-mono uppercase tracking-[0.18em] text-[#C8A661] font-bold">
                      GRAND STAGE EXITS × WASHBIZHUB
                    </div>
                    <div className="text-base font-bold mt-0.5">
                      Confidential 2026 Owner Market &amp; Exit Brief
                    </div>
                    <div className="text-[11px] text-slate-300 mt-0.5">
                      Prepared Privately: {activeOutreachBundle.printableTearSheet.issuedDateLabel}{' '}
                      · 100% Off-Market · Zero Public Listing
                    </div>
                  </div>

                  <div className="p-5 space-y-4 text-xs text-slate-700">
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                      <div>
                        <div className="text-[10px] font-mono uppercase tracking-wider text-teal-700 font-bold">
                          Prepared Exclusively For The Owner Of
                        </div>
                        <div className="text-base font-bold text-[#0A1628] mt-0.5">
                          {activeOutreachBundle.printableTearSheet.storeName}
                        </div>
                        <div className="text-xs text-slate-600">
                          {activeOutreachBundle.printableTearSheet.storeAddress}
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-semibold self-start ${archetypeToneClass(
                          activeOutreachBundle.printableTearSheet.sellerArchetype
                        )}`}
                      >
                        <ArchetypeIcon
                          archetype={activeOutreachBundle.printableTearSheet.sellerArchetype}
                        />
                        <span>{activeOutreachBundle.printableTearSheet.sellerArchetype}</span>
                      </span>
                    </div>

                    {/* Complimentary $2,500+ Institutional BOV & Retirement Exit Roadmap Callout */}
                    <div className="rounded-lg border border-[#C8A661] bg-[#0A1628]/5 overflow-hidden">
                      <div className="bg-[#0A1628] px-3.5 py-2 text-[10px] font-mono font-bold uppercase tracking-wider text-[#C8A661]">
                        {activeOutreachBundle.printableTearSheet.complimentaryOfferHeadline}
                      </div>
                      <p className="px-3.5 py-2.5 text-xs text-slate-800 leading-relaxed">
                        {activeOutreachBundle.printableTearSheet.complimentaryOfferBody}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="border border-slate-200 rounded-lg p-3.5">
                        <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
                          2026 Preliminary Market BOV Range
                        </div>
                        <div className="text-xl font-bold text-[#0A1628] tabular-nums mt-1">
                          {activeOutreachBundle.printableTearSheet.valuationRangeLabel}
                        </div>
                        <div className="text-xs font-semibold text-teal-700 mt-0.5">
                          Corridor Band: {activeOutreachBundle.printableTearSheet.multipleLabel}
                        </div>
                      </div>

                      <div className="border border-[#C8A661]/60 bg-amber-50/40 rounded-lg p-3.5 space-y-1">
                        <div className="text-[10px] font-mono uppercase tracking-wider text-[#9A742B]">
                          Tailored Exit Catalyst &amp; Advisory Angle
                        </div>
                        <div className="text-sm font-bold text-[#0A1628]">
                          {activeOutreachBundle.printableTearSheet.triggerInsight}
                        </div>
                        <div className="text-[11px] text-slate-600 leading-snug">
                          {activeOutreachBundle.printableTearSheet.archetypeAngle}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#0A1628]">
                        Why We Reached Out To Your Store
                      </div>
                      <p className="leading-relaxed">
                        <strong>1. Active Buyer Demand:</strong>{' '}
                        {activeOutreachBundle.printableTearSheet.buyerDemandBullet}
                      </p>
                      <p className="leading-relaxed">
                        <strong>2. Corridor Fundamentals:</strong>{' '}
                        {activeOutreachBundle.printableTearSheet.renterMarketBullet}
                      </p>
                      {activeOutreachBundle.printableTearSheet.evidenceChips.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          {activeOutreachBundle.printableTearSheet.evidenceChips.map((chip) => (
                            <span
                              key={chip}
                              className="px-2 py-0.5 rounded border border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-700"
                            >
                              {chip}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="space-y-2">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#0A1628]">
                        Three Zero-Pressure Ways To Explore Your Numbers
                      </div>
                      <ul className="space-y-1.5">
                        {activeOutreachBundle.printableTearSheet.noPressureOptions.map((opt) => (
                          <li
                            key={opt}
                            className="p-2.5 rounded-md border border-slate-200 bg-slate-50/70 leading-relaxed"
                          >
                            {opt}
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="rounded-lg bg-[#0A1628] text-white p-4 space-y-1.5 border-t-2 border-[#C8A661]">
                      <div className="text-[10px] font-mono uppercase tracking-wider text-[#C8A661] font-bold">
                        Grand Stage Exits · Direct Confidential Advisory Desk
                      </div>
                      <div className="text-sm font-bold">
                        {GSE_BROKER_NAME} — Laundromat Specialist
                      </div>
                      <div className="text-xs text-slate-200">
                        Grand Stage Exits Desk: {GSE_TOLL_FREE_PHONE} · {GSE_BROKER_EMAIL}
                      </div>
                      <div className="pt-1 text-[11px] text-slate-300 space-y-0.5">
                        <div>
                          <span className="font-semibold text-[#E5C989]">Run Instant Free BOV:</span>{' '}
                          {WBH_BOV_URL}
                        </div>
                        <div>
                          <span className="font-semibold text-white">Confidential Seller Intake:</span>{' '}
                          {GSE_INTAKE_BASE_URL}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Sticky Drawer Footer Actions */}
            <div className="border-t border-slate-200 bg-slate-50 px-5 py-3.5 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
              <div className="flex items-center gap-2">
                {drawerFormat !== 'tear_sheet' ? (
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyText('footer', `Subject: ${drawerSubject}\n\n${drawerBody}`)
                    }
                    className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-800 flex items-center gap-1.5 whitespace-nowrap"
                  >
                    {copiedKey === 'footer' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Copied Text</span>
                      </>
                    ) : (
                      <>
                        <ClipboardCopy className="w-3.5 h-3.5" />
                        <span>Copy Text</span>
                      </>
                    )}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-800 flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Print Page</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    const file = downloadScoutTearSheetPdf(
                      activeOutreachBundle.printableTearSheet
                    );
                    setDrawerSuccess(`Downloaded 1-page printable tear-sheet: ${file}`);
                  }}
                  className="px-3.5 py-2 rounded-lg border border-[#C8A661] bg-[#C8A661]/15 hover:bg-[#C8A661]/25 text-xs font-semibold text-[#0A1628] flex items-center gap-1.5 whitespace-nowrap"
                >
                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Download 1-Page Tear-Sheet PDF</span>
                </button>
              </div>

              {drawerFormat !== 'tear_sheet' && (
                <button
                  type="button"
                  disabled={sendingEmail || !drawerOwnerEmail.trim()}
                  onClick={() => void handleSendOutreachEmail()}
                  className="px-4 py-2 rounded-lg bg-[#0A1628] hover:bg-[#162d52] disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                >
                  {sendingEmail ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C8A661]" />
                      <span>Sending via Resend…</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                      <span>Send Email via Resend</span>
                    </>
                  )}
                </button>
              )}

              {drawerFormat === 'tear_sheet' && (
                <a
                  href={buildScoutGseIntakeUrl({
                    storeName: drawerTarget.storeName,
                    address: drawerTarget.address,
                    city: drawerTarget.city,
                    state: drawerTarget.state,
                    bovLowUsd: drawerTarget.bovLowUsd,
                    bovHighUsd: drawerTarget.bovHighUsd,
                    sellerArchetype: drawerTarget.sellerArchetype,
                    evidenceTags: drawerTarget.evidenceChips,
                    triggerLabel: drawerTarget.triggerLabel,
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 rounded-lg bg-[#0A1628] hover:bg-[#162d52] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                >
                  <span>Open GSE Intake</span>
                  <ExternalLink className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
