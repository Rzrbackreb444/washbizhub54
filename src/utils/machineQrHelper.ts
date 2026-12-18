import QRCode from 'qrcode';
import type { EquipmentBrandId } from '../engines/equipmentValuation';
import type { EquipmentRecord } from '../types/washbiz';

export interface MachineQrDescriptor {
  id: string;
  label: string;
  category: string;
  capacity: string;
  locationName?: string;
  serialNumber?: string;
  brandOverride?: string | null;
}

export interface ParsedMachineQrContext {
  brand: string | null;
  machineLabel: string | null;
  machineType: string | null;
  capacity: string | null;
  locationName: string | null;
  machineId: string | null;
  serialNumber: string | null;
}

const BRAND_MATCH_RULES: ReadonlyArray<{
  pattern: RegExp;
  faultCodeBrand: string;
  valuationBrandId: EquipmentBrandId;
}> = [
  { pattern: /\bspeed\s*queen\b|\bsq[-\s]?\d/i, faultCodeBrand: 'Speed Queen', valuationBrandId: 'speed_queen' },
  { pattern: /\bdexter\b|\bt-?(?:300|400|450|600|750|900|950|1200|1450)\b/i, faultCodeBrand: 'Dexter', valuationBrandId: 'dexter' },
  { pattern: /\bhuebsch\b/i, faultCodeBrand: 'Huebsch', valuationBrandId: 'huebsch' },
  { pattern: /\bunimac\b/i, faultCodeBrand: 'UniMac', valuationBrandId: 'unimac' },
  { pattern: /\bcontinental\b|\bgirbau\b|\beh0?\d{2}\b/i, faultCodeBrand: 'Continental Girbau', valuationBrandId: 'continental_girbau' },
  { pattern: /\bwascomat\b/i, faultCodeBrand: 'Wascomat', valuationBrandId: 'wascomat' },
  { pattern: /\belectrolux\b/i, faultCodeBrand: 'Electrolux', valuationBrandId: 'electrolux' },
  { pattern: /\bmaytag\b|\bwhirlpool\b|\bmhn\d/i, faultCodeBrand: 'Maytag', valuationBrandId: 'maytag' },
  { pattern: /\blg\b|\bgiant[-\s]?c\b|\btitan[-\s]?c\b/i, faultCodeBrand: 'LG', valuationBrandId: 'lg' },
  { pattern: /\badc\b|\bamerican\s*dryer\b/i, faultCodeBrand: 'ADC', valuationBrandId: 'other' },
  { pattern: /\bipso\b/i, faultCodeBrand: 'IPSO', valuationBrandId: 'alliance' },
  { pattern: /\bprimus\b/i, faultCodeBrand: 'Primus', valuationBrandId: 'alliance' },
  { pattern: /\bcissell\b/i, faultCodeBrand: 'Cissell', valuationBrandId: 'alliance' },
  { pattern: /\bmilnor\b/i, faultCodeBrand: 'Milnor', valuationBrandId: 'other' },
  { pattern: /\bmiele\b/i, faultCodeBrand: 'Miele', valuationBrandId: 'other' },
  { pattern: /\bdomus\b/i, faultCodeBrand: 'Domus', valuationBrandId: 'other' },
  { pattern: /\bnayax\b|\bvpos\b/i, faultCodeBrand: 'Nayax', valuationBrandId: 'other' },
  { pattern: /\bpayrange\b/i, faultCodeBrand: 'PayRange', valuationBrandId: 'other' },
  { pattern: /\bgreenwald\b/i, faultCodeBrand: 'Greenwald', valuationBrandId: 'other' },
];

export function inferFaultCodeBrandFromLabel(label: string, category?: string): string | null {
  const text = `${label || ''} ${category || ''}`.trim();
  if (!text) return null;
  for (const rule of BRAND_MATCH_RULES) {
    if (rule.pattern.test(text)) {
      return rule.faultCodeBrand;
    }
  }
  if (category === 'Payment Terminal') return 'Nayax';
  return null;
}

export function inferEquipmentBrandIdFromLabel(label: string): EquipmentBrandId {
  const text = (label || '').trim();
  for (const rule of BRAND_MATCH_RULES) {
    if (rule.pattern.test(text)) {
      return rule.valuationBrandId;
    }
  }
  return 'other';
}

