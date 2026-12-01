import { DETAILED_ERROR_CODES, type DetailedErrorCode } from '../data/error-codes.ts';

export interface PublicErrorCodeRecord extends DetailedErrorCode {
  slug: string;
  brandSlug: string;
}

export function slugifyErrorToken(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function buildErrorCodeSlug(item: Pick<DetailedErrorCode, 'manufacturer' | 'code' | 'machineType'>): string {
  const brand = slugifyErrorToken(item.manufacturer);
  const code = slugifyErrorToken(item.code);
  return `${brand}-${code}`;
}

function buildPublicErrorCodeCatalog(): readonly PublicErrorCodeRecord[] {
  const seen = new Map<string, number>();
  return DETAILED_ERROR_CODES.map((item) => {
    const baseSlug = buildErrorCodeSlug(item);
    const count = seen.get(baseSlug) ?? 0;
    seen.set(baseSlug, count + 1);
    const slug = count === 0 ? baseSlug : `${baseSlug}-${slugifyErrorToken(item.machineType)}-${count + 1}`;
    return {
      ...item,
      slug,
      brandSlug: slugifyErrorToken(item.manufacturer),
    };
  });
}

export const PUBLIC_ERROR_CODES: readonly PublicErrorCodeRecord[] = buildPublicErrorCodeCatalog();

const ERROR_CODE_BY_SLUG = new Map<string, PublicErrorCodeRecord>(
  PUBLIC_ERROR_CODES.map((item) => [item.slug, item])
);

export function getErrorCodeBySlug(slug: string): PublicErrorCodeRecord | undefined {
  return ERROR_CODE_BY_SLUG.get(slug.trim().toLowerCase());
}

export function getErrorCodeBrands(): readonly string[] {
  return Array.from(new Set(PUBLIC_ERROR_CODES.map((c) => c.manufacturer))).sort((a, b) =>
    a.localeCompare(b)
  );
}

export function getRelatedErrorCodes(
  item: PublicErrorCodeRecord,
  limit: number = 6
): readonly PublicErrorCodeRecord[] {
  const sameBrand = PUBLIC_ERROR_CODES.filter(
    (c) => c.slug !== item.slug && c.manufacturer === item.manufacturer
  );
  if (sameBrand.length >= limit) {
    return sameBrand.slice(0, limit);
  }
  const sameMachine = PUBLIC_ERROR_CODES.filter(
    (c) =>
      c.slug !== item.slug &&
      c.manufacturer !== item.manufacturer &&
      c.machineType === item.machineType
  );
  return [...sameBrand, ...sameMachine].slice(0, limit);
}
