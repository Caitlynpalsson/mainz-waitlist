import { Platform } from 'react-native';

export type FieldFocus = { focus: (opts?: { preventScroll?: boolean }) => void };

let scrollFrame = 0;
let viewportWatch: (() => void) | null = null;

export function revealField(fieldId: string, input: FieldFocus | null, phoneDock: boolean) {
  focusField(input);
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  const go = () => {
    const el = document.getElementById(fieldId);
    if (el) scrollFieldIntoView(el, phoneDock);
  };
  requestAnimationFrame(() => requestAnimationFrame(go));
  const vv = window.visualViewport;
  if (!vv) return;
  if (viewportWatch) vv.removeEventListener('resize', viewportWatch);
  viewportWatch = () => go();
  vv.addEventListener('resize', viewportWatch);
  window.setTimeout(() => {
    if (!viewportWatch) return;
    vv.removeEventListener('resize', viewportWatch);
    viewportWatch = null;
  }, 1000);
}

function focusField(input: FieldFocus | null) {
  if (!input?.focus) return;
  try {
    input.focus({ preventScroll: true });
  } catch {
    input.focus();
  }
}

function scrollFieldIntoView(el: HTMLElement, phoneDock: boolean) {
  const marginBottom = coveredBottom(phoneDock);
  el.style.scrollMarginTop = '16px';
  el.style.scrollMarginBottom = `${marginBottom}px`;
  const before = el.getBoundingClientRect().top;
  try {
    el.scrollIntoView({ behavior: prefersReduced() ? 'auto' : 'smooth', block: 'nearest', inline: 'nearest' });
  } catch { /* older browsers fall through to the manual scroll */ }
  window.setTimeout(() => {
    const moved = Math.abs(el.getBoundingClientRect().top - before) > 2;
    if (!moved && fieldHidden(el, phoneDock)) scrollFieldManually(el, phoneDock);
  }, 80);
}

function scrollFieldManually(el: HTMLElement, phoneDock: boolean) {
  const scroller = scrollableAncestor(el);
  const marginTop = 16;
  const marginBottom = coveredBottom(phoneDock);
  if (!scroller) {
    const top = window.scrollY + el.getBoundingClientRect().top - (phoneDock ? 120 : 80);
    smoothScroll(document.scrollingElement instanceof HTMLElement ? document.scrollingElement : null, Math.max(0, top));
    return;
  }
  const box = scroller.getBoundingClientRect();
  const rect = el.getBoundingClientRect();
  const limitTop = box.top + marginTop;
  const limitBottom = Math.min(box.bottom, visibleBottom()) - marginBottom;
  let delta = 0;
  if (rect.bottom > limitBottom) delta = rect.bottom - limitBottom;
  if (rect.top - delta < limitTop) delta = rect.top - limitTop;
  if (Math.abs(delta) < 2) return;
  smoothScroll(scroller, scroller.scrollTop + delta);
}

function fieldHidden(el: HTMLElement, phoneDock: boolean): boolean {
  const rect = el.getBoundingClientRect();
  return rect.top < 16 || rect.bottom > visibleBottom() - coveredBottom(phoneDock);
}

function coveredBottom(phoneDock: boolean): number {
  if (Math.max(0, window.innerHeight - visibleBottom()) > 80) return 16;
  return phoneDock ? 220 : 32;
}

function visibleBottom(): number {
  const vv = window.visualViewport;
  return vv ? vv.offsetTop + vv.height : window.innerHeight;
}

function scrollableAncestor(el: HTMLElement): HTMLElement | null {
  let node = el.parentElement;
  while (node) {
    const style = window.getComputedStyle(node);
    if (/(auto|scroll)/.test(`${style.overflowY} ${style.overflow}`) && node.scrollHeight > node.clientHeight + 1) return node;
    node = node.parentElement;
  }
  return null;
}

function prefersReduced(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function smoothScroll(scroller: HTMLElement | null, top: number) {
  if (!scroller) return;
  if (scrollFrame) cancelAnimationFrame(scrollFrame);
  const max = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
  const target = Math.max(0, Math.min(top, max));
  if (prefersReduced()) {
    scroller.scrollTop = target;
    return;
  }
  const start = scroller.scrollTop;
  const change = target - start;
  if (Math.abs(change) < 2) return;
  const duration = 320;
  const t0 = performance.now();
  const step = (now: number) => {
    const t = Math.min(1, (now - t0) / duration);
    const eased = t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
    scroller.scrollTop = start + change * eased;
    if (t < 1) scrollFrame = requestAnimationFrame(step);
  };
  scrollFrame = requestAnimationFrame(step);
}
