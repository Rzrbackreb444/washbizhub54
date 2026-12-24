import { useState, type InputHTMLAttributes } from 'react';

export interface EditableNumericInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  value: number | null | undefined;
  onValueChange: (next: number | null) => void;
  /** When true, displays whole-dollar comma formatting on blur and parses currency strings cleanly. */
  formatCommas?: boolean;
  /** Allow decimals (e.g., cap rate 7.5, vend price 4.25). Default false (integers). */
  allowDecimal?: boolean;
  /** Allow negative numbers (e.g., negative SDE / cash flow). Default false. */
  allowNegative?: boolean;
  /** When true, preserves typed '-' so negative numbers flow to validation & inline red errors instead of being stripped positive. */
  rejectNegativeInline?: boolean;
  /** When true, focuses select all existing text so typing immediately replaces example values. */
  selectAllOnFocus?: boolean;
  /** Minimum / maximum clamping applied on value change (only when non-null). */
  minVal?: number;
  maxVal?: number;
  /** When true, value === 0 renders as empty string when unfocused so placeholder shows instead of sticky "0". */
  emptyWhenZero?: boolean;
}

function formatNumberForDisplay(
  value: number | null | undefined,
  formatCommas: boolean,
  emptyWhenZero: boolean
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '';
  if (emptyWhenZero && value === 0) return '';
  return formatCommas ? Math.round(value).toLocaleString('en-US') : String(value);
}

/**
 * Frictionless numeric/currency input that never fights backspace, clearing, or cursor position:
 * - Maintains a raw local string draft while focused (no mid-keystroke comma reformatting or default snap-back).
 * - Selects all text on focus when `selectAllOnFocus` is set (so example numbers overwrite on the first keystroke).
 * - Cleans and formats cleanly on blur.
 */
export function EditableNumericInput({
  value,
  onValueChange,
  formatCommas = false,
  allowDecimal = false,
  allowNegative = false,
  rejectNegativeInline = false,
  selectAllOnFocus = false,
  minVal,
  maxVal,
  emptyWhenZero = true,
  onFocus,
  onBlur,
  ...rest
}: EditableNumericInputProps) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState<string>('');
  const permitMinusSign = allowNegative || rejectNegativeInline;

  const displayValue = focused
    ? draft
    : formatNumberForDisplay(value, formatCommas, emptyWhenZero);

  return (
    <input
      {...rest}
      type="text"
      inputMode={allowDecimal ? 'decimal' : 'numeric'}
      value={displayValue}
      onFocus={(e) => {
        const raw =
          value === null || value === undefined || !Number.isFinite(value) || (emptyWhenZero && value === 0)
            ? ''
            : String(value);
        setDraft(raw);
        setFocused(true);
        if (selectAllOnFocus || raw.length > 0) {
          const target = e.currentTarget;
          // Select on next frame after draft populates so typing replaces cleanly when desired
          if (selectAllOnFocus) {
            requestAnimationFrame(() => {
              target.select();
            });
          }
        }
        onFocus?.(e);
      }}
      onChange={(e) => {
        const rawText = e.target.value;
        // Strip disallowed characters while keeping typing natural
        const pattern = allowDecimal
          ? permitMinusSign
            ? /[^0-9.,-]/g
            : /[^0-9.,]/g
          : permitMinusSign
            ? /[^0-9,-]/g
            : /[^0-9,]/g;
        const cleaned = rawText.replace(pattern, '');
        setDraft(cleaned);

        const stripped = cleaned.replace(/,/g, '').trim();
        if (stripped === '' || stripped === '-' || stripped === '.' || stripped === '-.') {
          onValueChange(null);
          return;
        }
        const parsed = allowDecimal ? Number.parseFloat(stripped) : Number.parseInt(stripped, 10);
        if (!Number.isFinite(parsed)) {
          onValueChange(null);
          return;
        }
        let clamped = parsed;
        if (typeof minVal === 'number') clamped = Math.max(minVal, clamped);
        if (typeof maxVal === 'number') clamped = Math.min(maxVal, clamped);
        onValueChange(clamped);
      }}
      onBlur={(e) => {
        setFocused(false);
        onBlur?.(e);
      }}
    />
  );
}
