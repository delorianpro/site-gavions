// America/Sao_Paulo: UTC−03:00 nestas datas. Intervalos [início, fim).
// Manter o mesmo instante no encerramento do Natal e no início do Ano Novo.
export const holidayRibbons = [
  {
    id: "christmas",
    startsAt: "2026-12-21T00:00:00-03:00",
    endsAt: "2026-12-31T00:00:00-03:00",
    src: "/ribbons/badge-feliz-natal.webp",
    width: 887,
    height: 1774,
    mobile: {
      src: "/ribbons/faixa-mobile-natal.webp",
      width: 2169,
      height: 252,
    },
    alt: "Feliz Natal!",
  },
  {
    id: "new-year",
    startsAt: "2026-12-31T00:00:00-03:00",
    endsAt: "2027-01-07T00:00:00-03:00",
    src: "/ribbons/badge-feliz-ano-novo.webp",
    width: 887,
    height: 1774,
    mobile: {
      src: "/ribbons/faixa-mobile-ano-novo.webp",
      width: 2104,
      height: 228,
    },
    alt: "Feliz Ano Novo!",
  },
] as const;

export function getHolidayRibbon(now: number) {
  return holidayRibbons.find(
    ribbon => now >= Date.parse(ribbon.startsAt) && now < Date.parse(ribbon.endsAt),
  ) ?? null;
}

export function getNextHolidayBoundary(now: number) {
  return holidayRibbons
    .flatMap(ribbon => [Date.parse(ribbon.startsAt), Date.parse(ribbon.endsAt)])
    .filter(boundary => boundary > now)
    .sort((a, b) => a - b)[0] ?? null;
}
