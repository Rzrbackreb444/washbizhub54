import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getFocusableElements,
  handleFocusTrapKeyDown,
  type TrapFocusableElement,
} from './useFocusTrap.ts';

function fakeEl(overrides: Partial<TrapFocusableElement> = {}): TrapFocusableElement & {
  focused: boolean;
} {
  const el = {
    focused: false,
    focus() {
      el.focused = true;
    },
    ...overrides,
  };
  return el;
}

function fakeEvent(key: string, shiftKey = false) {
  const ev = {
    key,
    shiftKey,
    prevented: false,
    preventDefault() {
      ev.prevented = true;
    },
  };
  return ev;
}

test('Escape calls onClose and is handled', () => {
  let closed = 0;
  const ev = fakeEvent('Escape');
  const handled = handleFocusTrapKeyDown(ev, [fakeEl()], null, () => {
    closed += 1;
  });
  assert.equal(handled, true);
  assert.equal(closed, 1);
  assert.equal(ev.prevented, true);
});

test('Escape without an onClose handler is not swallowed', () => {
  const ev = fakeEvent('Escape');
  assert.equal(handleFocusTrapKeyDown(ev, [fakeEl()], null), false);
  assert.equal(ev.prevented, false);
});

test('Tab on the last element wraps focus to the first', () => {
  const first = fakeEl();
  const middle = fakeEl();
  const last = fakeEl();
  const ev = fakeEvent('Tab');
  const handled = handleFocusTrapKeyDown(ev, [first, middle, last], last, () => {});
  assert.equal(handled, true);
  assert.equal(ev.prevented, true);
  assert.equal(first.focused, true);
  assert.equal(last.focused, false);
});

test('Shift+Tab on the first element wraps focus to the last', () => {
  const first = fakeEl();
  const last = fakeEl();
  const ev = fakeEvent('Tab', true);
  const handled = handleFocusTrapKeyDown(ev, [first, last], first, () => {});
  assert.equal(handled, true);
  assert.equal(last.focused, true);
});

test('mid-list Tab is left to the browser (not handled, not prevented)', () => {
  const first = fakeEl();
  const middle = fakeEl();
  const last = fakeEl();
  const ev = fakeEvent('Tab');
  const handled = handleFocusTrapKeyDown(ev, [first, middle, last], middle, () => {});
  assert.equal(handled, false);
  assert.equal(ev.prevented, false);
  assert.equal(first.focused, false);
  assert.equal(last.focused, false);
});

test('Tab with focus outside the dialog pulls focus to the first element', () => {
  const first = fakeEl();
  const last = fakeEl();
  const outside = fakeEl();
  const ev = fakeEvent('Tab');
  const handled = handleFocusTrapKeyDown(ev, [first, last], outside, () => {});
  assert.equal(handled, true);
  assert.equal(first.focused, true);
});

test('Shift+Tab with focus outside the dialog pulls focus to the last element', () => {
  const first = fakeEl();
  const last = fakeEl();
  const ev = fakeEvent('Tab', true);
  const handled = handleFocusTrapKeyDown(ev, [first, last], null, () => {});
  assert.equal(handled, true);
  assert.equal(last.focused, true);
});

test('Tab with no focusable elements is trapped (prevented, nothing focused)', () => {
  const ev = fakeEvent('Tab');
  const handled = handleFocusTrapKeyDown(ev, [], null, () => {});
  assert.equal(handled, true);
  assert.equal(ev.prevented, true);
});

test('non-Tab/non-Escape keys are ignored', () => {
  const ev = fakeEvent('Enter');
  assert.equal(handleFocusTrapKeyDown(ev, [fakeEl()], null, () => {}), false);
  assert.equal(ev.prevented, false);
});

test('getFocusableElements filters disabled, hidden, and hidden-input elements', () => {
  const keepA = fakeEl();
  const keepB = fakeEl();
  const container = {
    querySelectorAll: () => [
      keepA,
      fakeEl({ disabled: true }),
      fakeEl({ hidden: true }),
      fakeEl({ type: 'hidden' }),
      keepB,
    ],
  };
  const result = getFocusableElements(container as never);
  assert.deepEqual(result, [keepA, keepB]);
});
