type NavigationKind = "anchor" | "initial" | "history";
type Navigation = {
  target: HTMLElement | null;
  kind: NavigationKind;
  url: string;
  lastY: number;
  stableFrames: number;
  moved: boolean;
  scrollEndY: number | null;
  alignInitial: boolean;
  edge?: "start" | "end";
};
type Options = { onStart: () => void; onEnd: () => void };
type FragmentNavigationEvent = Event & {
  hashChange: boolean;
  navigationType: string;
  destination: { sameDocument: boolean; url: string };
};

/** Keeps native document navigation separate from the presentation's gestures.
 * Links still own their default action, focus, hash and history entry. */
export function createSectionNavigation(options: Options) {
  let navigation: Navigation | null = null;
  let frame = 0, initialized = false;

  function fragmentTarget(hash = location.hash) {
    try {
      const id = decodeURIComponent(hash.slice(1));
      return id ? document.getElementById(id) : null;
    } catch { return null; }
  }
  function destination(target: HTMLElement) {
    const padding = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    const margin = parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
    const maximum = Math.max(0, document.documentElement.scrollHeight - innerHeight);
    return Math.max(0, Math.min(maximum, target.getBoundingClientRect().top + scrollY - padding - margin));
  }
  function end(stopScroll = false) {
    if (!navigation) return;
    cancelAnimationFrame(frame); frame = 0;
    // Cancel the browser's remaining smooth movement before returning input
    // ownership. Never cancel or prevent the user's interrupting event.
    if (stopScroll) window.scrollTo({ top: scrollY, behavior: "instant" });
    navigation = null;
    options.onEnd();
  }
  function observe() {
    const current = navigation;
    if (!current) return;
    if (current.target && !current.target.isConnected) { end(); return; }
    if (current.kind === "initial" && (document.readyState !== "complete" || document.fonts.status === "loading")) {
      frame = requestAnimationFrame(observe); return;
    }
    // Hydration inserts the presentation's scroll track. Align a direct URL's
    // fragment once that layout exists; ordinary clicks use browser defaults.
    if (current.alignInitial && current.target) {
      current.alignInitial = false;
      if (Math.abs(scrollY - destination(current.target)) > 1) current.target.scrollIntoView({ block: "start", behavior: "auto" });
    }
    if (Math.abs(scrollY - current.lastY) >= .5) current.moved = true;
    if (current.scrollEndY !== null && Math.abs(scrollY - current.scrollEndY) >= .5) current.scrollEndY = null;
    current.stableFrames = Math.abs(scrollY - current.lastY) < .5 ? current.stableFrames + 1 : 0;
    current.lastY = scrollY;
    const edge = current.edge === "start" ? 0 : Math.max(0, document.documentElement.scrollHeight - innerHeight);
    const arrived = current.edge ? Math.abs(scrollY - edge) <= 1
      : current.target ? Math.abs(scrollY - destination(current.target)) <= 1
      // For history, the browser owns the restored coordinate. Once it has
      // moved, wait for its end signal too; a frame pause is not completion.
      : !current.moved || current.scrollEndY !== null || !("onscrollend" in window);
    if (arrived && current.stableFrames >= 3) { end(); return; }
    frame = requestAnimationFrame(observe);
  }
  function begin(target: HTMLElement | null, kind: NavigationKind) {
    cancelAnimationFrame(frame);
    navigation = { target, kind, url: location.href, lastY: scrollY, stableFrames: 0, moved: false, scrollEndY: null, alignInitial: kind === "initial" };
    options.onStart();
    frame = requestAnimationFrame(observe);
    return navigation;
  }
  function initialize() {
    if (initialized || typeof window === "undefined") return;
    initialized = true;
    const target = fragmentTarget();
    if (target) begin(target, "initial");
  }
  function isActive() { initialize(); return navigation !== null; }

  function click(event: MouseEvent) {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
    if (!link || link.hasAttribute("download") || link.target && link.target !== "_self") return;
    const url = new URL(link.href, location.href);
    if (url.origin !== location.origin || url.pathname !== location.pathname || url.search !== location.search) return;
    const target = fragmentTarget(url.hash);
    if (!target) return;
    const current = begin(target, "anchor");
    // A later listener may still cancel the default action.
    queueMicrotask(() => { if (event.defaultPrevented && navigation === current) end(); });
  }
  function beforeNavigate(event: Event) {
    const next = event as FragmentNavigationEvent;
    if (next.defaultPrevented || !next.hashChange || !next.destination.sameDocument || next.navigationType === "traverse") return;
    const target = fragmentTarget(new URL(next.destination.url).hash);
    if (!target) return;
    // location.hash has no click event. Observe its native intent before
    // popstate, so an immersive scene cannot mistake it for history and
    // release ownership while the browser is still preparing smooth scroll.
    if (navigation?.kind === "anchor" && navigation.target === target) return;
    const current = begin(target, "anchor");
    queueMicrotask(() => { if (event.defaultPrevented && navigation === current) end(); });
  }
  function hashChange() {
    // Back/forward restores the saved scroll position, which need not be at
    // the fragment after the user has explored elsewhere in that entry.
    if (navigation?.kind === "history" && navigation.url === location.href) return;
    const target = fragmentTarget();
    if (navigation?.kind === "anchor" && navigation.target === target) { navigation.url = location.href; return; }
    if (target) begin(target, "anchor");
    else end();
  }
  function history() {
    // Chromium also emits popstate for a native fragment click. Keep the
    // explicit destination: a temporary pause mid-scroll is not its arrival.
    if (navigation?.kind === "anchor" && navigation.target === fragmentTarget()) return;
    begin(null, "history");
  }
  function pageshow(event: PageTransitionEvent) { if (event.persisted) history(); }
  function scrollEnd() {
    // Arrival remains geometric; scrollend from an older/replaced scroll is
    // not permission to end navigation at the wrong section.
    if (navigation) { navigation.scrollEndY = scrollY; cancelAnimationFrame(frame); frame = requestAnimationFrame(observe); }
  }
  function wheel(event: WheelEvent) {
    if (!event.ctrlKey && !event.metaKey && Math.abs(event.deltaY) > Math.abs(event.deltaX)) end(true);
  }
  function key(event: KeyboardEvent) {
    if (!navigation) return;
    if (event.altKey || event.defaultPrevented) return;
    const native = event.target instanceof Element && event.target.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="slider"],[role="spinbutton"],[role="combobox"],[role="listbox"],[role="menu"],[role="textbox"],[data-tour-details]');
    if (native && event.key !== "Tab") return;
    const tab = event.target instanceof Element && event.target.closest("[data-tour-tab]");
    const edge = !tab && (event.key === "Home" || event.key === "End"
      || event.metaKey && (event.key === "ArrowUp" || event.key === "ArrowDown"));
    if (edge) {
      end(true);
      const current = begin(null, "history");
      if (current) current.edge = event.key === "Home" || event.key === "ArrowUp" ? "start" : "end";
      return;
    }
    if (event.ctrlKey || event.metaKey) return;
    if (["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "PageDown", "PageUp", "Home", "End", " ", "Tab"].includes(event.key)) end(true);
  }
  function pointer(event: PointerEvent) {
    // Consecutive link clicks replace the destination on click, before their
    // default action. Other pointer interactions release control immediately.
    if (!(event.target instanceof Element && event.target.closest("a[href]"))) end(true);
  }
  function touch() { end(true); }

  function connect() {
    initialize();
    // Optional early signal; native link clicks and the ordinary history/hash
    // listeners remain available when the Navigation API is absent.
    const browserNavigation = (window as Window & { navigation?: EventTarget }).navigation;
    browserNavigation?.addEventListener("navigate", beforeNavigate);
    document.addEventListener("click", click);
    window.addEventListener("hashchange", hashChange);
    window.addEventListener("popstate", history);
    window.addEventListener("pageshow", pageshow);
    window.addEventListener("scrollend", scrollEnd);
    window.addEventListener("wheel", wheel, { capture: true, passive: true });
    window.addEventListener("keydown", key, true);
    window.addEventListener("pointerdown", pointer, true);
    window.addEventListener("touchstart", touch, { capture: true, passive: true });
    return () => {
      cancelAnimationFrame(frame); frame = 0; navigation = null; initialized = false;
      browserNavigation?.removeEventListener("navigate", beforeNavigate);
      document.removeEventListener("click", click);
      window.removeEventListener("hashchange", hashChange);
      window.removeEventListener("popstate", history);
      window.removeEventListener("pageshow", pageshow);
      window.removeEventListener("scrollend", scrollEnd);
      window.removeEventListener("wheel", wheel, true);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("pointerdown", pointer, true);
      window.removeEventListener("touchstart", touch, true);
    };
  }
  return { connect, isActive, cancel: () => end(true) };
}
