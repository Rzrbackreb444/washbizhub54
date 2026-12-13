import type { LocationRecord } from '../types/washbiz';

/**
 * Maximum tags per location — synchronized verbatim with firebase-blueprint.json & firestore.rules.
 */
export const MAX_LOCATION_TAGS = 10;
export const MAX_LOCATION_TAG_LENGTH = 40;

export type LocationTagCategory = 'region' | 'franchise' | 'tier' | 'custom';
export type LocationTagGroupMode = 'none' | 'region' | 'franchise' | 'tier' | 'all_tags';

export interface ParsedLocationTag {
  full: string;
  category: LocationTagCategory;
  categoryLabel: string;
  value: string;
}

export interface TagPresetGroup {
  category: Exclude<LocationTagCategory, 'custom'>;
  label: string;
  prefix: string;
  presets: readonly string[];
}

export const LOCATION_TAG_PRESET_GROUPS: readonly TagPresetGroup[] = [
  {
    category: 'region',
    label: 'Region',
    prefix: 'Region:',
    presets: [
      'Region: Northeast',
      'Region: Southeast',
      'Region: Midwest',
      'Region: Southwest',
      'Region: West Coast',
    ],
  },
  {
    category: 'franchise',
    label: 'Franchise Group',
    prefix: 'Franchise:',
    presets: [
      'Franchise: Flagship',
      'Franchise: Express Wash',
      'Franchise: Co-Op',
      'Franchise: Independent',
    ],
  },
  {
    category: 'tier',
    label: 'Management Tier',
    prefix: 'Tier:',
    presets: [
      'Tier: Flagship (A)',
      'Tier: Core (B)',
      'Tier: Turnaround (C)',
      'Tier: Attended',
      'Tier: Unattended',
    ],
  },
] as const;

export const LOCATION_TAG_GROUP_OPTIONS: readonly {
  id: LocationTagGroupMode;
  label: string;
}[] = [
  { id: 'none', label: 'Flat List' },
  { id: 'region', label: 'By Region' },
  { id: 'franchise', label: 'By Franchise' },
  { id: 'tier', label: 'By Mgmt Tier' },
  { id: 'all_tags', label: 'By Primary Tag' },
] as const;

export const UNTAGGED_GROUP_KEY = '__untagged__';

/**
 * Cleans a single location tag to adhere strictly to Firestore length & charset boundaries.
 */
export function normalizeLocationTag(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';

  // Normalize known structured prefixes cleanly ("region: texas" -> "Region: texas")
  const colonIdx = cleaned.indexOf(':');
  if (colonIdx > 0) {
    const rawPrefix = cleaned.slice(0, colonIdx).trim().toLowerCase();
    const rawValue = cleaned.slice(colonIdx + 1).trim();
    if (!rawValue) return '';
    if (rawPrefix === 'region') {
      return `Region: ${rawValue}`.slice(0, MAX_LOCATION_TAG_LENGTH).trim();
    }
    if (rawPrefix === 'franchise' || rawPrefix === 'group' || rawPrefix === 'brand') {
      return `Franchise: ${rawValue}`.slice(0, MAX_LOCATION_TAG_LENGTH).trim();
    }
    if (rawPrefix === 'tier' || rawPrefix === 'management' || rawPrefix === 'mgmt') {
      return `Tier: ${rawValue}`.slice(0, MAX_LOCATION_TAG_LENGTH).trim();
    }
  }

  return cleaned.slice(0, MAX_LOCATION_TAG_LENGTH).trim();
}

/**
 * Normalizes and deduplicates an array of location tags (case-insensitive) capped at MAX_LOCATION_TAGS.
 */
export function normalizeLocationTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];

  for (const item of raw) {
    const normalized = normalizeLocationTag(item);
    if (!normalized) continue;
    const key = normalized.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(normalized);
    if (out.length >= MAX_LOCATION_TAGS) break;
  }

  return out;
}

/**
 * Parses a location tag into its semantic category (Region, Franchise Group, Management Tier, or Custom).
 */
