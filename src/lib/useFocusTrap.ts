import { useEffect, useRef, type RefObject } from 'react';

/**
 * Shared modal focus management.
 *
 * Before this hook, no modal in the app trapped focus (keyboard users could
 * Tab straight through a dialog into the page behind it) and some — notably
 * ProPaywallModal — did not even close on Escape. `useFocusTrap` gives a
 * dialog the standard behaviour:
 *
 * - on open, focus moves into the dialog (first focusable element, or the
 *   container itself);
 * - Tab / Shift+Tab cycle within the dialog;
 * - Escape calls `onClose`;
 * - on close/unmount, focus is restored to the element that had it before
 *   the dialog opened.
 *
 * The keyboard decision logic lives in the pure `handleFocusTrapKeyDown`
 * helper so it can be unit-tested without a DOM.
 */

export const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

export interface TrapFocusableElement {
  focus: () => void;
  disabled?: boolean;
  tabIndex?: number;
  hidden?: boolean;
  type?: string;
}

/** Focusable descendants of `container`, in DOM (tab) order. */
export function getFocusableElements(
  container: Pick<HTMLElement, 'querySelectorAll'>
): HTMLElement[] {
  const nodes = container.querySelectorAll(FOCUSABLE_SELECTOR);
  return Array.from(nodes).filter((node) => {
    const el = node as HTMLElement & TrapFocusableElement;
    if (el.disabled) return false;
    if (el.hidden) return false;
    if (el.type === 'hidden') return false;
    return true;
  }) as HTMLElement[];
}

export interface FocusTrapKeyEvent {
  key: string;
  shiftKey?: boolean;
  preventDefault: () => void;
}

/**
 * Pure Tab/Escape decision logic for a focus trap.
 *
 * Returns true when the event was handled (and default behaviour
 * prevented). Mid-list Tab presses are left to the browser; only the
 * wrap-around edges, focus that has escaped the dialog, and Escape are
 * intercepted.
 */
export function handleFocusTrapKeyDown(
  event: FocusTrapKeyEvent,
  focusables: Array<TrapFocusableElement>,
  activeElement: TrapFocusableElement | null,
  onClose?: () => void
): boolean {
  if (event.key === 'Escape') {
    if (!onClose) return false;
    event.preventDefault();
    onClose();
    return true;
  }
  if (event.key !== 'Tab') return false;

  if (focusables.length === 0) {
    // Nothing tabbable inside: keep focus from escaping into the page.
    event.preventDefault();
    return true;
  }

  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const activeIndex = activeElement ? focusables.indexOf(activeElement) : -1;

  if (activeIndex === -1) {
    // Focus is outside the dialog (or on the container itself): pull it in.
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
    return true;
  }
  if (!event.shiftKey && activeElement === last) {
    event.preventDefault();
    first.focus();
    return true;
  }
  if (event.shiftKey && activeElement === first) {
    event.preventDefault();
    last.focus();
    return true;
  }
  return false;
}

export function useFocusTrap<T extends HTMLElement = HTMLDivElement>(
  active: boolean,
  onClose?: () => void
): RefObject<T> {
  const containerRef = useRef<T>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!active) return;
    const container = containerRef.current;
    if (!container) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;

    if (!container.hasAttribute('tabindex')) {
      container.setAttribute('tabindex', '-1');
    }
    const focusables = getFocusableElements(container);
    (focusables[0] ?? container).focus();

    function onKeyDown(event: KeyboardEvent) {
      if (!container) return;
      handleFocusTrapKeyDown(
        event,
        getFocusableElements(container),
        document.activeElement as HTMLElement | null,
        onCloseRef.current
      );
    }
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
        previouslyFocused.focus();
      }
    };
  }, [active]);

  return containerRef;
}
