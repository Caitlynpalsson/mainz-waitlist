import { useEffect } from 'react';

export function usePageTitle(name: string) {
  useEffect(() => {
    if (typeof document === 'undefined' || !name) return undefined;
    const full = /the main course/i.test(name) ? name : `${name} · the main course`;
    document.title = full;
    const set = (key: string, content: string, property = false) => {
      const sel = property ? `meta[property="${key}"]` : `meta[name="${key}"]`;
      let el = document.head.querySelector(sel);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(property ? 'property' : 'name', key);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };
    const description = 'real food from people with names.';
    const image = `${window.location.origin}/og.png`;
    set('og:title', full, true);
    set('og:description', description, true);
    set('og:image', image, true);
    set('twitter:title', full);
    set('twitter:description', description);
    set('twitter:image', image);
    set('twitter:card', 'summary_large_image');
    set('description', description);
    return undefined;
  }, [name]);
}