export function parseLocationTag(tag: string): ParsedLocationTag {
  const normalized = normalizeLocationTag(tag);
  const lower = normalized.toLowerCase();

  if (lower.startsWith('region:')) {
    return {
      full: normalized,
      category: 'region',
      categoryLabel: 'Region',
      value: normalized.slice(7).trim() || normalized,
    };
  }
  if (lower.startsWith('franchise:')) {
    return {
      full: normalized,
      category: 'franchise',
      categoryLabel: 'Franchise Group',
      value: normalized.slice(10).trim() || normalized,
    };
  }
  if (lower.startsWith('tier:')) {
    return {
      full: normalized,
      category: 'tier',
      categoryLabel: 'Management Tier',
      value: normalized.slice(5).trim() || normalized,
    };
  }
  return {
    full: normalized,
    category: 'custom',
    categoryLabel: 'Custom',
    value: normalized,
  };
}

export function locationHasTag(
  location: Pick<LocationRecord, 'tags'>,
  tagFilter: string
): boolean {
  if (!tagFilter || tagFilter === 'all') return true;
  const tags = normalizeLocationTags(location.tags);
  if (tagFilter === UNTAGGED_GROUP_KEY) {
    return tags.length === 0;
  }
  const target = tagFilter.trim().toLowerCase();
  return tags.some((t) => t.toLowerCase() === target);
}

export interface PortfolioTagFacet {
  tag: string;
  category: LocationTagCategory;
  categoryLabel: string;
  value: string;
  count: number;
}

/**
 * Extracts all unique tags across portfolio locations with counts, ordered by category then frequency.
 */
export function collectPortfolioTagFacets(
  locations: readonly Pick<LocationRecord, 'tags'>[]
): PortfolioTagFacet[] {
  const counts = new Map<string, { display: string; count: number }>();

  for (const loc of locations) {
    const tags = normalizeLocationTags(loc.tags);
    for (const tag of tags) {
      const key = tag.toLowerCase();
      const existing = counts.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(key, { display: tag, count: 1 });
      }
    }
  }

  const categoryRank: Record<LocationTagCategory, number> = {
    region: 0,
    franchise: 1,
    tier: 2,
    custom: 3,
  };

  return Array.from(counts.values())
    .map(({ display, count }) => {
      const parsed = parseLocationTag(display);
      return {
        tag: parsed.full,
        category: parsed.category,
        categoryLabel: parsed.categoryLabel,
        value: parsed.value,
        count,
      };
    })
    .sort((a, b) => {
      const rankDiff = categoryRank[a.category] - categoryRank[b.category];
      if (rankDiff !== 0) return rankDiff;
      if (b.count !== a.count) return b.count - a.count;
      return a.tag.localeCompare(b.tag, undefined, { sensitivity: 'base' });
    });
}

export interface LocationTagGroup {
  groupKey: string;
  groupLabel: string;
  categoryLabel: string;
  isUntagged: boolean;
  locations: LocationRecord[];
  totalMonthlyRent: number;
  activeCount: number;
}

/**
 * Groups portfolio locations cleanly by Region, Franchise Group, Management Tier, or Primary Tag.
 * Stores missing a tag in the chosen dimension are placed in a clean trailing "Uncategorized" group.
 */
