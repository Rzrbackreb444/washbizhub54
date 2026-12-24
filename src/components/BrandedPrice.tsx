import React from 'react';

/**
 * WashBizHub brand mark next to product prices.
 *
 * Nick directed Dec 23, 2026 that the WashBizHub logo sit next to EVERY
 * product price on washbizhub.com, and delegated the variant choice: the
 * ICON-ONLY mark (navy line-art washer, teal location pin, no wordmark) —
 * the full lockup is too cluttered at price size.
 *
 * The source artwork is a white-background JPG, so the mark renders inside
 * a small rounded white badge with a hairline ring: the tile reads as a
 * deliberate brand chip on navy/dark surfaces and blends cleanly on light
 * ones — never a raw white square pasted onto a dark card.
 *
 * Scope: prices of things WashBizHub sells (template products, credit
 * packs, Excel workbooks, subscription plans, checkout/order-summary lines
 * for those products). Deal/user numbers — valuation outputs, SBA figures,
 * funding amounts, calculator results — are NOT product prices and must
 * never use this component.
 */
export const WBH_MARK_SRC = '/assets/wbh-mark.jpg';

export function BrandMark({ className = '' }: { className?: string }) {
  return (
    <span
      className={`inline-flex h-[1.15em] w-[1.15em] shrink-0 select-none items-center justify-center overflow-hidden rounded-[0.3em] bg-white align-middle ring-1 ring-inset ring-slate-900/20 ${className}`}
    >
      <img
        src={WBH_MARK_SRC}
        alt="WashBizHub"
        className="h-full w-full object-contain"
        draggable={false}
        loading="lazy"
      />
    </span>
  );
}

interface BrandedPriceProps {
  children: React.ReactNode;
  className?: string;
  markClassName?: string;
}

/**
 * A product price with the WashBizHub icon mark immediately to its left,
 * vertically centered. The mark scales with the surrounding font size
 * (em-based), so a text-3xl card price gets a proportionally larger mark
 * than an 11px table-header price. Wrap the price value only — keep the
 * call site's own typography classes on the outer element or pass them
 * via className.
 */
export function BrandedPrice({ children, className = '', markClassName = '' }: BrandedPriceProps) {
  return (
    <span className={`inline-flex items-center gap-[0.4em] ${className}`}>
      <BrandMark className={markClassName} />
      <span className="inline-flex items-baseline">{children}</span>
    </span>
  );
}
