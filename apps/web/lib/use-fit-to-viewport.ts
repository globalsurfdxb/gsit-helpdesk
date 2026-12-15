'use client';

import { useEffect, type RefObject } from 'react';

const GAP = 16;

/**
 * Keeps a scrolling panel's bottom edge 16px above the bottom of the screen at every page scroll
 * position, by writing the space it must leave (its top offset plus the gap below it) to the
 * `--fit-offset` CSS variable. Use it as `max-height: calc(100dvh - var(--fit-offset))`.
 *
 * - `minTop` is where the panel's top sits once its sticky parent is pinned. The value never goes
 *   below it, so a panel taller than the page cannot grow itself while the page scrolls.
 * - `layout` is the element the panel lives in. Until the panel is pinned, the gap also covers the
 *   page padding after that element, so a short page does not become scrollable because of it.
 *
 * Runs only while `media` matches; elsewhere the variable is removed and the page scrolls normally.
 */
export function useFitToViewport(
  ref: RefObject<HTMLElement | null>,
  { minTop, layout, media }: { minTop: (el: HTMLElement) => number; layout: (el: HTMLElement) => HTMLElement | null; media: string },
) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const query = window.matchMedia(media);
    let frame = 0;

    const measure = () => {
      frame = 0;
      if (!query.matches) {
        el.style.removeProperty('--fit-offset');
        return;
      }
      const pinned = minTop(el);
      const top = Math.max(el.getBoundingClientRect().top, pinned);
      const box = layout(el);
      const below = box ? document.documentElement.scrollHeight - (box.getBoundingClientRect().bottom + window.scrollY) : 0;
      // The extra room fades out as the panel nears its pinned position, so nothing jumps
      const extra = Math.min(Math.max(0, below - GAP), top - pinned);
      el.style.setProperty('--fit-offset', `${Math.round(top + GAP + extra)}px`);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };

    measure();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    query.addEventListener('change', schedule);
    // Content above the panel can change height (alerts, chips, the composer), which moves it
    const resize = new ResizeObserver(schedule);
    resize.observe(document.body);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      query.removeEventListener('change', schedule);
      resize.disconnect();
      el.style.removeProperty('--fit-offset');
    };
  }, [ref, minTop, layout, media]);
}
