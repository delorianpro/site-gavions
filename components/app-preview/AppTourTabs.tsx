"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useAppTourGestures } from "@/hooks/useAppTourGestures";
import { useAppTourIndicator } from "@/hooks/useAppTourIndicator";
import { useAppTourDesktopExpansion } from "@/hooks/useAppTourDesktopExpansion";
import { track, type AppTabId } from "@/lib/analytics";
import { AppTourNavigationContext, type AppTourStepId } from "./AppTourNavigation";
import { PhoneFrame } from "./PhoneFrame";
import { useAppTourImmersionController } from "@/components/layout/AppTourImmersionProvider";
import styles from "@/components/sections/AppTourSection.module.css";

type TourPanel = {
  id: AppTourStepId;
  label: string;
  icon: ReactNode;
  heading: string;
  summary: string;
  copy: ReactNode;
  screen: ReactNode;
};

type ScrollGeometry = {
  enabled: boolean; start: number; step: number; travel: number; height: number;
  mobile?: boolean;
};

export function AppTourTabs({ panels }: { panels: TourPanel[] }) {
  const [active, setActive] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [explored, setExplored] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const motion = useRef<HTMLDivElement>(null);
  const reader = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const indicator = useRef<HTMLDivElement>(null);
  const geometry = useRef<ScrollGeometry>({ enabled: false, start: 0, step: 1, travel: 0, height: 0 });
  const measured = useRef(false);
  const mobileProgress = useRef(0);
  const mobilePinned = useRef(false);
  const immersionTransition = useRef<Animation | null>(null);
  const pendingScroll = useRef<number | null>(null);
  const pendingDesktopExpansion = useRef(false);
  const restoreFocus = useRef<string | null>(null);
  const reducedMotion = useReducedMotion();
  const mobileLayout = useMediaQuery("(max-width: 699px)");
  const immersion = useAppTourImmersionController();

  useAppTourIndicator(active, reducedMotion, buttons, indicator);
  const { beforeMove: expandDesktop, ensureExpanded } = useAppTourDesktopExpansion({ root, geometry, reducedMotion });

  useEffect(() => () => {
    immersion.setActive(false);
    immersionTransition.current?.cancel();
  }, [immersion]);

  useLayoutEffect(() => {
    if (reducedMotion) immersionTransition.current?.cancel();
  }, [reducedMotion]);

  const activate = useCallback((index: number) => {
    if (index === active) return;
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && stage.current?.contains(focused)
      && !focused.closest(`.${styles.tabs}`)) {
      restoreFocus.current = geometry.current.mobile ? "tab" : focused.dataset.appNavigation ?? "tab";
    }
    setExpanded(false);
    setExplored(true);
    setActive(index);
  }, [active]);

  useLayoutEffect(() => {
    // Only the expanded text owns an internal reading position. The phone never pans.
    root.current?.querySelectorAll<HTMLElement>("[data-tour-details]").forEach((pane) => { pane.scrollTop = 0; });
    const control = restoreFocus.current;
    restoreFocus.current = null;
    if (!control) return;
    const target = control === "tab" ? buttons.current[active]
      : stage.current?.querySelector<HTMLButtonElement>(`[data-tour-screen]:not([hidden]) [data-app-navigation="${control}"]`);
    (target ?? buttons.current[active])?.focus({ preventScroll: true });
  }, [active]);

  useLayoutEffect(() => {
    const container = root.current;
    const sticky = stage.current;
    const viewport = reader.current;
    const canvas = content.current;
    if (!container || !sticky || !viewport || !canvas) return;
    const header = document.querySelector<HTMLElement>("[data-header]");
    const cta = document.querySelector<HTMLElement>("[data-mobile-cta]");
    const backToTop = document.querySelector('[aria-label="Voltar ao topo"]')?.parentElement;
    let scrollFrame = 0;
    let measureFrame = 0;
    let settleTimer: ReturnType<typeof setTimeout>;

    function setImmersive(next: boolean) {
      if (!container || !sticky) return;
      if (next === immersion.getSnapshot()) {
        if (container.dataset.immersive !== String(next)) container.dataset.immersive = String(next);
        return;
      }
      const layer = motion.current;
      let before = layer?.getBoundingClientRect().top ?? 0;
      const { start, travel, mobile } = geometry.current;
      if (next && window.scrollY <= start + travel) {
        before = Math.max(before, header?.getBoundingClientRect().bottom ?? 0);
      }
      const focused = document.activeElement;
      if (next && focused instanceof HTMLElement
        && (header?.contains(focused) || cta?.parentElement?.contains(focused) || backToTop?.contains(focused) || focused.matches("[data-header-skip]"))) {
        buttons.current[active]?.focus({ preventScroll: true });
      }
      immersionTransition.current?.cancel();
      immersion.setActive(next);
      container.dataset.immersive = String(immersion.getSnapshot());
      const after = layer?.getBoundingClientRect().top ?? before;
      // Preserve the existing desktop header/presentation transition exactly.
      // Mobile enters its sticky scene through native document scrolling.
      if (!mobile && layer && !reducedMotion && Math.abs(before - after) > .5) {
        immersionTransition.current = layer.animate([
          { translate: `0 ${before - after}px` }, { translate: "0 0" },
        ], { duration: 250, easing: "ease-out" });
      }
    }

    function syncImmersion() {
      const { mobile, enabled, start, travel, height } = geometry.current;
      const normalHeader = header?.getBoundingClientRect().height ?? 0;
      const inside = immersion.getSnapshot();
      const menuHeight = sticky?.querySelector(`.${styles.tabsBar}`)?.getBoundingClientRect().height ?? 0;
      if (mobile) {
        // Hide the site chrome before the section menu reaches it; restore only
        // after that menu has cleared it. Neither boundary changes scene geometry.
        setImmersive(window.scrollY >= start - normalHeader + (inside ? 0 : 12)
          && window.scrollY <= start + travel + menuHeight + normalHeader + (inside ? 12 : 0));
        return;
      }
      const end = enabled ? start + travel + menuHeight + normalHeader : start + height + normalHeader;
      setImmersive(window.scrollY >= start + (inside ? 0 : 12)
        && window.scrollY <= end + (inside ? 12 : 0));
    }

    function syncFromScroll() {
      const { enabled, start, step, mobile, height, travel } = geometry.current;
      if (mobile && container && sticky
        && (Math.abs(sticky.getBoundingClientRect().height - height) > .5
          || Math.abs(container.getBoundingClientRect().top + window.scrollY - start) > .5)) {
        // A viewport/preceding-section resize can trigger browser anchoring
        // before ResizeObserver. Keep the last valid logical progress until
        // the new track is measured, rather than interpreting that shift as input.
        scheduleMeasure();
        return;
      }
      syncImmersion();
      if (mobile || !enabled) pendingDesktopExpansion.current = false;
      if (pendingDesktopExpansion.current && window.scrollY >= start - 1 && window.scrollY <= start + travel + 1) {
        pendingDesktopExpansion.current = false;
        ensureExpanded();
      }
      if (!enabled) return;
      if (pendingScroll.current !== null) {
        if (Math.abs(window.scrollY - pendingScroll.current) > 2) return;
        pendingScroll.current = null;
      }
      const distance = window.scrollY - start;
      if (mobile) {
        mobileProgress.current = Math.max(0, Math.min(panels.length, distance / step));
        mobilePinned.current = distance >= -1 && distance <= travel + 1;
      }
      const next = Math.max(0, Math.min(panels.length - 1, Math.floor(distance / step)));
      const margin = mobile ? 8 : 24;
      if (next === active || (next > active && distance < (active + 1) * step + margin)
        || (next < active && distance > active * step - margin)) return;
      activate(next);
    }

    function measure() {
      if (!container || !sticky || !viewport || !canvas) return;
      const firstMeasurement = !measured.current;
      measured.current = true;
      const previous = geometry.current;
      const scrollPosition = window.scrollY;
      const headerHeight = header?.getBoundingClientRect().height ?? 0;
      container.style.setProperty("--tour-header-height", `${headerHeight}px`);
      if (window.matchMedia("(max-width: 699px)").matches) {
        container.dataset.scrollytelling = "mobile-scene";
        container.style.setProperty("--tour-header-height", "0px");
        const menuHeight = sticky.querySelector(`.${styles.tabsBar}`)?.getBoundingClientRect().height ?? 0;
        container.style.setProperty("--tour-menu-height", `${menuHeight}px`);
        const height = sticky.getBoundingClientRect().height;
        const start = container.getBoundingClientRect().top + scrollPosition;
        // Equal native scroll intervals, independent of copy length or expansion.
        const step = Math.max(180, Math.min(260, Math.round(height * .27)));
        const travel = panels.length * step;
        const wasPinned = previous.mobile ? mobilePinned.current
          : !firstMeasurement && scrollPosition >= previous.start - 1
            && scrollPosition <= previous.start + (previous.enabled ? previous.travel : previous.height) + 1;
        geometry.current = { enabled: true, start, step, travel, height, mobile: true };
        container.style.height = `${height + travel}px`;
        // Inserting the track during hydration must not let browser scroll
        // anchoring add its height to a restored document position.
        if (firstMeasurement) window.scrollTo({ top: scrollPosition, behavior: "instant" });
        if (!firstMeasurement && wasPinned
          && (Math.abs(previous.start - start) > .5 || previous.step !== step || !previous.mobile)) {
          const progress = previous.mobile ? mobileProgress.current : active + .5;
          pendingScroll.current = null;
          window.scrollTo({ top: start + progress * step, behavior: "instant" });
        }
        syncFromScroll();
        return;
      }
      const height = sticky.getBoundingClientRect().height;
      const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
      const bottomSpace = cta && getComputedStyle(cta).display !== "none"
        ? cta.getBoundingClientRect().height + 16 : 24;
      container.style.setProperty("--tour-bottom-space", `${bottomSpace}px`);
      // Desktop immersion already releases the site header's space. Reserve
      // only the scene and bottom clearance so short notebooks can use it too.
      const enabled = height + bottomSpace + (previous.enabled ? 0 : 16) <= viewportHeight;
      const start = container.getBoundingClientRect().top + window.scrollY - headerHeight;
      const step = Math.max(560, Math.round(window.innerHeight * .85));
      const travel = panels.length * step;
      const wasPinned = previous.mobile ? mobilePinned.current
        : previous.enabled && scrollPosition >= previous.start
          && scrollPosition <= previous.start + previous.travel;
      const wasExploring = !firstMeasurement && !previous.enabled
        && scrollPosition >= previous.start - 1 && scrollPosition <= previous.start + previous.height;
      geometry.current = { enabled, start, step, travel, height };
      container.dataset.scrollytelling = String(enabled);
      container.style.height = enabled ? `${height + travel}px` : "";
      if (!previous.enabled && enabled) window.scrollTo({ top: scrollPosition, behavior: "instant" });
      if (previous.mobile && wasPinned) {
        pendingScroll.current = null;
        window.scrollTo({ top: enabled ? start + (active + .5) * step : start, behavior: "instant" });
      } else if (wasPinned && !enabled) {
        pendingScroll.current = null;
        window.scrollTo({ top: start, behavior: "instant" });
      } else if (wasExploring && enabled) {
        window.scrollTo({ top: start + (active + .5) * step, behavior: "instant" });
      } else if (wasPinned && enabled && (previous.start !== start || previous.step !== step)) {
        const progress = (scrollPosition - previous.start) / previous.step;
        pendingScroll.current = null;
        window.scrollTo({ top: start + progress * step, behavior: "instant" });
      }
      syncFromScroll();
    }

    function scheduleMeasure() {
      cancelAnimationFrame(measureFrame);
      measureFrame = requestAnimationFrame(measure);
    }
    function settle() {
      clearTimeout(settleTimer);
      pendingScroll.current = null;
      pendingDesktopExpansion.current = false;
      syncFromScroll();
    }
    function onScroll() {
      cancelAnimationFrame(scrollFrame);
      scrollFrame = requestAnimationFrame(syncFromScroll);
      if (!geometry.current.mobile) {
        clearTimeout(settleTimer);
        settleTimer = setTimeout(settle, 160);
      }
    }
    const observer = new ResizeObserver(scheduleMeasure);
    observer.observe(sticky);
    observer.observe(viewport);
    // Text expansion never participates in the mobile scroll geometry.
    if (!window.matchMedia("(max-width: 699px)").matches) observer.observe(canvas);
    const precedingSection = container.closest("section")?.previousElementSibling;
    if (precedingSection) observer.observe(precedingSection);
    if (header) observer.observe(header);
    if (cta) observer.observe(cta);
    const floatingObserver = new MutationObserver(scheduleMeasure);
    if (cta) floatingObserver.observe(cta, { attributes: true, attributeFilter: ["class"] });
    if (backToTop) floatingObserver.observe(backToTop, { attributes: true, attributeFilter: ["class"] });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", scheduleMeasure);
    window.visualViewport?.addEventListener("resize", scheduleMeasure);
    measure();
    return () => {
      observer.disconnect();floatingObserver.disconnect();
      cancelAnimationFrame(scrollFrame);cancelAnimationFrame(measureFrame);clearTimeout(settleTimer);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", scheduleMeasure);
      window.visualViewport?.removeEventListener("resize", scheduleMeasure);
    };
  }, [active, activate, panels.length, immersion, reducedMotion, ensureExpanded]);

  useEffect(() => {
    const button = buttons.current[active];
    const list = button?.parentElement;
    if (!button || !list) return;
    list.scrollTo({ left: button.offsetLeft - (list.clientWidth - button.offsetWidth) / 2,
      behavior: reducedMotion ? "instant" : "smooth" });
  }, [active, reducedMotion]);

  useAppTourGestures({ root, geometry, active, count: panels.length,
    beforeMove: (direction) => {
      const inward = active + direction >= 0 && active + direction < panels.length;
      if (!expandDesktop(inward)) return false;
      // Pin the same step and settle the existing header immersion on entry.
      select(active, false, true);
      return true;
    },
    navigate: (index, focus) => select(index, focus, true) });

  function select(index: number, focus: boolean, gesture = false) {
    const { enabled, start, step, travel, mobile } = geometry.current;
    pendingDesktopExpansion.current = !gesture && index !== active && enabled && !mobile;
    // A menu can still be visible just outside the pin interval. Defer that
    // request until smooth scrolling enters it, rather than expand then collapse.
    if (pendingDesktopExpansion.current && window.scrollY >= start - 1 && window.scrollY <= start + travel + 1) {
      pendingDesktopExpansion.current = false;
      ensureExpanded();
    }
    // A state commit can remeasure before the scroll event updates these refs.
    // Rebase real geometry changes from the requested mobile step immediately.
    if (enabled && mobile) {
      mobileProgress.current = index + .5;
      mobilePinned.current = true;
    }
    setExplored(true);
    activate(index);
    track("app_tab", { tab: `t-${panels[index].id}` as AppTabId });
    if (focus) buttons.current[index]?.focus({ preventScroll: true });
    if (enabled) {
      const target = start + (index + .5) * step;
      pendingScroll.current = !gesture && !mobile && Math.abs(window.scrollY - target) > 2 ? target : null;
      window.scrollTo({ top: target, behavior: gesture || mobile || reducedMotion ? "instant" : "smooth" });
    } else if (root.current) {
      const headerHeight = document.querySelector("[data-header]")?.getBoundingClientRect().height ?? 0;
      const top = root.current.getBoundingClientRect().top;
      if (top < headerHeight || top > window.innerHeight / 2) {
        window.scrollTo({ top: top + window.scrollY - headerHeight, behavior: reducedMotion ? "instant" : "smooth" });
      }
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number;
    switch (event.key) {
      case "ArrowRight": next = (index + 1) % panels.length; break;
      case "ArrowLeft": next = (index - 1 + panels.length) % panels.length; break;
      case "Home": next = 0; break;
      case "End": next = panels.length - 1; break;
      default: return;
    }
    event.preventDefault();select(next, true);
  }

  return (
    <AppTourNavigationContext.Provider value={{ activeId: panels[active].id,
      navigate: (id) => { const index = panels.findIndex((panel) => panel.id === id); if (index >= 0) select(index, false); } }}>
      <div ref={root} className={styles.scrollTour} data-app-tour="" data-active-step={panels[active].id} data-expanded={expanded}>
        <div ref={stage} className={styles.stickyStage}>
          <div ref={motion} className={styles.stageMotion}>
            <div className={styles.tabsBar} data-tour-menu="">
              <div className={styles.tabs} role="tablist" aria-label="Telas do app"
                aria-describedby={mobileLayout ? "app-tour-hint" : undefined}>
                {panels.map((panel, index) => (
                  <button key={panel.id} type="button" role="tab" data-tour-tab="" id={`t-${panel.id}`} aria-controls={`p-${panel.id}`}
                    aria-selected={active === index} tabIndex={active === index ? 0 : -1}
                    ref={(element) => { buttons.current[index] = element; }}
                    onClick={() => select(index, false)} onKeyDown={(event) => onKeyDown(event, index)}>
                    {panel.icon}<span>{panel.label}</span>
                  </button>
                ))}
                <div ref={indicator} className={styles.activeIndicator} data-tour-indicator="" aria-hidden="true" inert hidden>
                  <div className={styles.indicatorInk} data-tour-indicator-ink="">
                    {panels.map((panel) => (
                      <span key={panel.id} className={styles.indicatorLabel}>
                        {panel.icon}<span>{panel.label}</span>
                      </span>
                    ))}
                  </div>
                </div>
              </div>
              <div className={styles.tourStatus}>
                <span id="app-tour-hint" data-visible={!explored && active === 0}>
                  Role para explorar o app <span aria-hidden="true">↓</span>
                </span>
              </div>
            </div>
            <div ref={reader} className={styles.readingViewport} data-tour-reader="">
              <div ref={content} className={styles.tour} data-tour-content="">
                <div className={styles.copyStack}>
                  {panels.map((panel, index) => (
                    <div key={panel.id} className={styles.tourCopy} role="tabpanel" id={`p-${panel.id}`}
                      aria-labelledby={`t-${panel.id}`} aria-hidden={active !== index} inert={active !== index}
                      data-active={active === index} tabIndex={active === index && !mobileLayout ? 0 : -1}>
                      <p className={styles.mobileSummary}>
                        <span className={styles.cardIcon} aria-hidden="true">{panel.icon}</span>
                        {panel.summary}
                      </p>
                      <div className={styles.detailsReveal} data-expanded={expanded && active === index}>
                        <div className={styles.detailsScroll} id={`details-${panel.id}`} data-tour-details=""
                          inert={mobileLayout && !expanded} aria-hidden={mobileLayout && !expanded || undefined}
                          tabIndex={mobileLayout && expanded && active === index ? 0 : undefined}
                          role={mobileLayout ? "region" : undefined} aria-label={mobileLayout ? `Recursos: ${panel.label}` : undefined}>
                          <h3>{panel.heading}</h3>
                          <div className={styles.copyBody}>{panel.copy}</div>
                        </div>
                      </div>
                      <button className={styles.expandButton} type="button" aria-expanded={expanded && active === index}
                        onPointerDown={(event) => { event.currentTarget.dataset.pressed = "true"; }}
                        onPointerUp={(event) => { delete event.currentTarget.dataset.pressed; }}
                        onPointerCancel={(event) => { delete event.currentTarget.dataset.pressed; }}
                        onPointerLeave={(event) => { delete event.currentTarget.dataset.pressed; }}
                        onLostPointerCapture={(event) => { delete event.currentTarget.dataset.pressed; }}
                        aria-controls={`details-${panel.id}`} onClick={() => setExpanded(!expanded)}>
                        {expanded && active === index ? "Mostrar menos" : "Conheça os recursos"}
                        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="m6 15 6-6 6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                      </button>
                    </div>
                  ))}
                </div>
                <div className={styles.phoneSlot} data-tour-phone-slot="" inert={mobileLayout && expanded}>
                  <PhoneFrame>
                    {panels.map((panel, index) => (
                      <div key={panel.id} className={styles.screen} data-tour-screen={panel.id} data-screen-active={active === index}
                        hidden={active !== index} inert={active !== index} aria-hidden={active !== index}>
                        {panel.screen}
                      </div>
                    ))}
                  </PhoneFrame>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </AppTourNavigationContext.Provider>
  );
}
