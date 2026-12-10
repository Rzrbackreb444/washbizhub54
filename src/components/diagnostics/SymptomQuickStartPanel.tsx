import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  CheckCircle2,
  Clock,
  CreditCard,
  Droplets,
  ExternalLink,
  Flame,
  Loader2,
  Lock,
  Mic,
  MicOff,
  Power,
  RotateCw,
  Thermometer,
  Volume2,
  Waves,
  Wrench,
  Zap,
} from 'lucide-react';
import { getPartOrderLinks } from '../../config/oem-parts-links';
import type { EquipmentBrandId } from '../../engines/equipmentValuation';
import type { FixOrReplaceMachineType } from '../../engines/fixOrReplace';
import { auth, signInWithGoogle } from '../../lib/firebase';
import { useCredits } from '../../context/CreditsContext';
import { useJourneyEntitlements } from '../../hooks/useJourneyEntitlements';
import ProPaywallModal from '../ProPaywallModal';
import SafetyLockoutAlert, { type SafetyHazardType } from './SafetyLockoutAlert';
import DiagnosticTechWorkflowsPanel, {
  parseMidpointUsdFromRange,
} from './DiagnosticTechWorkflowsPanel';
import type { FixOrReplacePrefillPayload } from './PhotoDiagnosisPanel';

export interface SymptomTile {
  id: string;
  label: string;
  searchToken: string;
  promptText: string;
  machineType: 'washer' | 'dryer' | 'payment' | 'unknown';
  Icon: typeof Droplets;
}

export const COMMERCIAL_SYMPTOM_TILES: readonly SymptomTile[] = [
  {
    id: 'wont-drain',
    label: "Won't Drain",
    searchToken: 'drain',
    promptText: 'Commercial washer will not drain water at end of wash or rinse cycle',
    machineType: 'washer',
    Icon: Droplets,
  },
  {
    id: 'door-lock',
    label: 'Door Lock / Latch',
    searchToken: 'door',
    promptText: 'Washer door will not lock to start cycle or remains locked after cycle completes',
    machineType: 'washer',
    Icon: Lock,
  },
  {
    id: 'no-heat',
    label: 'Dryer No Heat',
    searchToken: 'heat',
    promptText: 'Commercial gas dryer tumbles normally but produces zero heat or fails ignition',
    machineType: 'dryer',
    Icon: Flame,
  },
  {
    id: 'wont-spin',
    label: "Won't Spin / Unbalance",
    searchToken: 'spin',
    promptText: 'Washer skips high-speed extract spin or repeatedly stops with unbalance fault',
    machineType: 'washer',
    Icon: RotateCw,
  },
  {
    id: 'wont-fill',
    label: "Won't Fill Water",
    searchToken: 'fill',
    promptText: 'Washer fills very slowly or does not fill with water after cycle starts',
    machineType: 'washer',
    Icon: Waves,
  },
  {
    id: 'loud-bearing',
    label: 'Loud Bearing Rumble',
    searchToken: 'bearing',
    promptText: 'Washer makes loud roaring or grinding noise during high-speed spin with brown rust behind tub',
    machineType: 'washer',
    Icon: Volume2,
  },
  {
    id: 'card-offline',
    label: 'Card / Coin Offline',
    searchToken: 'payment',
    promptText: 'Nayax, PayRange, or coin drop not registering payment or stuck offline',
    machineType: 'payment',
    Icon: CreditCard,
  },
  {
    id: 'overheating',
    label: 'Overheat / High-Limit',
    searchToken: 'limit',
    promptText: 'Commercial dryer trips high-limit thermostat or shuts down mid-cycle on airflow fault',
    machineType: 'dryer',
    Icon: Thermometer,
  },
  {
    id: 'inverter-motor',
    label: 'Inverter / Motor Fault',
    searchToken: 'motor',
    promptText: 'Washer inverter drive trips or basket fails to turn during wash and extract',
    machineType: 'washer',
    Icon: Zap,
  },
  {
    id: 'water-leak',
    label: 'Leaking Water',
    searchToken: 'leak',
    promptText: 'Water leaking underneath washer front door boot, drain valve, or rear tub seal',
    machineType: 'washer',
    Icon: Droplets,
  },
  {
    id: 'belt-drum',
    label: 'Dryer Drum Jammed',
    searchToken: 'belt',
    promptText: 'Dryer motor runs and hums but tumbler drum does not rotate or belt squeals',
    machineType: 'dryer',
    Icon: Wrench,
  },
  {
    id: 'dead-display',
    label: 'No Power / Blank Display',
    searchToken: 'power',
    promptText: 'Machine control display is completely dark despite breaker being on',
    machineType: 'unknown',
    Icon: Power,
  },
];

