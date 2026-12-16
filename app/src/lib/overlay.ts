import { useEffect, useSyncExternalStore } from 'react';

let overlays = 0;
let installBar = false;
let installBarHeight = 0;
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
