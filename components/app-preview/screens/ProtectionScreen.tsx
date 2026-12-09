import { AppNavigation } from "@/components/app-preview/AppNavigation";
import { AppPropertyHeader } from "@/components/app-preview/AppPropertyHeader";
import { tourDemo as demo } from "@/components/app-preview/tourDemo";
import { Icon } from "@/components/icons/Icon";
import chrome from "@/components/app-preview/AppChrome.module.css";
import styles from "@/components/app-preview/AppWidgets.module.css";

export function ProtectionScreen() {
  return <div className={chrome.app}>
    <AppPropertyHeader />
    <div className={`${chrome.appBody} ${styles.protectionBody}`}>
      <p className={styles.segTitle}>Controle da proteção<Icon name="clock" /></p>
      <div className={styles.seg}>
        <span className={styles.on}><Icon name="zap" />Automático</span><span><Icon name="hand" />Manual</span>
      </div>
      <div className={styles.hcard}>
        <div className={styles.hcardRow}><span className={styles.hstate}>Protegendo</span></div>
        <span className={styles.emblem}><Icon name="shield" /></span>
        <p className={styles.hbig}>Protegendo <strong>{demo.protectedAreas} áreas</strong></p>
        <p className={styles.hsmall}>Proteção automática pelo turno Noturno.<br />Entrada lateral retorna às 18:00.</p>
        <div className={styles.slider}>
          <span className={styles.knob}><Icon name="chevron-r" /></span>Deslize para desligar
        </div>
        <p className={styles.nbTitle}>Próximos comportamentos</p>
        <div className={styles.nb}>
          <span className={styles.nbT}><b>06:00</b>hoje</span>
          <span className={styles.nbA}><span className={`${styles.mini} ${styles.off}`}><Icon name="shield-off" /></span>Pausa Frente e Fundos</span>
        </div>
        <div className={styles.nb}>
          <span className={styles.nbT}><b>18:00</b>hoje</span>
          <span className={styles.nbA}><span className={`${styles.mini} ${styles.ok}`}><Icon name="shield" /></span>Retoma todas as áreas</span>
        </div>
      </div>
      <div className={styles.protectionStats}>
        <div><span>Cobertura dos turnos</span><b>{demo.coverage}</b><small>{demo.coverageDetail}</small></div>
        <div><span>Proteção neste mês</span><b>{demo.hoursMonth} h</b><small>Vigilância ativa acumulada</small></div>
      </div>
      <ul className={styles.links}>
        <li><span className={styles.lic}><Icon name="person" /></span>Tipos de detecção<Icon name="chevron-r" className={styles.chev} /></li>
        <li><span className={styles.lic}><Icon name="clock" /></span>Horários de proteção<Icon name="chevron-r" className={styles.chev} /></li>
        <li><span className={styles.lic}><Icon name="flag" /></span>Datas especiais<Icon name="chevron-r" className={styles.chev} /></li>
        <li><span className={styles.lic}><Icon name="bulb" /></span>Dispositivos<Icon name="chevron-r" className={styles.chev} /></li>
      </ul>
    </div>
    <AppNavigation active={3} />
  </div>;
}
