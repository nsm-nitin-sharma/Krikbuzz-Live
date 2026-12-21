'use client';

import { useEffect, useState } from 'react';

/**
 * Mirrors Astryx `useStreamingText`: smoothly reveals AI answers via requestAnimationFrame,
 * snapping immediately when `prefers-reduced-motion: reduce` is active.
 */
export function useStreamingText(fullText: string, speedCharsPerFrame = 3): string {
  const [visible, setVisible] = useState(fullText);

  useEffect(() => {
    if (!fullText) {
      setVisible('');
      return;
    }
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      setVisible(fullText);
      return;
    }

    let idx = 0;
    let rafId = 0;
    setVisible('');

    const tick = () => {
      idx = Math.min(fullText.length, idx + speedCharsPerFrame);
      setVisible(fullText.slice(0, idx));
      if (idx < fullText.length) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(rafId);
  }, [fullText, speedCharsPerFrame]);

  return visible;
}
