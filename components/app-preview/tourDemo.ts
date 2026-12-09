// Fictional, shared display data. No state, services or application behavior.
export const tourDemo = {
  property: "Galpão Central", protectedAreas: 5, areas: 6, cameras: 6,
  alertsWeek: 14, pendingAlerts: 2, hoursMonth: 128, analyses: "23,5 M",
  coverage: "56%", coverageDetail: "47 h de 84 h por semana",
  camerasList: [
    { area: "Frente", view: "front", protected: true },
    { area: "Estacionamento", view: "parking", protected: true },
    { area: "Carga e descarga", view: "loading", protected: true },
    { area: "Entrada lateral", view: "side", protected: false },
    { area: "Fundos", view: "rear", protected: true },
    { area: "Entrada principal", view: "entrance", protected: true },
  ],
  properties: [
    { name: "Galpão Central", icon: "warehouse", cameras: 6, alerts: 14, pending: 2, hours: 128, protected: true, selected: true },
    { name: "Loja Centro", icon: "store", cameras: 5, alerts: 7, pending: 0, hours: 164, protected: true, selected: false },
    { name: "Unidade Batel", icon: "building", cameras: 6, alerts: 2, pending: 2, hours: 120, protected: false, selected: false },
  ],
} as const;
