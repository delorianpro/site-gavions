"use client";

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

type TourGeometry = {
  enabled: boolean;
  start: number;
  travel: number;
  mobile?: boolean;
};

type Options = {
  root: RefObject<HTMLDivElement | null>;
  geometry: RefObject<TourGeometry>;
  active: number;
  count: number;
  navigate: (index: number, focus: boolean) => void;
  beforeMove?: (direction: number) => boolean;
};

// Wheel events have no portable gesture-end signal. A quiet period groups a
// mouse burst or a trackpad's entire momentum tail into one navigation action.
const WHEEL_QUIET_MS = 200;
const WHEEL_TRANSITION_MS = 320;
const WHEEL_INTENT_PX = 8;
const TOUCH_INTENT_PX = 32;
const interactive = 'a,button,input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="button"],[role="link"],[role="slider"],[role="spinbutton"],[role="combobox"],[role="listbox"],[role="menu"],[role="textbox"],[data-tour-details][role="region"]';

export function useAppTourGestures(options: Options) {
  // Listeners survive stage changes: tearing them down would lose the wheel
  // momentum lock, held keys and the finger that initiated the transition.
  const latest = useRef(options);
  useLayoutEffect(() => { latest.current = options; });

  useEffect(() => {
    const container = latest.current.root.current;
    if (!container) return;
    let wheelTime = -Infinity;
    let wheelChanged = -Infinity;
    let wheelDistance = 0;
    let wheelOwned = false;
    let wheelConsumed = false;
    const heldKeys = new Set<string>();
    let touch: { id: number; x: number; y: number; consumed: boolean; released: boolean } | null = null;
    let menuTouch: { id: number; x: number; y: number; button: HTMLButtonElement; index: number } | null = null;

    function isActive() {
      const { enabled, start, travel } = latest.current.geometry.current;
      return enabled && window.scrollY >= start - 1 && window.scrollY <= start + travel + 1;
    }

    function excluded(target: EventTarget | null, keyboard = false, wheel = false) {
      if (!(target instanceof Element)) return true;
      if (keyboard && target.matches('[data-tour-tab]')) return false;
      const control = target.closest(interactive);
      const desktopTab = wheel && !latest.current.geometry.current.mobile && window.innerWidth >= 700
        && control?.matches('[data-tour-tab]');
      if ((control && !desktopTab) || (target instanceof HTMLElement && target.isContentEditable)) return true;
      // Nested readers keep their own scroll and keyboard semantics, including
      // at the ends of the text. Do not chain them into a stage transition.
      for (let element = target instanceof HTMLElement ? target : target.parentElement;
        element && element !== container; element = element.parentElement) {
        if (element.scrollHeight > element.clientHeight + 1
          && /auto|scroll/.test(getComputedStyle(element).overflowY)) return true;
      }
      return false;
    }

    function move(direction: number, focus = false) {
      const { active, count, navigate, geometry } = latest.current;
      const next = active + direction;
      if (latest.current.beforeMove?.(direction)) return true;
      if (next >= 0 && next < count) {
        navigate(next, focus);
        return true;
      }
      // Discard only the unused artificial track at an endpoint. The same
      // outward event then scrolls the surrounding page using browser defaults.
      const { start, travel } = geometry.current;
      window.scrollTo({ top: direction > 0 ? start + travel : start, behavior: "instant" });
      return false;
    }

    function onWheel(event: WheelEvent) {
      if (event.defaultPrevented || !event.cancelable || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey
        || Math.abs(event.deltaY) <= Math.abs(event.deltaX) || excluded(event.target, false, true)) return;
      const now = performance.now();
      const fresh = now - wheelTime >= WHEEL_QUIET_MS && now - wheelChanged >= WHEEL_TRANSITION_MS;
      wheelTime = now;
      const inside = isActive();
      const desktop = !latest.current.geometry.current.mobile && window.innerWidth >= 700;
      // A stream may begin outside the pin interval and cross into it without
      // ever becoming quiet. Claim its first inside event, then consume its
      // entire tail as usual. Mobile retains its existing gesture ownership.
      if (fresh || (desktop && inside && !wheelOwned)) {
        wheelOwned = inside;
        wheelConsumed = false;
        wheelDistance = 0;
      }
      if (!wheelOwned || !inside) return;
      if (wheelConsumed) {
        event.preventDefault();
        return;
      }
      const pixels = event.deltaY * (event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16
        : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? window.innerHeight : 1);
      wheelDistance += pixels;
      const direction = Math.sign(wheelDistance);
      const { active, count } = latest.current;
      if ((direction < 0 && active === 0) || (direction > 0 && active === count - 1)) {
        if (move(direction)) {
          event.preventDefault();
          wheelConsumed = true;
          wheelChanged = now;
        } else {
          wheelOwned = false;
          if (!latest.current.geometry.current.mobile) {
            // Chromium can discard a wheel's native delta when the same
            // event rebases the artificial track. Carry that delta across
            // the desktop boundary; subsequent momentum is native again.
            event.preventDefault();
            window.scrollBy({ top: pixels, behavior: "instant" });
          }
        }
        return;
      }
      event.preventDefault();
      if (Math.abs(wheelDistance) < WHEEL_INTENT_PX) return;
      wheelConsumed = true;
      wheelChanged = now;
      move(direction);
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || (event.key !== "ArrowDown" && event.key !== "ArrowUp")
        || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || excluded(event.target, true)) return;
      const target = event.target;
      if (target !== document.body && target !== document.documentElement
        && (!(target instanceof Node) || !container?.contains(target))) return;
      if (heldKeys.has(event.key)) {
        event.preventDefault();
        return;
      }
      if (event.repeat || !isActive()) return;
      if (move(event.key === "ArrowDown" ? 1 : -1, target instanceof HTMLElement && target.matches('[data-tour-tab]'))) {
        event.preventDefault();
        heldKeys.add(event.key);
      }
    }

    function onKeyUp(event: KeyboardEvent) { heldKeys.delete(event.key); }

    function onTouchStart(event: TouchEvent) {
      touch = null;
      menuTouch = null;
      if (event.touches.length !== 1) return;
      const point = event.touches[0];
      const button = latest.current.geometry.current.mobile && event.target instanceof Element
        ? event.target.closest<HTMLButtonElement>('[data-tour-tab]') : null;
      if (button) {
        menuTouch = { id: point.identifier, x: point.clientX, y: point.clientY, button,
          index: Array.from(container!.querySelectorAll('[data-tour-tab]')).indexOf(button) };
        return;
      }
      if (!isActive() || excluded(event.target)) return;
      touch = { id: point.identifier, x: point.clientX, y: point.clientY, consumed: false, released: false };
    }

    function onTouchMove(event: TouchEvent) {
      if (menuTouch) {
        const point = Array.from(event.touches).find((point) => point.identifier === menuTouch?.id);
        // Keep native scrolling; a real swipe must never become a tab selection,
        // even if the finger subsequently returns to its starting position.
        if (event.touches.length !== 1 || !point
          || Math.hypot(point.clientX - menuTouch.x, point.clientY - menuTouch.y) >= TOUCH_INTENT_PX) menuTouch = null;
        return;
      }
      if (!touch || touch.released || event.defaultPrevented || !event.cancelable) return;
      if (event.touches.length !== 1) { touch = null; return; }
      const point = Array.from(event.touches).find((point) => point.identifier === touch?.id);
      if (!point) return;
      if (touch.consumed) { event.preventDefault(); return; }
      const dx = point.clientX - touch.x;
      const dy = touch.y - point.clientY;
      if (Math.abs(dx) > Math.abs(dy)) {
        if (Math.abs(dx) >= 8) touch.released = true;
        return;
      }
      if (!dy || !isActive()) return;
      const direction = Math.sign(dy);
      const { active, count } = latest.current;
      if ((direction < 0 && active === 0) || (direction > 0 && active === count - 1)) {
        if (move(direction)) {
          event.preventDefault();
          touch.consumed = true;
        } else touch.released = true;
        return;
      }
      // Cancel from the first vertical move, before native scrolling starts.
      // Ending this gesture cannot generate document momentum or another step.
      event.preventDefault();
      if (Math.abs(dy) < TOUCH_INTENT_PX) return;
      touch.consumed = true;
      move(direction);
    }

    function onTouchEnd(event: TouchEvent) {
      const tap = menuTouch;
      menuTouch = null;
      if (tap && !event.defaultPrevented && !event.touches.length) {
        const point = Array.from(event.changedTouches).find((point) => point.identifier === tap.id);
        if (point && tap.button.contains(document.elementFromPoint(point.clientX, point.clientY))) {
          // A small native pan can cancel click while still ending inside the
          // same tab. Complete that mobile tap here; suppress a compatibility
          // click when one could still be generated, so selection happens once.
          if (event.cancelable) event.preventDefault();
          latest.current.navigate(tap.index, true);
        }
      }
      if (!event.touches.length) touch = null;
    }
    function releaseDesktopWheel() {
      // All exits count, including native scroll over a control or a key press.
      // Keep the timing history; only a real reentry may bypass the quiet gate.
      if (!latest.current.geometry.current.mobile && window.innerWidth >= 700 && !isActive()) {
        wheelOwned = false;
        wheelConsumed = false;
        wheelDistance = 0;
      }
    }
    function reset() { heldKeys.clear(); touch = null; menuTouch = null; wheelTime = wheelChanged = -Infinity; wheelOwned = false; }

    container.addEventListener("wheel", onWheel, { passive: false });
    container.addEventListener("touchstart", onTouchStart, { passive: true });
    container.addEventListener("touchmove", onTouchMove, { passive: false });
    container.addEventListener("touchend", onTouchEnd, { passive: false });
    container.addEventListener("touchcancel", reset, { passive: true });
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("scroll", releaseDesktopWheel, { passive: true });
    window.addEventListener("blur", reset);
    window.addEventListener("resize", reset);
    return () => {
      container.removeEventListener("wheel", onWheel);
      container.removeEventListener("touchstart", onTouchStart);
      container.removeEventListener("touchmove", onTouchMove);
      container.removeEventListener("touchend", onTouchEnd);
      container.removeEventListener("touchcancel", reset);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("scroll", releaseDesktopWheel);
      window.removeEventListener("blur", reset);
      window.removeEventListener("resize", reset);
    };
  }, []);
}