export function groupLocationsByTag(
  locations: readonly LocationRecord[],
  mode: LocationTagGroupMode
): LocationTagGroup[] {
  if (mode === 'none') {
    const totalMonthlyRent = locations.reduce(
      (sum, loc) => sum + (Number.isFinite(loc.monthlyRent) ? loc.monthlyRent : 0),
      0
    );
    const activeCount = locations.filter((loc) => loc.status === 'active').length;
    return [
      {
        groupKey: 'all',
        groupLabel: 'All Locations',
        categoryLabel: 'Portfolio',
        isUntagged: false,
        locations: [...locations],
        totalMonthlyRent,
        activeCount,
      },
    ];
  }

  const categoryHeading: Record<Exclude<LocationTagGroupMode, 'none'>, string> = {
    region: 'Region',
    franchise: 'Franchise Group',
    tier: 'Management Tier',
    all_tags: 'Primary Tag',
  };

  const buckets = new Map<
    string,
    {
      groupKey: string;
      groupLabel: string;
      categoryLabel: string;
      isUntagged: boolean;
      locations: LocationRecord[];
    }
  >();

  for (const loc of locations) {
    const normalizedTags = normalizeLocationTags(loc.tags);
    const parsedTags = normalizedTags.map(parseLocationTag);

    let matched: ParsedLocationTag | undefined;
    if (mode === 'all_tags') {
      matched = parsedTags[0];
    } else {
      matched = parsedTags.find((t) => t.category === mode);
    }

    const groupKey = matched ? matched.full.toLowerCase() : UNTAGGED_GROUP_KEY;
    const groupLabel = matched
      ? mode === 'all_tags'
        ? matched.full
        : matched.value
      : `Uncategorized (${categoryHeading[mode]})`;

    const existing = buckets.get(groupKey);
    if (existing) {
      existing.locations.push(loc);
    } else {
      buckets.set(groupKey, {
        groupKey,
        groupLabel,
        categoryLabel: matched ? matched.categoryLabel : categoryHeading[mode],
        isUntagged: !matched,
        locations: [loc],
      });
    }
  }

  return Array.from(buckets.values())
    .map((bucket) => ({
      ...bucket,
      totalMonthlyRent: bucket.locations.reduce(
        (sum, loc) => sum + (Number.isFinite(loc.monthlyRent) ? loc.monthlyRent : 0),
        0
      ),
      activeCount: bucket.locations.filter((loc) => loc.status === 'active').length,
    }))
    .sort((a, b) => {
      if (a.isUntagged !== b.isUntagged) return a.isUntagged ? 1 : -1;
      if (b.locations.length !== a.locations.length) {
        return b.locations.length - a.locations.length;
      }
      return a.groupLabel.localeCompare(b.groupLabel, undefined, { sensitivity: 'base' });
    });
}

export interface BatchTagUpdateEntry {
  locationId: string;
  nextTags: string[];
}

export interface BatchTagUpdatePlan {
  tag: string;
  updates: BatchTagUpdateEntry[];
  unchangedCount: number;
  skippedAtLimitCount: number;
}

/**
 * Plans a Firestore batch tag addition or removal across selected locations while respecting MAX_LOCATION_TAGS.
 */
export function planBatchTagUpdate(
  locations: readonly Pick<LocationRecord, 'id' | 'tags'>[],
  selectedIds: readonly string[],
  rawTag: string,
  mode: 'add' | 'remove' = 'add'
): BatchTagUpdatePlan {
  const tag = normalizeLocationTag(rawTag);
  const selectedSet = new Set(selectedIds);
  const updates: BatchTagUpdateEntry[] = [];
  let unchangedCount = 0;
  let skippedAtLimitCount = 0;

  if (!tag) {
    return { tag: '', updates, unchangedCount: selectedSet.size, skippedAtLimitCount: 0 };
  }

  const targetLower = tag.toLowerCase();

  for (const loc of locations) {
    if (!selectedSet.has(loc.id)) continue;
    const current = normalizeLocationTags(loc.tags);
    const hasTag = current.some((t) => t.toLowerCase() === targetLower);

    if (mode === 'add') {
      if (hasTag) {
        unchangedCount += 1;
      } else if (current.length >= MAX_LOCATION_TAGS) {
        skippedAtLimitCount += 1;
      } else {
        updates.push({
          locationId: loc.id,
          nextTags: [...current, tag],
        });
      }
    } else {
      if (!hasTag) {
        unchangedCount += 1;
      } else {
        updates.push({
          locationId: loc.id,
          nextTags: current.filter((t) => t.toLowerCase() !== targetLower),
        });
      }
    }
  }

  return { tag, updates, unchangedCount, skippedAtLimitCount };
}
