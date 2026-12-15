import { AppHomeHeader } from "@/components/app-preview/AppHomeHeader";
import { AppNavigation } from "@/components/app-preview/AppNavigation";
import { TourCameraStill } from "@/components/app-preview/TourCameraStill";
import { tourDemo as demo } from "@/components/app-preview/tourDemo";
import { Icon } from "@/components/icons/Icon";
import chrome from "@/components/app-preview/AppChrome.module.css";
import styles from "@/components/app-preview/AppWidgets.module.css";

export function HomeScreen() {
  return <div className={chrome.app}>
    <AppHomeHeader />
    <div className={chrome.appBody}>
      <div className={styles.hcard}>
        <div className={styles.hcardRow}>
          <span className={styles.hstate}>Protegendo</span>
          <span className={styles.mtag}><Icon name="zap" />Automático</span>
        </div>
        <span className={styles.emblem}><Icon name="shield" /></span>
        <p className={styles.hbig}>Protegendo <strong>{demo.protectedAreas} áreas</strong><br />em {demo.property} agora</p>
        <p className={styles.activeHours}><Icon name="clock" />{demo.hoursMonth} horas de vigilância ativa este mês</p>
        <div className={styles.hstats}>
          <span><b>{demo.cameras}</b>Câmeras<br />gravando</span>
          <span><b>{demo.alertsWeek}</b>Alertas<br />em 7 dias</span>
          <span><b>{demo.analyses}</b>Análises<br />neste mês</span>
        </div>
      </div>
      <div className={styles.shortcuts}>
        <span><Icon name="bulb" />Refletores<br />desligados</span>
        <span><Icon name="video" />Câmeras</span>
        <span><Icon name="bell" />Alertas</span>
      </div>
      <div className={styles.secTitle}>Últimos alertas<span>Ver todos<Icon name="chevron-r" /></span></div>
      <div className={styles.recent}>
        <div className={styles.recentThumb}><TourCameraStill view="event" /></div>
        <span><b>Pessoa detectada</b><small>Frente · hoje, 02:14</small></span>
      </div>
      <div className={styles.secTitle}>Últimas atividades</div>
      <ul className={styles.feed}>
        <li><span className={styles.fdot}><Icon name="bell" /></span><span><b>Alerta de pessoa revisado</b><small><em className={styles.who}>Marina</em>02:16</small></span></li>
        <li><span className={styles.fdot}><Icon name="bulb" /></span><span><b>Refletores acesos</b><small><em className={`${styles.who} ${styles.auto}`}>Automático</em>02:14</small></span></li>
        <li><span className={`${styles.fdot} ${styles.ok}`}><Icon name="shield" /></span><span>Proteção ligada em <b>{demo.protectedAreas} áreas</b> pelo turno <b>Noturno</b><small><em className={`${styles.who} ${styles.auto}`}>Automático</em>18:00</small></span></li>
        <li><span className={styles.fdot}><Icon name="hand" /></span><span>Controle da proteção: <b>Manual</b><small><em className={styles.who}>Ricardo</em>17:42</small></span></li>
      </ul>
    </div>
    <AppNavigation active={0} />
  </div>;
}