export function toMachineQrDescriptor(
  record: EquipmentRecord,
  locationName?: string
): MachineQrDescriptor {
  return {
    id: record.id,
    label: record.label,
    category: record.category,
    capacity: record.capacity,
    locationName,
  };
}

/**
 * Builds the mobile-scannable URL that opens the Fault Codes Hub pre-filtered
 * for this exact tracked machine's OEM brand, machine type, and unit context.
 */
export function buildMachineFaultCodesUrl(
  machine: MachineQrDescriptor,
  origin?: string
): string {
  const resolvedOrigin =
    origin?.trim().replace(/\/+$/, '') ||
    (typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://washbizhub.com');

  const brand =
    machine.brandOverride?.trim() ||
    inferFaultCodeBrandFromLabel(machine.label, machine.category);

  const params = new URLSearchParams();
  if (brand) params.set('brand', brand);
  if (machine.label.trim()) params.set('machine', machine.label.trim().slice(0, 80));
  if (machine.category.trim()) params.set('type', machine.category.trim().slice(0, 32));
  if (machine.capacity.trim()) params.set('cap', machine.capacity.trim().slice(0, 32));
  if (machine.locationName?.trim()) params.set('loc', machine.locationName.trim().slice(0, 60));
  if (machine.serialNumber?.trim()) params.set('sn', machine.serialNumber.trim().slice(0, 40));
  if (machine.id.trim()) params.set('id', machine.id.trim().slice(0, 48));

  const qs = params.toString();
  return `${resolvedOrigin}/error-codes${qs ? `?${qs}` : ''}`;
}

export function parseMachineQrSearchParams(search: string): ParsedMachineQrContext | null {
  if (!search || !search.includes('=')) return null;
  const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
  const brand = params.get('brand')?.trim() || null;
  const machineLabel = params.get('machine')?.trim() || null;
  const machineType = params.get('type')?.trim() || null;
  const capacity = params.get('cap')?.trim() || null;
  const locationName = params.get('loc')?.trim() || null;
  const machineId = params.get('id')?.trim() || null;
  const serialNumber = params.get('sn')?.trim() || null;

  if (!brand && !machineLabel && !machineId) return null;
  return {
    brand,
    machineLabel,
    machineType,
    capacity,
    locationName,
    machineId,
    serialNumber,
  };
}

/**
 * Generates a real ISO/IEC 18004 QR code PNG Data URL (error correction M)
 * suitable for instant mobile camera scanning and printing.
 */
export async function generateMachineQrDataUrl(
  url: string,
  width = 320
): Promise<string> {
  return QRCode.toDataURL(url, {
    errorCorrectionLevel: 'M',
    margin: 2,
    width,
    color: {
      dark: '#0A1628',
      light: '#FFFFFF',
    },
  });
}

/**
 * Generates a print-ready 600x760 PNG cabinet sticker with quiet zone, unit name,
 * store location, OEM fault-code header, and high-contrast scannable QR code.
 */
export async function renderPrintableMachineQrStickerDataUrl(
  machine: MachineQrDescriptor,
  targetUrl: string
): Promise<string> {
  const qrDataUrl = await generateMachineQrDataUrl(targetUrl, 440);
  if (typeof document === 'undefined') return qrDataUrl;

  const canvas = document.createElement('canvas');
  canvas.width = 600;
  canvas.height = 760;
  const ctx = canvas.getContext('2d');
  if (!ctx) return qrDataUrl;

  // Pure white sticker background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Outer industrial border
  ctx.strokeStyle = '#0A1628';
  ctx.lineWidth = 8;
  ctx.strokeRect(12, 12, canvas.width - 24, canvas.height - 24);

  // Top Navy Masthead Band
  ctx.fillStyle = '#0A1628';
  ctx.fillRect(16, 16, canvas.width - 32, 92);

  // Gold accent hairline
  ctx.fillStyle = '#C8A661';
  ctx.fillRect(16, 108, canvas.width - 32, 6);

  ctx.fillStyle = '#C8A661';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('WASHBIZHUB · MACHINE FAULT CODES', canvas.width / 2, 52);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '600 18px sans-serif';
  ctx.fillText('SCAN WITH PHONE FOR INSTANT DIAGNOSTICS', canvas.width / 2, 86);

  // Load and draw crisp QR matrix in center
  await new Promise<void>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      ctx.drawImage(img, 80, 134, 440, 440);
      resolve();
    };
    img.onerror = () => reject(new Error('Failed to render QR matrix onto sticker canvas.'));
    img.src = qrDataUrl;
  });

  // Footer metadata block
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(44, 594);
  ctx.lineTo(canvas.width - 44, 594);
  ctx.stroke();

  const unitLabel = machine.label.trim().slice(0, 34);
  ctx.fillStyle = '#0A1628';
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(unitLabel, canvas.width / 2, 636);

  const brand =
    machine.brandOverride?.trim() ||
    inferFaultCodeBrandFromLabel(machine.label, machine.category) ||
    'Commercial Unit';
  const subLine = [brand, machine.category, machine.capacity].filter(Boolean).join(' · ');
  ctx.fillStyle = '#334155';
  ctx.font = '600 20px sans-serif';
  ctx.fillText(subLine.slice(0, 46), canvas.width / 2, 674);

  const locLine = machine.locationName?.trim()
    ? `Store: ${machine.locationName.trim().slice(0, 38)}`
    : 'WashBizHub Service Guy AI Hub';
  ctx.fillStyle = '#64748B';
  ctx.font = '500 17px monospace';
  ctx.fillText(locLine, canvas.width / 2, 714);

  return canvas.toDataURL('image/png');
}

