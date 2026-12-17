import { getHolidayRibbon, getNextHolidayBoundary } from "./holiday-ribbons";

const listeners = new Set<() => void>();
let current: ReturnType<typeof getHolidayRibbon> = null;
let timer: number | undefined;
let previewOffset = 0;

function update() {
  window.clearTimeout(timer);
  timer = undefined;
  const now = Date.now() + previewOffset;
  const next = getHolidayRibbon(now);
  if (next !== current) {
    current = next;
    listeners.forEach(listener => listener());
  }

  const boundary = getNextHolidayBoundary(now);
  if (boundary !== null) {
    // Despertar no instante exato da troca. O limite também cobre correções do relógio
    // e evita o overflow de setTimeout em visitas muito anteriores às comemorações.
    timer = window.setTimeout(update, Math.min(boundary - now, 60_000));
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    previewOffset = 0;
    if (process.env.NODE_ENV === "development") {
      // Prévia local com relógio que continua avançando; nunca aceita datas sem fuso.
      const value = new URLSearchParams(window.location.search).get("holidayAt");
      if (value && /T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) {
        const preview = Date.parse(value);
        if (Number.isFinite(preview)) previewOffset = preview - Date.now();
      }
    }
    update();
    document.addEventListener("visibilitychange", update);
    window.addEventListener("focus", update);
    window.addEventListener("pageshow", update);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      window.clearTimeout(timer);
      timer = undefined;
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("focus", update);
      window.removeEventListener("pageshow", update);
      current = null;
    }
  };
}

// HTML estático e primeira renderização iguais. A arte só é montada depois de
// confirmar o período no navegador; nenhuma imagem inativa é solicitada/precarregada.
export const holidayRibbonClock = {
  subscribe,
  getSnapshot: () => current,
  getServerSnapshot: () => null,
};
