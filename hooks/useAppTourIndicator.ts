"use client";

import { useLayoutEffect, type RefObject } from "react";

export function useAppTourIndicator(
  active: number,
  reducedMotion: boolean,
  buttons: RefObject<(HTMLButtonElement | null)[]>,
  indicator: RefObject<HTMLDivElement | null>,
) {
  useLayoutEffect(() => {
    // Snapshot DOM handles locally; the caller's refs remain unchanged.
    const elements = { highlight: indicator.current, list: buttons.current[active]?.parentElement };
    const { highlight, list } = elements;
    const ink = highlight?.firstElementChild as HTMLElement | null;
    if (!highlight || !ink || !list) return;
    let disposed = false;
    let previous: { x: number; y: number; width: number; height: number } | null = null;

    function measure(animate: boolean) {
      if (!highlight || !ink || !list) return;
      const bounds = list.getBoundingClientRect();
      const positions = buttons.current.map((button) => {
        const rect = button?.getBoundingClientRect();
        return rect ? { x: rect.left - bounds.left - list.clientLeft + list.scrollLeft,
          y: rect.top - bounds.top - list.clientTop + list.scrollTop,
          width: rect.width, height: rect.height } : null;
      });
      const selected = positions[active];
      if (!selected) return;
      // The clipped ink is a visual copy only. Its coordinates stay fixed over
      // the real labels as the opaque green window slides across them.
      Array.from(ink.children).forEach((label, index) => {
        const position = positions[index];
        if (!position || !(label instanceof HTMLElement)) return;
        Object.assign(label.style, { left: `${position.x}px`, top: `${position.y}px`,
          width: `${position.width}px`, height: `${position.height}px` });
      });
      const transform = `translate(${selected.x}px, ${selected.y}px)`;
      // CSS serializes fractional widths with fewer digits than DOMRect. Keep
      // numeric geometry so ResizeObserver/font callbacks cannot restart a slide.
      if (previous && Math.abs(previous.x - selected.x) < .01 && Math.abs(previous.y - selected.y) < .01
        && Math.abs(previous.width - selected.width) < .01 && Math.abs(previous.height - selected.height) < .01) {
        if (reducedMotion) list.dataset.indicatorSettled = "true";
        return;
      }
      previous = selected;
      const current = highlight.getBoundingClientRect();
      const moving = Math.abs(current.left - (bounds.left + list.clientLeft - list.scrollLeft + selected.x)) > .01
        || Math.abs(current.top - (bounds.top + list.clientTop - list.scrollTop + selected.y)) > .01
        || Math.abs(current.width - selected.width) > .01 || Math.abs(current.height - selected.height) > .01;
      const shouldAnimate = animate && !reducedMotion && list.dataset.indicatorReady === "true" && moving;
      list.dataset.indicatorSettled = String(!shouldAnimate);
      if (!shouldAnimate) {
        highlight.style.transition = "none";
        ink.style.transition = "none";
      }
      Object.assign(highlight.style, { transform, width: `${selected.width}px`, height: `${selected.height}px` });
      ink.style.transform = `translate(${-selected.x}px, ${-selected.y}px)`;
      highlight.hidden = false;
      list.dataset.indicatorReady = "true";
      if (!shouldAnimate) {
        // Establish the initial/resized geometry before enabling transitions:
        // hydration, font loading and breakpoints must never fly in from x=0.
        highlight.getBoundingClientRect();
        highlight.style.removeProperty("transition");
        ink.style.removeProperty("transition");
      }
    }

    function settle(event: TransitionEvent) {
      if (event.target !== highlight || (event.propertyName !== "transform" && event.propertyName !== "width")) return;
      const button = buttons.current[active];
      if (!button) return;
      const target = button.getBoundingClientRect();
      const current = highlight!.getBoundingClientRect();
      if (Math.abs(current.left - target.left) < .1 && Math.abs(current.width - target.width) < .1) {
        list!.dataset.indicatorSettled = "true";
      }
    }
    measure(true);
    const resize = new ResizeObserver(() => measure(false));
    resize.observe(list);
    buttons.current.forEach((button) => { if (button) resize.observe(button); });
    document.fonts.ready.then(() => { if (!disposed) measure(false); });
    highlight.addEventListener("transitionend", settle);
    return () => { disposed = true; resize.disconnect(); highlight.removeEventListener("transitionend", settle); };
  }, [active, reducedMotion, buttons, indicator]);
}
