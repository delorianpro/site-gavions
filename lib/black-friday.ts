export const blackFridayCampaign = {
  // Encerramento oficial em ISO 8601, com o fuso de Brasília: AAAA-MM-DDTHH:mm:ss-03:00.
  // O início é derivado 240 horas antes: 25/11/2026 às 17h, também em Brasília.
  endsAt: "2026-12-05T17:00:00-03:00",
  durationHours: 240,
};

export function getBlackFridayRemainingSeconds(
  now: number,
  endsAt = blackFridayCampaign.endsAt,
): number {
  const deadline = Date.parse(endsAt);
  if (!Number.isFinite(deadline)) return 0;

  return Math.max(
    0,
    Math.min(blackFridayCampaign.durationHours * 3600, Math.ceil((deadline - now) / 1000)),
  );
}

export function formatBlackFridayCountdown(remainingSeconds: number) {
  const isDays = remainingSeconds > 48 * 3600;
  if (isDays) {
    const days = Math.ceil(remainingSeconds / 86400);
    return {
      time: `${String(days).padStart(2, "0")} DIAS`,
      label: `${days} dias restantes`,
      isDays,
    };
  }

  const hours = Math.floor(remainingSeconds / 3600);
  const minutes = Math.floor((remainingSeconds % 3600) / 60);
  const seconds = remainingSeconds % 60;

  return {
    time: `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`,
    label: `${hours} horas, ${minutes} minutos e ${seconds} segundos`,
    isDays,
  };
}

// As duas apresentações compartilham um único relógio; somente os contadores renderizam por segundo.
const listeners = new Set<() => void>();
let remainingSeconds: number | null = null;
let interval: number | undefined;

function stopClock() {
  window.clearInterval(interval);
  interval = undefined;
  document.removeEventListener("visibilitychange", updateRemainingSeconds);
}

function updateRemainingSeconds() {
  const next = getBlackFridayRemainingSeconds(Date.now());
  if (next !== remainingSeconds) {
    remainingSeconds = next;
    listeners.forEach(listener => listener());
  }
  if (next === 0) stopClock();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    updateRemainingSeconds();
    if (remainingSeconds !== null && remainingSeconds > 0) {
      interval = window.setInterval(updateRemainingSeconds, 1000);
      document.addEventListener("visibilitychange", updateRemainingSeconds);
    }
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) stopClock();
  };
}

const getSnapshot = () => remainingSeconds;
// Mesmo conteúdo no HTML e na primeira renderização do cliente, sem depender do horário do build.
const getServerSnapshot = () => null;

export const blackFridayClock = { subscribe, getSnapshot, getServerSnapshot };

// A campanha inteira só aparece após confirmar o prazo no navegador, inclusive com HTML em cache.
// O snapshot booleano evita renderizar as artes novamente a cada segundo do contador.
export const blackFridayVisibility = {
  subscribe,
  getSnapshot: () => remainingSeconds !== null && remainingSeconds > 0,
  getServerSnapshot: () => false,
};