interface SymptomAiDiagnosisResponse {
  summary: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  safetyHazards: SafetyHazardType[];
  likelyCauses: Array<{
    cause: string;
    likelihood: 'high' | 'medium' | 'low';
    verificationTest: string;
  }>;
  diagnosticSteps: string[];
  suspectedParts: Array<{
    partName: string;
    estimatedCostUsd: string;
    notes: string;
  }>;
  estimatedRepairTimeMinutes: number;
  estimatedRepairCostLowUsd: number;
  estimatedRepairCostHighUsd: number;
  whenToCallTechnician: string;
  matchedCatalogCodes: Array<{
    slug: string;
    manufacturer: string;
    code: string;
    title: string;
    machineType: string;
  }>;
  analyzedAt: string;
  modelUsed: string;
}

interface SymptomQuickStartPanelProps {
  brands: readonly string[];
  selectedBrand: string;
  onSelectBrand: (brand: string) => void;
  onQuickFilterCatalog: (token: string) => void;
  onNavigate: (path: string) => void;
  onPrefillFixOrReplace: (payload: FixOrReplacePrefillPayload) => void;
}

function mapBrandNameToId(brandName: string): EquipmentBrandId | undefined {
  const lower = brandName.toLowerCase();
  if (lower.includes('speed queen')) return 'speed_queen';
  if (lower.includes('dexter')) return 'dexter';
  if (lower.includes('girbau') || lower.includes('continental')) return 'continental_girbau';
  if (lower.includes('huebsch')) return 'huebsch';
  if (lower.includes('unimac')) return 'unimac';
  if (lower.includes('wascomat')) return 'wascomat';
  if (lower.includes('electrolux')) return 'electrolux';
  if (lower.includes('maytag')) return 'maytag';
  if (lower.includes('lg')) return 'lg';
  if (lower.includes('alliance')) return 'alliance';
  return undefined;
}

