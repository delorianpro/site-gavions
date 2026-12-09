"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from "react";

type Options = {
  root: RefObject<HTMLDivElement | null>;
  geometry: RefObject<{ enabled: boolean; mobile?: boolean; start: number; travel: number }>;
  reducedMotion: boolean;
};

const DURATION = 430;
const EASING = "cubic-bezier(.22, .68, .25, 1)";

export function useAppTourDesktopExpansion(options: Options) {
  const latest = useRef(options);
  const expanded = useRef(false);
  const transition = useRef<Animation | null>(null);
  const blockedUntil = useRef(0);
  useLayoutEffect(() => { latest.current = options; });

  const transform = useCallback((next: boolean, animate = true) => {
    const { root, reducedMotion } = latest.current;
    const container = root.current;
    const slot = container?.querySelector<HTMLElement>("[data-tour-phone-slot]");
    const phone = slot?.querySelector<HTMLElement>("[data-phone]");
    const menu = container?.querySelector<HTMLElement>("[data-tour-menu]");
    if (!container || !slot || !phone || !menu) return;

    // FLIP the existing slot, including its screen, frame and shadow. Its layout
    // box never changes, so ResizeObserver and the scroll track stay untouched.
    const before = getComputedStyle(slot).transform;
    transition.current?.cancel();
    slot.style.removeProperty("transform");
    const base = phone.getBoundingClientRect();
    const bar = menu.getBoundingClientRect();
    const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
    const availableWidth = container.getBoundingClientRect().right - base.left - 8;
    const bottomSpace = parseFloat(getComputedStyle(container).getPropertyValue("--tour-bottom-space")) || 24;
    const availableHeight = viewportHeight - bar.height - bottomSpace;
    const scale = Math.max(1, Math.min(availableHeight / base.height, availableWidth / base.width));
    const y = bar.bottom + 8 - base.top;
    const after = next ? `translateY(${y}px) scale(${scale})` : "none";
    slot.style.transform = after;
    expanded.current = next;
    container.dataset.desktopExpanded = String(next);
    const duration = animate && !reducedMotion ? DURATION : 0;
    blockedUntil.current = next ? performance.now() + duration : 0;
    if (duration && before !== getComputedStyle(slot).transform) {
      transition.current = slot.animate([{ transform: before }, { transform: after }], {
        duration, easing: EASING,
      });
    }
  }, []);

  useEffect(() => {
    const container = latest.current.root.current;
    if (!container) return;
    function sync() {
      const { enabled, mobile, start, travel } = latest.current.geometry.current;
      if (!enabled || mobile || window.innerWidth < 700) {
        if (expanded.current || transition.current) transform(false, false);
        return;
      }
      if (expanded.current && (window.scrollY < start - 1 || window.scrollY > start + travel + 1)) {
        transform(false);
      }
    }
    function resize() {
      sync();
      if (expanded.current) transform(true, false);
    }
    window.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", resize);
    window.visualViewport?.addEventListener("resize", resize);
    return () => {
      window.removeEventListener("scroll", sync);
      window.removeEventListener("resize", resize);
      window.visualViewport?.removeEventListener("resize", resize);
      transition.current?.cancel();
      transition.current = null;
      expanded.current = false;
      blockedUntil.current = 0;
      container.querySelector<HTMLElement>("[data-tour-phone-slot]")?.style.removeProperty("transform");
      delete container.dataset.desktopExpanded;
    };
  }, [transform]);

  useLayoutEffect(() => {
    if (options.reducedMotion) {
      transition.current?.cancel();
      blockedUntil.current = 0;
    }
  }, [options.reducedMotion]);

  // Direct selection requests a destination; it must not consume the selection
  // or restart a transition that is already heading to the expanded state.
  const ensureExpanded = useCallback(() => {
    const { enabled, mobile } = latest.current.geometry.current;
    if (!enabled || mobile || window.innerWidth < 700) return false;
    if (expanded.current) return false;
    transform(true);
    return true;
  }, [transform]);

  const beforeMove = useCallback((inward: boolean) => {
    const { enabled, mobile } = latest.current.geometry.current;
    if (!enabled || mobile || window.innerWidth < 700) return false;
    if (performance.now() < blockedUntil.current) return true;
    return inward && ensureExpanded();
  }, [ensureExpanded]);

  return { ensureExpanded, beforeMove };
}
