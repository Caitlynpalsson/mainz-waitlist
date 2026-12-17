import { useEffect, useSyncExternalStore } from 'react';

let overlays = 0;
let installBar = false;
let installBarHeight = 0;
let bottomSum = 0;
const bottomBars = new Map<string, number>();
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** A sheet, the setup helper, checkout, or a modal is covering the page. */
export function pushOverlay(): () => void {
  overlays += 1;
  emit();
  return () => {
    overlays = Math.max(0, overlays - 1);
    emit();
  };
}

export function useOverlay(open: boolean) {
  useEffect(() => {
    if (!open) return undefined;
    return pushOverlay();
  }, [open]);
}

export function useOverlayOpen(): boolean {
  return useSyncExternalStore(subscribe, () => overlays > 0, () => false);
}

export function setInstallBar(visible: boolean, height?: number) {
  const nextHeight = visible ? (height ?? (installBarHeight || 96)) : 0;
  if (installBar === visible && installBarHeight === nextHeight) return;
  installBar = visible;
  installBarHeight = nextHeight;
  emit();
}

export function useInstallBar(): boolean {
  return useSyncExternalStore(subscribe, () => installBar, () => false);
}

export function useInstallBarHeight(): number {
  return useSyncExternalStore(subscribe, () => installBarHeight, () => 0);
}

/** Fixed bottom bars (done, pay, setup chip) report their height so the scroll prompt can sit above them. */
export function setBottomBar(id: string, height: number) {
  const next = Math.max(0, Math.ceil(height));
  const prev = bottomBars.get(id) || 0;
  if (prev === next) return;
  if (next === 0) bottomBars.delete(id);
  else bottomBars.set(id, next);
  let sum = 0;
  bottomBars.forEach((value) => { sum += value; });
  if (sum === bottomSum) return;
  bottomSum = sum;
  emit();
}

export function useBottomBarHeight(): number {
  return useSyncExternalStore(subscribe, () => bottomSum, () => 0);
}