export default function SymptomQuickStartPanel({
  brands,
  selectedBrand,
  onSelectBrand,
  onQuickFilterCatalog,
  onNavigate,
  onPrefillFixOrReplace,
}: SymptomQuickStartPanelProps) {
  const [activeTileId, setActiveTileId] = useState<string | null>(null);
  const [symptomInput, setSymptomInput] = useState('');
  const [modelInput, setModelInput] = useState('');
  const [machineType, setMachineType] = useState<'unknown' | 'washer' | 'dryer' | 'payment' | 'stack'>('unknown');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCatalogMatches, setErrorCatalogMatches] = useState<
    SymptomAiDiagnosisResponse['matchedCatalogCodes']
  >([]);
  const { isSignedIn, unlimited } = useCredits();
  const { hasServiceGuyPro, refresh: refreshEntitlements } = useJourneyEntitlements();
  const voiceUnlocked = Boolean(unlimited || hasServiceGuyPro);
  const [voicePaywallOpen, setVoicePaywallOpen] = useState(false);

  const [signingIn, setSigningIn] = useState(false);
  const [requiresAuthPrompt, setRequiresAuthPrompt] = useState(false);
  const [quotaInfo, setQuotaInfo] = useState<{
    usedToday: number;
    dailyLimit: number | null;
    remainingToday: number | null;
    unlimited: boolean;
  } | null>(null);
  const [diagnosis, setDiagnosis] = useState<SymptomAiDiagnosisResponse | null>(null);
  const [voiceListening, setVoiceListening] = useState(false);

  function handleVoiceSymptomToggle() {
    if (!voiceUnlocked) {
      setVoicePaywallOpen(true);
      return;
    }
    if (typeof window === 'undefined') return;
    const SpeechRecCtor =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown })
        .webkitSpeechRecognition;
    if (!SpeechRecCtor) {
      setError('Voice dictation is not supported in this browser. Type your symptom or tap a tile above.');
      return;
    }
    try {
      const recognition = new SpeechRecCtor() as {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onstart?: () => void;
        onend?: () => void;
        onerror?: () => void;
        onresult?: (ev: { results?: ArrayLike<ArrayLike<{ transcript?: string }>> }) => void;
        start: () => void;
      };
      recognition.lang = 'en-US';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.onstart = () => {
        setVoiceListening(true);
        setError(null);
      };
      recognition.onend = () => setVoiceListening(false);
      recognition.onerror = () => {
        setVoiceListening(false);
        setError('Could not capture voice audio. Check microphone permissions or type the symptom.');
      };
      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          setSymptomInput((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
        }
      };
      recognition.start();
    } catch {
      setVoiceListening(false);
    }
  }

  async function handleSignInForAi() {
    setSigningIn(true);
    setError(null);
    try {
      await signInWithGoogle();
      setRequiresAuthPrompt(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Google sign-in was cancelled or blocked.'
      );
    } finally {
      setSigningIn(false);
    }
  }

  function handleTileClick(tile: SymptomTile) {
    setActiveTileId(tile.id);
    setSymptomInput(tile.promptText);
    setMachineType(tile.machineType);
    onQuickFilterCatalog(tile.searchToken);
  }

  async function handleRunSymptomTriage(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmed = symptomInput.trim();
    if (trimmed.length < 5) {
      setError('Describe the symptom in at least 5 characters (or tap a Quick-Start tile above).');
      return;
    }

    setLoading(true);
    setError(null);
    setRequiresAuthPrompt(false);
    setErrorCatalogMatches([]);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (auth.currentUser) {
        const idToken = await auth.currentUser.getIdToken();
        headers.Authorization = `Bearer ${idToken}`;
      }
      const resp = await fetch('/api/diagnostics/symptom', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          symptom: trimmed,
          manufacturer: selectedBrand !== 'ALL' ? selectedBrand : undefined,
          model: modelInput.trim() || undefined,
          machineType: machineType !== 'unknown' ? machineType : undefined,
        }),
      });
      const data = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        requiresAuth?: boolean;
        diagnosis?: SymptomAiDiagnosisResponse;
        quota?: {
          usedToday: number;
          dailyLimit: number | null;
          remainingToday: number | null;
          unlimited: boolean;
        } | null;
        matchedCatalogCodes?: SymptomAiDiagnosisResponse['matchedCatalogCodes'];
        error?: string;
      } | null;

      if (!resp.ok || !data?.ok || !data.diagnosis) {
        if (resp.status === 401 || data?.requiresAuth) {
          setRequiresAuthPrompt(true);
        }
        if (Array.isArray(data?.matchedCatalogCodes) && data.matchedCatalogCodes.length > 0) {
          setErrorCatalogMatches(data.matchedCatalogCodes);
        }
        throw new Error(data?.error || `Symptom diagnosis failed (HTTP ${resp.status}).`);
      }
      if (data.quota) setQuotaInfo(data.quota);
      setDiagnosis(data.diagnosis);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Symptom diagnosis failed. Please retry.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="rounded-2xl bg-[#0A1628] border border-slate-800 p-5 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-base sm:text-lg font-extrabold text-white">
            Symptom Quick-Start &amp; AI Field Triage
          </h2>
          <p className="text-xs text-slate-400">
            Tap a common failure to filter matching codes below, or run a live Gemini diagnostic checklist with multimeter tests.
          </p>
        </div>
        {activeTileId && (
          <button
            type="button"
            onClick={() => {
              setActiveTileId(null);
              setSymptomInput('');
              onQuickFilterCatalog('');
            }}
            className="text-xs font-semibold text-[#2BB5B2] hover:text-white self-start sm:self-auto"
          >
            Clear Symptom Filter
          </button>
        )}
      </div>

      {/* 12-Tile Symptom Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {COMMERCIAL_SYMPTOM_TILES.map((tile) => {
          const Icon = tile.Icon;
          const active = activeTileId === tile.id;
          return (
            <button
              key={tile.id}
              type="button"
              onClick={() => handleTileClick(tile)}
              className={`min-h-[56px] p-2.5 rounded-xl border text-left transition-colors flex items-center gap-2 ${
                active
                  ? 'bg-[#C8A661]/20 border-[#C8A661] text-white'
                  : 'bg-[#07101F] border-slate-800 hover:border-slate-600 text-slate-300 hover:text-white'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${active ? 'text-[#C8A661]' : 'text-[#2BB5B2]'}`}
                aria-hidden="true"
              />
              <span className="text-xs font-bold leading-tight">{tile.label}</span>
            </button>
          );
        })}
      </div>

      {/* Live AI Triage Form */}
      <form onSubmit={handleRunSymptomTriage} className="space-y-3 pt-2 border-t border-slate-800/80">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-6 flex gap-2">
            <label htmlFor="wbh-symptom-input" className="sr-only">
              Describe equipment symptom
            </label>
            <input
              id="wbh-symptom-input"
              type="text"
              value={symptomInput}
              onChange={(e) => setSymptomInput(e.target.value)}
              placeholder="Type or dictate symptom (e.g., Dexter T-400 stops mid-rinse, drain valve clicks)..."
              maxLength={800}
              className="flex-1 min-h-[44px] rounded-lg bg-[#07101F] border border-slate-700 px-3.5 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#C8A661]"
            />
            <button
              type="button"
              onClick={handleVoiceSymptomToggle}
              aria-label={
                !voiceUnlocked
                  ? 'Unlock Voice Symptom Triage with Service Guy AI Pro'
                  : voiceListening
                    ? 'Listening for voice symptom'
                    : 'Dictate machine symptom with microphone'
              }
              title={
                voiceUnlocked
                  ? 'Voice Symptom Triage'
                  : 'Voice Symptom Triage (Service Guy AI Pro — $49/mo)'
              }
              className={`min-h-[44px] px-3 rounded-lg border inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors ${
                voiceListening
                  ? 'bg-red-600/20 border-red-400 text-red-300'
                  : voiceUnlocked
                    ? 'bg-[#07101F] border-slate-700 hover:border-[#2BB5B2] text-[#2BB5B2]'
                    : 'bg-[#07101F] border-[#C8A661]/45 hover:border-[#C8A661] text-[#C8A661]'
              }`}
            >
              {voiceListening ? (
                <MicOff className="w-4 h-4 animate-pulse" aria-hidden="true" />
              ) : (
                <>
                  <Mic className="w-4 h-4" aria-hidden="true" />
                  {!voiceUnlocked && <Lock className="w-3 h-3" aria-hidden="true" />}
                </>
              )}
            </button>
          </div>

          <div className="sm:col-span-3">
            <select
              value={selectedBrand}
              onChange={(e) => onSelectBrand(e.target.value)}
              aria-label="Select brand for symptom triage"
              className="w-full min-h-[44px] rounded-lg bg-[#07101F] border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-[#C8A661]"
            >
              <option value="ALL">Any Brand</option>
              {brands.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-3">
            <input
              type="text"
              value={modelInput}
              onChange={(e) => setModelInput(e.target.value)}
              placeholder="Model (optional, e.g. SC40)"
              maxLength={80}
              aria-label="Machine model number"
              className="w-full min-h-[44px] rounded-lg bg-[#07101F] border border-slate-700 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#C8A661]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span>Machine:</span>
            {(['unknown', 'washer', 'dryer', 'stack', 'payment'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setMachineType(t)}
                className={`px-2.5 py-1 rounded-md border text-xs font-semibold capitalize ${
                  machineType === t
                    ? 'bg-[#2BB5B2]/20 border-[#2BB5B2] text-white'
                    : 'bg-[#07101F] border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {t === 'unknown' ? 'Auto' : t}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {isSignedIn && (quotaInfo || unlimited) && (
              <span className="text-[11px] font-mono text-slate-400">
                {quotaInfo?.unlimited || unlimited
                  ? 'Unlimited AI (Pro / Admin)'
                  : quotaInfo?.dailyLimit != null
                    ? `${quotaInfo.remainingToday ?? 0}/${quotaInfo.dailyLimit} AI checks left today`
                    : ''}
              </span>
            )}
            <button
              type="submit"
              disabled={loading}
              className="min-h-[42px] px-5 py-2 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] disabled:opacity-60 text-[#07101F] text-xs font-extrabold inline-flex items-center gap-2"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Triaging Symptom...</span>
                </>
              ) : (
                <>
                  <Zap className="w-4 h-4" aria-hidden="true" />
                  <span>{isSignedIn ? 'Run AI Field Diagnosis' : 'Run AI Diagnosis (Free Sign-In)'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </form>

      {error && (
        <div
          role="alert"
          className="rounded-xl bg-red-950/40 border border-red-500/45 p-3.5 text-xs text-red-200 space-y-2.5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
            {requiresAuthPrompt && !isSignedIn && (
              <button
                type="button"
                onClick={handleSignInForAi}
                disabled={signingIn}
                className="shrink-0 min-h-[34px] px-3.5 py-1.5 rounded-md bg-[#C8A661] hover:bg-[#d8b873] disabled:opacity-60 text-[#07101F] font-extrabold text-xs"
              >
                {signingIn ? 'Signing in...' : 'Sign In with Google (Free)'}
              </button>
            )}
          </div>
          {errorCatalogMatches.length > 0 && (
            <div className="pt-2 border-t border-red-500/25 space-y-1.5">
              <div className="text-[11px] font-mono uppercase tracking-wider text-slate-300">
                Matching Verified WashBizHub Fault Guides:
              </div>
              <div className="flex flex-wrap gap-2">
                {errorCatalogMatches.map((m) => (
                  <button
                    key={m.slug}
                    type="button"
                    onClick={() => onNavigate(`/error-codes/${m.slug}`)}
                    className="px-2.5 py-1 rounded-md bg-[#0A1628] border border-slate-700 hover:border-[#C8A661] text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5"
                  >
                    <span className="font-mono text-[#2BB5B2]">{m.code}</span>
                    <span>{m.manufacturer}</span>
                    <ArrowRight className="w-3 h-3 text-[#C8A661]" aria-hidden="true" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {diagnosis && (
        <div className="rounded-xl bg-[#0F172A] border border-[#2BB5B2]/40 p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-slate-800">
            <div className="space-y-1">
              <div className="text-xs font-mono uppercase tracking-wider text-[#2BB5B2] font-bold">
                AI Field Triage Plan
              </div>
              <p className="text-sm text-white font-semibold leading-relaxed">{diagnosis.summary}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0 text-xs font-mono">
              <span className="px-2.5 py-1 rounded bg-[#0A1628] border border-slate-700 text-slate-200 inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />~
                {diagnosis.estimatedRepairTimeMinutes} min
              </span>
              <span className="px-2.5 py-1 rounded bg-[#C8A661]/15 border border-[#C8A661]/40 text-[#E5C989] font-bold">
                ${diagnosis.estimatedRepairCostLowUsd.toLocaleString('en-US')}–$
                {diagnosis.estimatedRepairCostHighUsd.toLocaleString('en-US')}
              </span>
            </div>
          </div>

          <SafetyLockoutAlert hazards={diagnosis.safetyHazards} compact />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 space-y-3">
              <h3 className="text-sm font-extrabold text-white">Ordered Diagnostic Steps</h3>
              <ol className="space-y-2">
                {diagnosis.diagnosticSteps.map((step, i) => (
                  <li key={`${i}-${step.slice(0, 16)}`} className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-200">
                    <span className="w-5 h-5 rounded-full bg-[#C8A661]/20 border border-[#C8A661]/45 text-[#E5C989] text-[11px] font-mono font-bold flex items-center justify-center shrink-0 mt-0.5">
                      {i + 1}
                    </span>
                    <span className="leading-relaxed">{step}</span>
                  </li>
                ))}
              </ol>
            </div>

            <div className="lg:col-span-5 space-y-4">
              <div className="space-y-2">
                <h3 className="text-sm font-extrabold text-white">Likely Causes &amp; Verification</h3>
                <div className="space-y-2">
                  {diagnosis.likelyCauses.map((c, idx) => (
                    <div
                      key={`${idx}-${c.cause.slice(0, 16)}`}
                      className="rounded-lg bg-[#0A1628] border border-slate-800 p-3 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white">{c.cause}</span>
                        <span className="text-[10px] font-mono uppercase text-[#2BB5B2] font-bold">
                          {c.likelihood}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400">Test: {c.verificationTest}</p>
                    </div>
                  ))}
                </div>
              </div>

              {diagnosis.suspectedParts.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-sm font-extrabold text-white">
                    Suspected OEM Parts (Click to Order)
                  </h3>
                  <div className="space-y-2">
                    {diagnosis.suspectedParts.map((p, idx) => {
                      const partLinks = getPartOrderLinks({
                        brand: selectedBrand !== 'ALL' ? selectedBrand : undefined,
                        partName: p.partName,
                        machineType: machineType !== 'unknown' ? machineType : undefined,
                      });
                      return (
                        <div
                          key={`${idx}-${p.partName}`}
                          className="rounded-lg bg-[#0A1628] border border-slate-800 hover:border-[#C8A661]/50 px-3 py-2.5 space-y-2 text-xs transition-colors"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <a
                                href={partLinks.distributorOrderUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-bold text-white hover:text-[#E5C989] inline-flex items-center gap-1"
                              >
                                <span className="truncate">{p.partName}</span>
                                <ExternalLink className="w-3 h-3 text-[#C8A661] shrink-0" aria-hidden="true" />
                              </a>
                              <div className="text-[11px] text-slate-400">{p.notes}</div>
                            </div>
                            <span className="font-mono font-bold text-[#C8A661] shrink-0">
                              {p.estimatedCostUsd}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-800/80">
                            <a
                              href={partLinks.distributorOrderUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2 py-1 rounded bg-[#C8A661] hover:bg-[#d8b873] text-[#07101F] text-[10px] font-extrabold inline-flex items-center gap-1"
                            >
                              <span>Order OEM (AAdvantage)</span>
                              <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
                            </a>
                            <a
                              href={partLinks.oemCatalogUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2 py-1 rounded bg-[#0F172A] border border-slate-700 hover:border-[#2BB5B2] text-[10px] font-semibold text-slate-200 inline-flex items-center gap-1"
                            >
                              <span>OEM Catalog</span>
                              <ExternalLink className="w-2.5 h-2.5 text-[#2BB5B2]" aria-hidden="true" />
                            </a>
                            <a
                              href={partLinks.amazonSearchUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2 py-1 rounded bg-amber-500/15 border border-amber-500/35 hover:bg-amber-500/25 text-[10px] font-semibold text-amber-200 inline-flex items-center gap-1"
                            >
                              <span>Amazon Parts/Tools</span>
                              <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          <DiagnosticTechWorkflowsPanel
            brand={selectedBrand !== 'ALL' ? selectedBrand : undefined}
            brandId={selectedBrand !== 'ALL' ? mapBrandNameToId(selectedBrand) : undefined}
            machineType={
              machineType === 'washer' || machineType === 'dryer' || machineType === 'stack'
                ? machineType
                : 'washer'
            }
            codeOrSymptomTitle={symptomInput.trim() || diagnosis.summary}
            estimatedRepairMinutes={diagnosis.estimatedRepairTimeMinutes}
            parts={diagnosis.suspectedParts.map((p, idx) => ({
              id: `symptom-part-${idx}`,
              name: p.partName,
              estimatedPriceUsd: parseMidpointUsdFromRange(p.estimatedCostUsd, 85),
              priceDisplay: p.estimatedCostUsd,
              notes: p.notes,
            }))}
            onNavigate={onNavigate}
            onPrefillFixOrReplace={onPrefillFixOrReplace}
            defaultOpenWorkflow={null}
          />

          {diagnosis.whenToCallTechnician && (
            <div className="rounded-lg bg-[#0A1628] border border-slate-800 p-3 text-xs text-slate-300 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#C8A661] shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                <strong className="text-white">Escalate to Licensed Tech When:</strong>{' '}
                {diagnosis.whenToCallTechnician}
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-800">
            <div className="flex flex-wrap gap-2">
              {diagnosis.matchedCatalogCodes.map((m) => (
                <button
                  key={m.slug}
                  type="button"
                  onClick={() => onNavigate(`/error-codes/${m.slug}`)}
                  className="px-3 py-1.5 rounded-lg bg-[#0A1628] border border-slate-700 hover:border-[#C8A661] text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5"
                >
                  <span className="font-mono text-[#2BB5B2]">{m.code}</span>
                  <span>{m.manufacturer}</span>
                  <ArrowRight className="w-3 h-3 text-[#C8A661]" aria-hidden="true" />
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                const avgRepair = Math.round(
                  (diagnosis.estimatedRepairCostLowUsd + diagnosis.estimatedRepairCostHighUsd) / 2
                );
                const resolvedType: FixOrReplaceMachineType | undefined =
                  machineType === 'washer' || machineType === 'dryer' || machineType === 'stack'
                    ? machineType
                    : undefined;
                onPrefillFixOrReplace({
                  brand: selectedBrand !== 'ALL' ? mapBrandNameToId(selectedBrand) : undefined,
                  machineType: resolvedType,
                  repairCostUsd: avgRepair,
                });
              }}
              className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#2BB5B2]/15 hover:bg-[#2BB5B2]/25 border border-[#2BB5B2]/45 text-[#2BB5B2] text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Calculator className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Compare Fix vs. Replace ROI</span>
            </button>
          </div>
        </div>
      )}
      <ProPaywallModal
        open={voicePaywallOpen}
        onClose={() => setVoicePaywallOpen(false)}
        featureLabel="Hands-Free Voice Symptom Triage"
        preset="service_guy"
        initialTier="service_guy_pro"
        onVerifiedSubscription={() => refreshEntitlements()}
      />
    </section>
  );
}
