import { useEffect, useState } from 'react';
import { apiBase } from './api';
import { demoFromProbe, previewDemoHost } from '../../../api/src/previewHost';

let pending: Promise<boolean> | null = null;

async function probeStatus(): Promise<number | null> {
  try {
    const response = await fetch(`${apiBase()}/api/subscriptions`, { method: 'GET' });
    return response.status;
  } catch {
    return null;
  }
}

/** True only on a preview host after the new routes 404. Never on the public site. */
export function previewDemoOn(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  const host = window.location.hostname;
  if (!previewDemoHost(host)) return Promise.resolve(false);
  if (!pending) pending = probeStatus().then((status) => demoFromProbe(host, status));
  return pending;
}

export function usePreviewDemo(): boolean | null {
  const [demo, setDemo] = useState<boolean | null>(null);
  useEffect(() => {
    let cancel = false;
    previewDemoOn().then((value) => {
      if (!cancel) setDemo(value);
    });
    return () => {
      cancel = true;
    };
  }, []);
  return demo;
}
