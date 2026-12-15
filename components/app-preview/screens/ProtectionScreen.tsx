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
        <li>
          <span className={styles.lic}>
            <svg className={styles.monitoredIcon} viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3M21 16v3a2 2 0 0 1-2 2h-3M4 12s3-5 8-5 8 5 8 5-3 5-8 5-8-5-8-5Z" /><circle cx="12" cy="12" r="2" /></svg>
          </span>
          <span className={styles.linkText}><b>Objetos monitorados</b><small>Tipos de detecção</small></span>
          <Icon name="chevron-r" className={styles.chev} />
        </li>
        <li>
          <span className={styles.lic}><Icon name="calendar" /><Icon name="clock" className={styles.scheduleClock} /></span>
          <span className={styles.linkText}><b>Turnos de proteção</b><small>Dias, horários e câmeras</small></span>
          <Icon name="chevron-r" className={styles.chev} />
        </li>
        <li>
          <span className={styles.lic}><Icon name="flag" /></span>
          <span className={styles.linkText}><b>Programações especiais</b><small>Manutenções, feriados e viagens</small></span>
          <Icon name="chevron-r" className={styles.chev} />
        </li>
        <li>
          <span className={styles.lic}><Icon name="bulb" /></span>
          <span className={styles.linkText}><b>Dispositivos</b><small>Refletores, sirenes e outros</small></span>
          <Icon name="chevron-r" className={styles.chev} />
        </li>
      </ul>
      <div className={styles.retentionStats}>
        <div><span><Icon name="video" />Gravação contínua</span><b>2 dias</b><small>Retenção das gravações</small></div>
        <div><span><Icon name="bell" />Alertas</span><b>7 dias</b><small>Retenção dos alertas</small></div>
      </div>
    </div>
    <AppNavigation active={3} />
  </div>;
}