export interface ScannedQrDecodeResult {
  rawPayload: string;
  sourceKind: 'washbizhub_machine_qr' | 'washbizhub_fault_url' | 'json_tag' | 'oem_text_tag';
  context: ParsedMachineQrContext;
  directCodeSlug: string | null;
  detectedFaultToken: string | null;
}

export interface FaultCodeCatalogLike {
  slug: string;
  manufacturer: string;
  code: string;
  title: string;
  machineType: string;
  severity: string;
  description: string;
  estimatedRepairTime: number;
  modelSeries?: string;
}

/**
 * Parses any QR code scanned from a machine cabinet:
 * - WashBizHub generated machine stickers (`/error-codes?brand=...&machine=...`)
 * - WashBizHub direct fault-code URLs (`/error-codes/speed-queen-er-dl`)
 * - Structured JSON machine tags (`{"brand":"Dexter","machine":"T-600"}`)
 * - Raw OEM cabinet / data-plate QR text (`Speed Queen SC40 S/N 2110003250`)
 */
export function parseScannedQrPayload(rawPayload: string): ScannedQrDecodeResult | null {
  const trimmed = String(rawPayload || '').trim();
  if (!trimmed) return null;

  // 1. Try URL parsing (full http/https URL or relative /error-codes path)
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('/error-codes')) {
    try {
      const parsedUrl = trimmed.startsWith('/')
        ? new URL(trimmed, 'https://washbizhub.com')
        : new URL(trimmed);

      const pathname = parsedUrl.pathname.replace(/\/+$/, '');

      // Direct fault-code detail link: /error-codes/<slug>
      if (pathname.startsWith('/error-codes/') && pathname.length > '/error-codes/'.length) {
        const slug = pathname.slice('/error-codes/'.length).trim().toLowerCase();
        const inferredBrand = inferFaultCodeBrandFromLabel(slug.replace(/-/g, ' '));
        return {
          rawPayload: trimmed,
          sourceKind: 'washbizhub_fault_url',
          directCodeSlug: slug,
          detectedFaultToken: null,
          context: {
            brand: inferredBrand,
            machineLabel: slug.replace(/-/g, ' ').toUpperCase(),
            machineType: null,
            capacity: null,
            locationName: null,
            machineId: null,
            serialNumber: null,
          },
        };
      }

      // Structured WashBizHub machine QR query parameters
      const queryContext = parseMachineQrSearchParams(parsedUrl.search);
      if (queryContext) {
        return {
          rawPayload: trimmed,
          sourceKind: 'washbizhub_machine_qr',
          directCodeSlug: null,
          detectedFaultToken: null,
          context: queryContext,
        };
      }
    } catch {
      // Fall through to JSON / raw text parsing
    }
  }

  // 2. Try JSON tag payload
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const obj = JSON.parse(trimmed) as Record<string, unknown>;
      const machineLabel =
        typeof obj.machine === 'string'
          ? obj.machine.trim()
          : typeof obj.label === 'string'
            ? obj.label.trim()
            : typeof obj.model === 'string'
              ? obj.model.trim()
              : null;
      const rawBrand =
        typeof obj.brand === 'string'
          ? obj.brand.trim()
          : typeof obj.manufacturer === 'string'
            ? obj.manufacturer.trim()
            : inferFaultCodeBrandFromLabel(machineLabel || '');
      const machineType =
        typeof obj.type === 'string'
          ? obj.type.trim()
          : typeof obj.category === 'string'
            ? obj.category.trim()
            : null;
      const capacity = typeof obj.capacity === 'string' ? obj.capacity.trim() : null;
      const locationName =
        typeof obj.location === 'string'
          ? obj.location.trim()
          : typeof obj.store === 'string'
            ? obj.store.trim()
            : null;
      const serialNumber =
        typeof obj.serial === 'string'
          ? obj.serial.trim()
          : typeof obj.sn === 'string'
            ? obj.sn.trim()
            : null;
      const machineId = typeof obj.id === 'string' ? obj.id.trim() : null;

      if (rawBrand || machineLabel || serialNumber) {
        return {
          rawPayload: trimmed,
          sourceKind: 'json_tag',
          directCodeSlug: null,
          detectedFaultToken: null,
          context: {
            brand: rawBrand,
            machineLabel,
            machineType,
            capacity,
            locationName,
            machineId,
            serialNumber,
          },
        };
      }
    } catch {
      // Fall through to raw text parsing
    }
  }

  // 3. Raw OEM text / cabinet tag fallback
  const inferredBrand = inferFaultCodeBrandFromLabel(trimmed);
  const lower = trimmed.toLowerCase();
  const inferredType = lower.includes('dryer') || lower.includes('stack')
    ? 'Dryer'
    : lower.includes('washer') || lower.includes('extractor')
      ? 'Washer'
      : lower.includes('nayax') || lower.includes('payrange') || lower.includes('kiosk')
        ? 'Payment Terminal'
        : null;

  const serialMatch = trimmed.match(/(?:s\/?n|serial(?:\s*no\.?)?)[:#\s-]*([a-z0-9.\-]{6,20})/i);
  const capacityMatch = trimmed.match(/\b(\d{2,3}\s*(?:lb|lbs))\b/i);
  const faultMatch = trimmed.match(/\b(Er_[a-zA-Z0-9]{1,4}|E_[a-zA-Z0-9]{1,4}|E\d{1,3}|F\d{1,3}|dL|dr|FL|oF)\b/);

  return {
    rawPayload: trimmed,
    sourceKind: 'oem_text_tag',
    directCodeSlug: null,
    detectedFaultToken: faultMatch ? faultMatch[1] : null,
    context: {
      brand: inferredBrand,
      machineLabel: trimmed.slice(0, 72),
      machineType: inferredType,
      capacity: capacityMatch ? capacityMatch[1] : null,
      locationName: null,
      machineId: null,
      serialNumber: serialMatch ? serialMatch[1] : null,
    },
  };
}

function severityRank(severity: string): number {
  const s = severity.toLowerCase();
  if (s === 'critical') return 0;
  if (s === 'high') return 1;
  if (s === 'medium') return 2;
  return 3;
}

/**
 * Queries the fault-code catalog for the decoded machine tag, prioritizing exact code matches,
 * OEM manufacturer, and machine category (Washer vs. Dryer).
 */
export function queryFaultCodesForScannedMachine<T extends FaultCodeCatalogLike>(
  decoded: ScannedQrDecodeResult,
  catalog: readonly T[],
  options?: { searchFilter?: string; limit?: number }
): T[] {
  const limit = options?.limit ?? 12;
  const search = (options?.searchFilter || '').trim().toLowerCase();

  // Direct fault-code detail link
  if (decoded.directCodeSlug) {
    const exact = catalog.find((c) => c.slug.toLowerCase() === decoded.directCodeSlug);
    if (exact) {
      const peers = catalog
        .filter((c) => c.slug !== exact.slug && c.manufacturer === exact.manufacturer)
        .slice(0, Math.max(0, limit - 1));
      return [exact, ...peers];
    }
  }

  const brand = decoded.context.brand?.toLowerCase() ?? null;
  const type = decoded.context.machineType?.toLowerCase() ?? null;
  const faultToken = decoded.detectedFaultToken?.toLowerCase() ?? null;

  let pool = catalog.slice();

  if (brand) {
    const brandMatches = pool.filter(
      (c) =>
        c.manufacturer.toLowerCase() === brand ||
        c.manufacturer.toLowerCase().includes(brand) ||
        brand.includes(c.manufacturer.toLowerCase())
    );
    if (brandMatches.length > 0) {
      pool = brandMatches;
    }
  }

  if (type) {
    const isWasher = type.includes('wash');
    const isDryer = type.includes('dry') || type.includes('stack');
    const typeMatches = pool.filter((c) => {
      const mt = c.machineType.toLowerCase();
      if (isWasher) return mt.includes('wash');
      if (isDryer) return mt.includes('dry') || mt.includes('stack');
      return true;
    });
    if (typeMatches.length > 0) {
      pool = typeMatches;
    }
  }

  if (search) {
    pool = pool.filter(
      (c) =>
        c.code.toLowerCase().includes(search) ||
        c.title.toLowerCase().includes(search) ||
        c.description.toLowerCase().includes(search) ||
        c.manufacturer.toLowerCase().includes(search) ||
        (c.modelSeries ?? '').toLowerCase().includes(search)
    );
  }

  pool.sort((a, b) => {
    if (faultToken) {
      const aHit = a.code.toLowerCase() === faultToken ? 0 : 1;
      const bHit = b.code.toLowerCase() === faultToken ? 0 : 1;
      if (aHit !== bHit) return aHit - bHit;
    }
    const sevDiff = severityRank(a.severity) - severityRank(b.severity);
    if (sevDiff !== 0) return sevDiff;
    return a.code.localeCompare(b.code);
  });

  return pool.slice(0, limit);
}

export interface MockQrScanPreset {
  id: string;
  label: string;
  subtitle: string;
  brand: string;
  faultSummary: string;
  payloadFormat: string;
  rawPayload: string;
}

/**
 * Curated mock machine QR payloads covering all 4 decoder formats
 * (WashBizHub machine URL, direct fault-code URL, JSON asset tag, and OEM text tag)
 * so operators and QA can test fault-code scanning without physical camera hardware.
 */
export const MOCK_QR_SCAN_PRESETS: readonly MockQrScanPreset[] = [
  {
    id: 'sq-er-dl-direct',
    label: 'Speed Queen SC40 · Er_dL',
    subtitle: 'Door Lock Failure (Washer)',
    brand: 'Speed Queen',
    faultSummary: 'Er_dL',
    payloadFormat: 'Direct Fault URL',
    rawPayload: 'https://washbizhub.com/error-codes/speed-queen-er-dl',
  },
  {
    id: 'sq-sticker-url',
    label: 'Speed Queen 40lb Sticker #3',
    subtitle: 'Cabinet QR Tag · S/N 2110003250',
    brand: 'Speed Queen',
    faultSummary: 'Washer Catalog',
    payloadFormat: 'WashBizHub Sticker URL',
    rawPayload:
      'https://washbizhub.com/error-codes?brand=Speed+Queen&machine=Speed+Queen+SC40+%233&type=Washer&cap=40+lb&loc=Main+St+Laundry&sn=2110003250&id=eq-sim-sq40',
  },
  {
    id: 'dexter-json-tag',
    label: 'Dexter T-600 Express #7',
    subtitle: '40 lb Washer · S/N W1.19042.088',
    brand: 'Dexter',
    faultSummary: 'D001 & Washer Codes',
    payloadFormat: 'JSON Asset Tag',
    rawPayload: JSON.stringify({
      brand: 'Dexter',
      machine: 'Dexter T-600 Express #7',
      type: 'Washer',
      capacity: '40 lb',
      location: 'Oakridge Flagship',
      serial: 'W1.19042.088',
      id: 'eq-sim-dex600',
    }),
  },
  {
    id: 'huebsch-oem-drain',
    label: 'Huebsch 60lb · E_DR Drain',
    subtitle: 'OEM Plate String · S/N 2005018421',
    brand: 'Huebsch',
    faultSummary: 'E_DR',
    payloadFormat: 'OEM Text Tag',
    rawPayload: 'Huebsch Galaxy 600 Washer 60 lb S/N: 2005018421 E_DR',
  },
] as const;


