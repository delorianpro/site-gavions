import { createSectionNavigation } from "./section-navigation";

/** Desktop-only presentation owner. React renders the selected step; this
 * controller owns activation, physical expansion and permission to navigate. */
export type DesktopPhase = "inactive" | "ready" | "entering" | "active" | "leaving";
export type TourGeometry = { enabled: boolean; mobile?: boolean; start: number; step: number; travel: number; height: number };
export type DesktopOptions = {
  root: { current: HTMLDivElement | null };
  geometry: { current: TourGeometry };
  active: number;
  count: number;
  reducedMotion: boolean;
  onStep: (index: number, focus: boolean) => void;
  onEntry: (index: number) => void;
  onImmersion: (active: boolean) => void;
  onNavigationEnd?: () => void;
};
type Pose = { transform: string; scale: number; y: number; width: number; height: number };
type Motion = { from: number; target: number; offset: number; started: number; animation: Animation | null;
  attached: { animation: Animation; offset: number; duration: number }[] };
type Diagnostics = { record: (type: string, detail: Record<string, unknown>) => void; dispose: () => void };

const DURATION = 430;
const EASING = "cubic-bezier(.22, .68, .25, 1)";
const WHEEL_QUIET_MS = 200;
const WHEEL_TRANSITION_MS = 320;
const WHEEL_INTENT_PX = 8;
const nativeControl = 'input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="slider"],[role="spinbutton"],[role="combobox"],[role="listbox"],[role="menu"],[role="textbox"]';

