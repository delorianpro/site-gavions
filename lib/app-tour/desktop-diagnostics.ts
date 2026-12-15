/** Loaded only by the development-only appTourDebug query in the controller. */
export function createDesktopDiagnostics(snapshot: () => unknown) {
  const records: Record<string, unknown>[] = [];
  const panel = document.createElement("aside");
  panel.dataset.appTourDebug = "";
  panel.setAttribute("aria-label", "Diagnóstico de desenvolvimento da apresentação O app");
  panel.style.cssText = "position:fixed;z-index:2147483647;left:12px;bottom:12px;width:min(350px,calc(100vw - 24px));padding:12px;border:1px solid #5e6862;border-radius:10px;background:#141817;color:#fff;font:12px/1.5 monospace;box-shadow:0 6px 24px #0009";
  const title = document.createElement("strong"); title.textContent = "O app — diagnóstico (somente dev)";
  const status = document.createElement("pre"); status.style.cssText = "white-space:pre-wrap;margin:8px 0;font:inherit";
  const controls = document.createElement("div"); controls.style.cssText = "display:flex;gap:8px";
  function button(label: string, action: () => void) {
    const b = document.createElement("button"); b.type = "button"; b.textContent = label;
    b.style.cssText = "padding:8px 12px;min-height:36px;border:1px solid #69786d;border-radius:6px;background:#29312d;color:#fff;cursor:pointer;font:inherit";
    b.addEventListener("click", action); controls.append(b);
  }
  const data = () => ({ schema: 1, url: location.origin + location.pathname, userAgent: navigator.userAgent,
    capturedAt: new Date().toISOString(), current: snapshot(), events: records });
  function download() {
    const blob = new Blob([JSON.stringify(data(), null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob), link = document.createElement("a");
    link.href = url; link.download = `gavions-app-diagnostico-${Date.now()}.json`; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  button("Baixar JSON", download);
  button("Limpar", () => { records.length = 0; render(); });
  function render() {
    const s = snapshot() as { phase: string; index: number; reason: string; scale: number; expectedScale?: number;
      phone?: { height: number; y: number }; expectedPhoneTop: number | null; physicalReady: boolean; y: number };
    status.textContent = `Estado: ${s.phase} · etapa ${s.index + 1}\nEscala: ${s.scale.toFixed(3)} / ${s.expectedScale?.toFixed(3) ?? "—"}\nCelular: ${s.phone?.height.toFixed(1) ?? "—"} px · página ${s.y.toFixed(1)}\nTopo: ${s.phone?.y.toFixed(1) ?? "—"} / ${s.expectedPhoneTop?.toFixed(1) ?? "—"} px\nEnquadramento: ${s.physicalReady ? "pronto" : "pendente"}\nMotivo: ${records.at(-1)?.reason ?? s.reason}\nRegistros: ${records.length}`;
  }
  panel.append(title, status, controls); document.body.append(panel); render();
  const api = { snapshot: data, download, clear: () => { records.length = 0; render(); } };
  const target = window as typeof window & { __gavionsAppTourDebug?: typeof api };
  target.__gavionsAppTourDebug = api;
  return {
    record(type: string, detail: Record<string, unknown>) {
      records.push({ timestamp: performance.now(), type, ...detail });
      if (records.length > 5000) records.splice(0, records.length - 5000);
      render();
    },
    dispose() { panel.remove(); if (target.__gavionsAppTourDebug === api) delete target.__gavionsAppTourDebug; },
  };
}
