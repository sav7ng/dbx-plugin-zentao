import React, { useEffect, useRef, useState } from 'react';

interface AnimatedNumberProps {
  value: number;
  duration?: number;
  decimals?: number;
  suffix?: string;
  bounceOnChange?: boolean;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export const AnimatedNumber: React.FC<AnimatedNumberProps> = ({
  value,
  duration = 620,
  decimals = 0,
  suffix = '',
  bounceOnChange = true,
}) => {
  const target = Number.isFinite(value) ? value : 0;
  const [display, setDisplay] = useState(target === 0 ? 0 : 0);
  const [popping, setPopping] = useState(false);

  const displayRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const popTimerRef = useRef<number | null>(null);
  const prevTargetRef = useRef<number | null>(null);

  useEffect(() => {
    const from = displayRef.current;
    const isInitialZero = prevTargetRef.current === null && target === 0;
    const changed = target !== from;
    prevTargetRef.current = target;

    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    if (prefersReducedMotion() || !changed || duration <= 0) {
      displayRef.current = target;
      setDisplay(target);
      return;
    }

    if (bounceOnChange && !isInitialZero) {
      setPopping(false);
      if (popTimerRef.current !== null) window.clearTimeout(popTimerRef.current);
      window.requestAnimationFrame(() => {
        setPopping(true);
        popTimerRef.current = window.setTimeout(() => setPopping(false), 400);
      });
    }

    const startTime = performance.now();
    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = from + (target - from) * eased;
      displayRef.current = current;
      setDisplay(current);
      if (progress < 1) {
        rafRef.current = window.requestAnimationFrame(tick);
      } else {
        displayRef.current = target;
        setDisplay(target);
        rafRef.current = null;
      }
    };

    rafRef.current = window.requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [target, duration, bounceOnChange]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
      if (popTimerRef.current !== null) window.clearTimeout(popTimerRef.current);
    };
  }, []);

  const formatted =
    decimals > 0
      ? Number(display.toFixed(decimals))
      : Math.round(display);

  return (
    <span className={`tabular-nums${popping ? ' zt-num-pop' : ''}`}>
      {formatted}
      {suffix}
    </span>
  );
};