export function createDesktopController(options: () => DesktopOptions, initialIndex = 0) {
  let phase: DesktopPhase = "inactive", index = initialIndex, initialized = false, disposed = false;
  let pose: Pose | null = null, animation: Animation | null = null, motion: Motion | null = null, frameId = 0;
  let previousY = 0, nativeTarget: number | null = null, version = 0, lastReason = "initial";
  let diagnostics: Diagnostics | null = null;
  let connection = 0;
  let wheel = { time: -Infinity, changed: -Infinity, distance: 0, owned: false, consumed: false };
  const keys = new Set<string>();
  const pressedKeys = new Set<string>();
  const navigation = createSectionNavigation({
    onStart: () => {
      stopMotion(true); nativeTarget = null; resetInput();
      const expanded = phase === "active" || phase === "entering" || phase === "leaving";
      setPhase("inactive", "section-navigation");
      root()?.setAttribute("data-section-navigation", "");
      if (expanded) applyPose(false);
      options().onImmersion(false);
      previousY = window.scrollY;
    },
    onEnd: () => {
      root()?.removeAttribute("data-section-navigation");
      previousY = window.scrollY;
      initialized = false;
      synchronize("navigation-end");
      options().onNavigationEnd?.();
    },
  });
  const root = () => options().root.current;
  const geometry = () => options().geometry.current;
  const desktop = () => window.innerWidth >= 700 && !geometry().mobile;
  const enabled = () => desktop() && geometry().enabled;
  const slot = () => root()?.querySelector<HTMLElement>("[data-tour-phone-slot]");
  const phone = () => root()?.querySelector<HTMLElement>("[data-phone]");
  const menu = () => root()?.querySelector<HTMLElement>("[data-tour-menu]");
  const stageMotion = () => root()?.querySelector<HTMLElement>("[data-tour-menu]")?.parentElement;
  const inside = () => window.scrollY >= geometry().start - 1 && window.scrollY <= geometry().start + geometry().travel + 1;
  const anchor = (step = index) => geometry().start + (step + .5) * geometry().step;
  const effectiveScale = () => { const element = slot(); return element ? new DOMMatrix(getComputedStyle(element).transform).a : 1; };
  function physicalReady() {
    const box = phone()?.getBoundingClientRect(), bar = menu()?.getBoundingClientRect();
    const layer = stageMotion()?.getBoundingClientRect();
    return !!pose && !!box && !!bar && !!layer && Math.abs(effectiveScale() - pose.scale) < .001
      && Math.abs(box.height - pose.height * pose.scale) < 1
      && Math.abs(bar.top) <= 1 && Math.abs(layer.top) <= 1
      && Math.abs(box.top - (bar.bottom + 8)) <= 1
      && box.bottom <= (window.visualViewport?.height ?? innerHeight) + 1
      && box.left >= -1 && box.right <= innerWidth + 1;
  }

  function snapshot() {
    const box = phone()?.getBoundingClientRect(), bar = menu()?.getBoundingClientRect();
    return { phase, index, version, reason: lastReason, y: window.scrollY, start: geometry().start,
      end: geometry().start + geometry().travel, target: motion?.target ?? nativeTarget, scale: effectiveScale(), expectedScale: pose?.scale,
      phone: box ? { x: box.x, y: box.y, width: box.width, height: box.height } : null,
      menuTop: bar?.top, stageTop: stageMotion()?.getBoundingClientRect().top,
      expectedPhoneTop: bar ? bar.bottom + 8 : null, physicalReady: physicalReady(),
      slotTransform: slot()?.style.transform, viewport: { width: innerWidth, height: innerHeight },
      wheel: { owned: wheel.owned, consumed: wheel.consumed }, heldKeys: [...keys], pressedKeys: [...pressedKeys],
      elapsed: motion ? performance.now() - motion.started : null, sectionNavigation: navigation.isActive() };
  }
  function log(type: string, detail: Record<string, unknown> = {}) {
    if (diagnostics) diagnostics.record(type, { ...snapshot(), ...detail });
  }
  function setPhase(next: DesktopPhase, reason: string) {
    const previous = phase;
    phase = next; lastReason = reason;
    const element = root();
    if (element) {
      element.dataset.tourPhase = phase;
      element.dataset.desktopExpanded = String(phase === "entering" || phase === "active");
    }
    if (previous !== next) { version++; log("phase", { previous, next }); }
  }
  function commitStep(next: number, focus = false) {
    next = Math.max(0, Math.min(options().count - 1, next));
    if (next !== index) { const previous = index; index = next; options().onStep(index, focus); log("step", { previous, next }); }
    else if (focus) root()?.querySelector<HTMLButtonElement>(`[data-tour-tab][aria-selected="true"]`)?.focus({ preventScroll: true });
  }
  function resetInput() { wheel = { time: -Infinity, changed: -Infinity, distance: 0, owned: false, consumed: false }; keys.clear(); pressedKeys.clear(); }
  function stopMotion(cancelAttached = false) {
    cancelAnimationFrame(frameId); frameId = 0;
    if (motion?.animation?.playbackRate === 0 && motion.animation.playState !== "idle") motion.animation.playbackRate = 1;
    for (const item of motion?.attached ?? []) {
      if (cancelAttached) item.animation.cancel();
      else if (item.animation.playbackRate === 0 && item.animation.playState !== "idle") item.animation.playbackRate = 1;
    }
    motion = null;
  }
  function expandedPose() {
    const element = slot(), handset = phone(), bar = menu(), container = root();
    if (!element || !handset || !bar || !container) return null;
    element.style.removeProperty("transform");
    const base = handset.getBoundingClientRect(), bounds = bar.getBoundingClientRect();
    const layer = stageMotion()?.getBoundingClientRect();
    if (!layer) return null;
    const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
    const availableWidth = container.getBoundingClientRect().right - base.left - 8;
    const bottomSpace = parseFloat(getComputedStyle(container).getPropertyValue("--tour-bottom-space")) || 24;
    const scale = Math.max(1, Math.min((viewportHeight - bounds.height - bottomSpace) / base.height, availableWidth / base.width));
    // The menu is independently sticky. On entry from below, its viewport
    // position has already clamped while the content is still offscreen.
    // Measure the phone in their common layout space, where the menu occupies
    // its original height; this pose stays valid after the page reaches its pin.
    const y = bounds.height + 8 - (base.top - layer.top);
    return { transform: `translateY(${y}px) scale(${scale})`, scale, y, width: base.width, height: base.height };
  }
  function applyPose(expand: boolean, animate = true) {
    const element = slot();
    if (!element) return null;
    const before = getComputedStyle(element).transform;
    animation?.cancel();
    pose = expandedPose();
    const after = expand && pose ? pose.transform : "none";
    element.style.transform = after;
    animation = animate && !options().reducedMotion && before !== getComputedStyle(element).transform
      ? element.animate([{ transform: before }, { transform: after }], { duration: DURATION, easing: EASING }) : null;
    return animation;
  }
  function visibleHalf() {
    const bounds = phone()?.getBoundingClientRect();
    if (!bounds) return false;
    const headerBottom = Math.max(0, document.querySelector("[data-header]")?.getBoundingClientRect().bottom ?? 0);
    const height = window.visualViewport?.height ?? innerHeight;
    return Math.max(0, Math.min(bounds.bottom, height) - Math.max(bounds.top, headerBottom)) >= bounds.height / 2;
  }
  function inward(direction: number) {
    if (window.scrollY < geometry().start - 1) return direction > 0;
    if (window.scrollY > geometry().start + geometry().travel + 1) return direction < 0;
    return index + direction >= 0 && index + direction < options().count;
  }
  function prepare() {
    if (!enabled() || phase === "active" || phase === "entering") return;
    if (phase === "leaving" && animation?.playState === "running") return;
    setPhase(visibleHalf() ? "ready" : "inactive", "visibility");
  }
  function immersiveForPosition() {
    if (phase === "entering" || phase === "active") return true;
    if (phase !== "leaving") return false;
    const header = document.querySelector("[data-header]")?.getBoundingClientRect().height ?? 0;
    const bar = menu()?.getBoundingClientRect().height ?? 0;
    return window.scrollY >= geometry().start && window.scrollY <= geometry().start + geometry().travel + bar + header + 12;
  }
  function presentImmersion() { options().onImmersion(immersiveForPosition()); }
  function progress() {
    if (!animation || animation.playState === "finished" || animation.playState === "idle") return 1;
    return animation.effect?.getComputedTiming().progress ?? 0;
  }
  function coordinateImmersion(attached: Animation) {
    if (!motion) return;
    motion.attached.push({ animation: attached, offset: progress(), duration: Number(attached.effect?.getTiming().duration) });
    attached.playbackRate = 0; attached.currentTime = 0;
  }
  function beginEntry(next = index, reason = "gesture") {
    if (!enabled() || disposed || navigation.isActive()) return false;
    commitStep(next);
    nativeTarget = null;
    if (motion) {
      const target = anchor();
      if (motion.target !== target) motion = { ...motion, from: window.scrollY, target, offset: progress() };
      log("entry-redirect", { target });
      return true;
    }
    stopMotion(true);
    // Native input can cross the visibility gate between input callbacks.
    // Adopt the gesture that brought us here before an instantaneous/reduced
    // motion entry completes, rather than treating its next packet as new.
    for (const key of pressedKeys) keys.add(key);
    if (performance.now() - wheel.time < WHEEL_QUIET_MS) {
      wheel.owned = true; wheel.consumed = true; wheel.changed = performance.now();
    }
    const current = applyPose(true);
    motion = { from: window.scrollY, target: anchor(), offset: 0, started: performance.now(),
      animation: current, attached: [] };
    if (current) { current.playbackRate = 0; current.currentTime = 0; }
    setPhase("entering", reason);
    options().onEntry(index);
    presentImmersion();
    log("expansion-requested", { duration: DURATION });
    let firstFrame = true;
    const frame = () => {
      const move = motion;
      if (!move || phase !== "entering" || disposed) return;
      if (!enabled()) { resetForMobile(); return; }
      const elapsed = Math.min(DURATION, performance.now() - move.started);
      if (move.animation) move.animation.currentTime = elapsed;
      const amount = !move.animation || options().reducedMotion || elapsed >= DURATION ? 1 : progress();
      for (const linked of move.attached) linked.animation.currentTime = linked.duration * (linked.offset < 1 ? (amount - linked.offset) / (1 - linked.offset) : 1);
      const remaining = move.offset < 1 ? (amount - move.offset) / (1 - move.offset) : 1;
      window.scrollTo({ top: move.from + (move.target - move.from) * remaining, behavior: "instant" });
      previousY = window.scrollY;
      if (firstFrame) { log("expansion-started", { latency: performance.now() - move.started }); firstFrame = false; }
      log("frame", { elapsed });
      if (elapsed < DURATION && move.animation && !options().reducedMotion) frameId = requestAnimationFrame(frame);
      else {
        move.animation?.cancel();
        for (const linked of move.attached) linked.animation.cancel();
        motion = null; frameId = 0;
        window.scrollTo({ top: anchor(), behavior: "instant" }); previousY = window.scrollY;
        // A logical flag is never sufficient: active commits only with the
        // actual approved pose present and the menu at its final position.
        if (!physicalReady() || Math.abs(menu()?.getBoundingClientRect().top ?? 0) > 1) {
          applyPose(true, false); presentImmersion();
        }
        if (physicalReady() && Math.abs(menu()?.getBoundingClientRect().top ?? 0) <= 1) {
          setPhase("active", "expansion-completed"); log("expansion-completed", { elapsed });
        } else {
          // A geometry change is reconciled through the same entry transaction.
          setPhase("ready", "geometry-changed-at-completion"); beginEntry(index, "geometry-reconcile");
        }
      }
    };
    if (options().reducedMotion || !current) frame();
    else frameId = requestAnimationFrame(frame);
    return true;
  }
  function leave(reason: string) {
    if (phase === "leaving" || phase === "inactive") return;
    stopMotion(true); nativeTarget = null;
    setPhase("leaving", reason);
    const current = applyPose(false), token = version;
    presentImmersion(); log("exit-requested");
    const finish = () => { if (phase !== "leaving" || token !== version) return; prepare(); presentImmersion(); log("exit-completed"); };
    if (current) void current.finished.then(finish, () => {}); else finish();
  }
  function resetForMobile() {
    stopMotion(true); animation?.cancel(); animation = null; pose = null; nativeTarget = null;
    phase = "inactive"; index = options().active; initialized = false; resetInput();
    slot()?.style.removeProperty("transform");
    const element = root(); if (element) { delete element.dataset.tourPhase; delete element.dataset.desktopExpanded; }
  }
  function holdingInput() { return keys.size > 0 || wheel.owned && wheel.consumed && performance.now() - wheel.time < WHEEL_QUIET_MS; }
  function synchronize(reason = "scroll") {
    if (disposed) return;
    if (navigation.isActive()) { previousY = window.scrollY; return; }
    if (!desktop()) { resetForMobile(); return; }
    if (!enabled()) { if (phase !== "inactive") { stopMotion(true); applyPose(false, false); setPhase("inactive", "viewport-fallback"); } presentImmersion(); return; }
    const y = window.scrollY, direction = Math.sign(y - previousY);
    previousY = y;
    if (!initialized) {
      initialized = true;
      if (inside()) commitStep(Math.max(0, Math.min(options().count - 1, Math.floor((y - geometry().start) / geometry().step))));
      else if (y < geometry().start) commitStep(0);
      else commitStep(options().count - 1);
    }
    if (phase === "entering") { log("position-owned-by-entry", { reason }); return; }
    if (phase === "active") {
      if (holdingInput() && nativeTarget === null) {
        if (Math.abs(y - anchor()) > 1) { window.scrollTo({ top: anchor(), behavior: "instant" }); previousY = window.scrollY; log("residual-scroll-consumed"); }
        if (physicalReady()) return;
      }
      if (!inside()) { leave("native-exit"); return; }
      if (!physicalReady()) { log("invariant-repair", { reason: "active-pose-mismatch" }); beginEntry(index, "physical-pose-reconcile"); return; }
      if (nativeTarget !== null) { if (Math.abs(y - nativeTarget) <= 1) nativeTarget = null; else return; }
      const next = Math.max(0, Math.min(options().count - 1, Math.floor((y - geometry().start) / geometry().step)));
      if (next !== index && (next > index ? y - geometry().start >= (index + 1) * geometry().step + 24 : y - geometry().start <= index * geometry().step - 24)) commitStep(next);
      presentImmersion(); return;
    }
    if (phase === "leaving") {
      presentImmersion();
      if (reason === "scroll" && direction && inward(direction) && visibleHalf()) beginEntry(index, "native-reentry");
      return;
    }
    if (!inside()) commitStep(y < geometry().start ? 0 : options().count - 1);
    prepare(); presentImmersion();
    // Native scrolling (including a non-cancelable wheel or an unowned held
    // key) may cross the entry boundary without a cancellable input callback.
    // It can enter, but it can never select another step while compact.
    if (reason === "scroll" && direction && phase === "ready" && inward(direction)) beginEntry(index, "native-scroll-entry");
  }
  function updateGeometry(previous?: TourGeometry) {
    if (navigation.isActive()) { previousY = window.scrollY; return; }
    if (!desktop()) { resetForMobile(); return; }
    const wasInside = previous && window.scrollY >= previous.start - 1
      && window.scrollY <= previous.start + (previous.enabled ? previous.travel : previous.height) + 1;
    if (!enabled()) {
      // Removing the artificial track on a short viewport must not leave the
      // document at the old track coordinate, far beyond the compact scene.
      if (previous?.enabled && wasInside) window.scrollTo({ top: geometry().start, behavior: "instant" });
      synchronize("measure"); return;
    }
    if (previous?.mobile && inside()) {
      // The mobile scene already owns immersion and a selected screen. Hand
      // that same screen to desktop entry when crossing the breakpoint.
      initialized = true;
      beginEntry(options().active, "mobile-desktop-handoff");
      return;
    }
    if (previous && !previous.enabled && previous.height > 0 && wasInside) {
      initialized = true;
      beginEntry(index, "compact-desktop-handoff");
      return;
    }
    const changed = previous && (previous.mobile || previous.start !== geometry().start || previous.step !== geometry().step || previous.height !== geometry().height);
    if (changed && (phase === "active" || phase === "entering")) {
      const wasEntering = phase === "entering";
      stopMotion(true); applyPose(true, false); window.scrollTo({ top: anchor(), behavior: "instant" }); previousY = window.scrollY;
      setPhase("active", wasEntering ? "entry-resized" : "active-resized"); presentImmersion();
    }
    synchronize("measure");
  }
  function select(next: number, focus = false, gesture = false) {
    navigation.cancel();
    if (!desktop()) return;
    if (!enabled()) {
      commitStep(next, focus);
      const container = root(), header = document.querySelector("[data-header]")?.getBoundingClientRect().height ?? 0;
      if (container) { const top = container.getBoundingClientRect().top; if (top < header || top > innerHeight / 2) window.scrollTo({ top: top + scrollY - header, behavior: options().reducedMotion ? "instant" : "smooth" }); }
      return;
    }
    if (phase !== "active" || !physicalReady()) {
      commitStep(next, focus); beginEntry(index, gesture ? "gesture-entry" : "menu-entry"); return;
    }
    commitStep(next, focus);
    nativeTarget = gesture || options().reducedMotion ? null : anchor();
    window.scrollTo({ top: anchor(), behavior: gesture || options().reducedMotion ? "instant" : "smooth" });
    previousY = window.scrollY;
  }
  function move(direction: number, focus = false) {
    if (!enabled()) return false;
    prepare();
    if (phase === "entering") { log("gesture-consumed", { reason: "entry-in-progress" }); return true; }
    const next = index + direction;
    if (phase !== "active" || !physicalReady()) {
      if (!inward(direction) && inside()) { resetInput(); leave("outward-ready"); window.scrollTo({ top: direction > 0 ? geometry().start + geometry().travel : geometry().start, behavior: "instant" }); previousY = window.scrollY; return false; }
      if (inward(direction) && (visibleHalf() || inside())) return beginEntry(index, "gesture-entry");
      return false;
    }
    if (next >= 0 && next < options().count) { select(next, focus, true); return true; }
    resetInput(); leave("outward-gesture");
    window.scrollTo({ top: direction > 0 ? geometry().start + geometry().travel : geometry().start, behavior: "instant" });
    previousY = window.scrollY;
    return false;
  }
  function exclusion(target: EventTarget | null, space = false, keyboard = false) {
    if (!(target instanceof Element)) return "non-element-target";
    // The diagnostic's ordinary buttons own click/Space, not page arrows.
    // Leaving focus there must not turn each arrow into a native 40px scroll.
    if (!keyboard && target.closest('[data-app-tour-debug]')) return "diagnostic-pointer";
    if (target.closest(nativeControl) || target instanceof HTMLElement && target.isContentEditable) return "native-control";
    if (space && target.closest('button,a,[role="button"],[role="link"]')) return "native-activation-key";
    for (let e = target instanceof HTMLElement ? target : target.parentElement; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
      if (e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY)) return "nested-scroll";
    }
    return null;
  }
  function inputContext(event: WheelEvent | KeyboardEvent) {
    const target = event.target instanceof Element ? event.target : null;
    return { defaultPrevented: event.defaultPrevented, cancelable: event.cancelable,
      modifiers: { ctrl: event.ctrlKey, meta: event.metaKey, alt: event.altKey, shift: event.shiftKey },
      eventTarget: target ? { tag: target.tagName, id: target.id, role: target.getAttribute("role"),
        diagnostic: !!target.closest('[data-app-tour-debug]') } : null };
  }
  function canHandle(direction: number) {
    if (!enabled()) return false;
    prepare();
    return phase === "entering" || phase === "active" || inside() || inward(direction) && (visibleHalf() || inside());
  }
  function wheelEvent(event: WheelEvent) {
    const now = performance.now(), pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1);
    log("wheel", { ...inputContext(event), deltaY: event.deltaY, deltaMode: event.deltaMode, direction: Math.sign(pixels) });
    const ignore = (reason: string) => log("input-ignored", { input: "wheel", reason });
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) { ignore("native-modifier-or-horizontal"); return; }
    const excluded = exclusion(event.target);
    if (excluded) { ignore(excluded); return; }
    const fresh = now - wheel.time >= WHEEL_QUIET_MS && now - wheel.changed >= WHEEL_TRANSITION_MS;
    const eligible = canHandle(Math.sign(pixels));
    if (fresh || eligible && !wheel.owned) { wheel.distance = 0; wheel.consumed = false; wheel.owned = eligible; }
    wheel.time = now;
    if (!eligible || !wheel.owned) { ignore("not-ready"); return; }
    if (wheel.consumed || phase === "entering") { wheel.consumed = true; if (event.cancelable) event.preventDefault(); log("input-consumed", { input: "wheel", reason: "owned-gesture-tail" }); return; }
    wheel.distance += pixels;
    if (Math.abs(wheel.distance) < WHEEL_INTENT_PX) { if (event.cancelable) event.preventDefault(); ignore("below-existing-intent-threshold"); return; }
    nativeTarget = null;
    const handled = move(Math.sign(wheel.distance));
    if (handled) {
      wheel.owned = true; wheel.consumed = true; wheel.changed = now;
      if (event.cancelable) event.preventDefault();
      log("input-accepted", { input: "wheel", cancelable: event.cancelable });
    } else {
      wheel.owned = false;
      if (event.cancelable) { event.preventDefault(); window.scrollBy({ top: pixels, behavior: "instant" }); }
      log("input-released", { input: "wheel", reason: "outward-or-native" });
    }
  }
  function keyDown(event: KeyboardEvent) {
    const direction = ["ArrowDown", "PageDown", " "].includes(event.key) ? 1 : ["ArrowUp", "PageUp"].includes(event.key) ? -1 : 0;
    log("keydown", { ...inputContext(event), key: event.key, repeat: event.repeat, direction });
    const excluded = exclusion(event.target, event.key === " ", true);
    const ignored = !direction ? "unhandled-key" : event.defaultPrevented ? "already-prevented"
      : event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ? "native-modifier" : excluded;
    if (ignored) { log("input-ignored", { input: "key", reason: ignored }); return; }
    // A fresh physical keydown is authoritative even if a keyup was lost.
    // Only automatic repeats share the previous press's navigation lock.
    if (!event.repeat) keys.delete(event.key);
    pressedKeys.add(event.key);
    if (keys.has(event.key)) { event.preventDefault(); log("input-consumed", { input: "key", reason: "held-owned-key" }); return; }
    if (event.repeat && phase === "active" && physicalReady()) {
      keys.add(event.key); event.preventDefault(); log("input-consumed", { input: "key", reason: "held-key-adopted" }); return;
    }
    // Page keys and Space retain native scrolling after entry, as before.
    // A key adopted during entry remains owned through keyup above.
    if (phase === "active" && physicalReady() && !event.key.startsWith("Arrow")) {
      log("input-ignored", { input: "key", reason: "native-page-key" }); return;
    }
    if (!canHandle(direction)) { log("input-ignored", { input: "key", reason: "not-ready" }); return; }
    nativeTarget = null;
    if (move(direction, event.target instanceof HTMLElement && event.target.matches('[data-tour-tab]'))) {
      keys.add(event.key); event.preventDefault(); log("input-accepted", { input: "key", adoptedRepeat: event.repeat });
    } else log("input-released", { input: "key", reason: "outward" });
  }
  function keyUp(event: KeyboardEvent) { keys.delete(event.key); pressedKeys.delete(event.key); log("keyup", { key: event.key }); }
  function scrollEnd() {
    if (nativeTarget !== null) { nativeTarget = null; synchronize("scrollend"); }
  }
  function connect() {
    disposed = false;
    const disconnectNavigation = navigation.connect();
    previousY = window.scrollY; const currentConnection = ++connection; synchronize("connect");
    if (process.env.NODE_ENV !== "production" && new URLSearchParams(location.search).get("appTourDebug") === "1") {
      void import("./desktop-diagnostics").then(module => { if (!disposed && connection === currentConnection) { diagnostics?.dispose(); diagnostics = module.createDesktopDiagnostics(snapshot); log("connected"); } });
    }
    return () => { disconnectNavigation(); root()?.removeAttribute("data-section-navigation"); disposed = true; connection++; stopMotion(true); animation?.cancel(); diagnostics?.dispose(); diagnostics = null; resetInput(); slot()?.style.removeProperty("transform"); initialized = false; phase = "inactive"; };
  }
  return { connect, synchronize, updateGeometry, resetForMobile, select, move, wheel: wheelEvent, keyDown, keyUp,
    resetInput, scrollEnd, coordinateImmersion, snapshot, isNavigating: navigation.isActive, cancelNavigation: navigation.cancel };
}
export type DesktopController = ReturnType<typeof createDesktopController>;
