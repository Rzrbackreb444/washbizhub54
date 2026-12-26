import { useEffect, useState } from 'react';
import SeoHead, { type SeoHeadProps } from './SeoHead';

/**
 * Route-level JSON-LD requests for the app shell.
 *
 * The builders live in src/lib/seo-schemas.ts, which pulls the full SEO
 * data catalogs (blog seed, metro/state/error-code data, pricing, excel
 * vault, …) into whatever chunk imports it. App.tsx used to import those
 * builders statically, so every visitor paid that weight in the entry
 * chunk before first paint of ANY route. This component keeps the
 * title/description/canonical sync immediate (plain SeoHead) and loads
 * the builders behind a dynamic import, attaching the JSON-LD once the
 * lazy seo-schemas chunk arrives. Server-rendered snapshots already
 * carry the same JSON-LD for crawlers, so nothing is lost for SEO.
 */
export type RouteJsonLdRequest =
  | { kind: 'home' }
  | { kind: 'pricing' }
  | { kind: 'funding' }
  | { kind: 'advertise' }
  | { kind: 'buildout' }
  | { kind: 'templates' }
  | { kind: 'due-diligence' }
  | { kind: 'buyer-intake'; description: string }
  | { kind: 'superstore'; description: string }
  | { kind: 'doctrine'; description: string }
  | { kind: 'equipment'; description: string }
  | { kind: 'about'; description: string }
  | { kind: 'brokerage'; page: 'buyers' | 'sellers' }
  | { kind: 'calculator'; canonicalPath: '/deal-analyzer' | '/laundromat-valuation-calculator' }
  | { kind: 'business-valuation' }
  | { kind: 'trust'; page: 'privacy' | 'tos' | 'refundPolicy' | 'contact' };

type JsonLdPayload = Record<string, unknown> | Array<Record<string, unknown>>;

async function loadRouteJsonLd(request: RouteJsonLdRequest): Promise<JsonLdPayload> {
  const builders = await import('../lib/seo-schemas');
  switch (request.kind) {
    case 'home':
      return builders.buildHomepageJsonLd();
    case 'pricing':
      return builders.buildPricingJsonLd();
    case 'funding':
      return builders.buildFundingJsonLd();
    case 'advertise':
      return builders.buildAdvertiseJsonLd();
    case 'buildout':
      return builders.buildBuildoutCalculatorJsonLd();
    case 'templates':
      return builders.buildTemplatesJsonLd();
    case 'due-diligence':
      return builders.buildDueDiligenceJsonLd();
    case 'buyer-intake':
      return builders.buildBuyerIntakeJsonLd(request.description);
    case 'superstore':
      return builders.buildSuperstoreJsonLd(request.description);
    case 'doctrine':
      return builders.buildDoctrineJsonLd(request.description);
    case 'equipment':
      return builders.buildEquipmentRetoolJsonLd(request.description);
    case 'about':
      return builders.buildAboutJsonLd(request.description);
    case 'brokerage':
      return builders.buildBrokeragePageJsonLd(request.page);
    case 'calculator':
      return builders.buildCalculatorJsonLd(request.canonicalPath);
    case 'business-valuation':
      return builders.buildBusinessValuationJsonLd();
    case 'trust':
      return builders.buildTrustPageJsonLd(request.page);
  }
}

export interface RouteSeoHeadProps extends Omit<SeoHeadProps, 'jsonLd'> {
  jsonLdRequest: RouteJsonLdRequest;
}

export default function RouteSeoHead({ jsonLdRequest, ...seoProps }: RouteSeoHeadProps) {
  const [jsonLd, setJsonLd] = useState<JsonLdPayload | null>(null);
  const requestKey = JSON.stringify(jsonLdRequest);

  useEffect(() => {
    let cancelled = false;
    setJsonLd(null);
    loadRouteJsonLd(JSON.parse(requestKey) as RouteJsonLdRequest)
      .then((payload) => {
        if (!cancelled) setJsonLd(payload);
      })
      .catch(() => {
        // JSON-LD is an enhancement; title/canonical/meta already synced.
      });
    return () => {
      cancelled = true;
    };
  }, [requestKey]);

  return <SeoHead {...seoProps} jsonLd={jsonLd} />;
}
