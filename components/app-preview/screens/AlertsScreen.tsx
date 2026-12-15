import { AppNavigation } from "@/components/app-preview/AppNavigation";
import { AppPropertyHeader } from "@/components/app-preview/AppPropertyHeader";
import { TourCameraStill } from "@/components/app-preview/TourCameraStill";
import { tourDemo as demo } from "@/components/app-preview/tourDemo";
import { Icon } from "@/components/icons/Icon";
import chrome from "@/components/app-preview/AppChrome.module.css";
import styles from "@/components/app-preview/AppWidgets.module.css";

const alerts = [
  { area: "Frente", view: "event", when: "Hoje, 02:14", elapsed: "há 2 min", camera: 1, type: "person", title: "Pessoa detectada", pending: true },
  { area: "Carga e descarga", view: "event", when: "Hoje, 01:58", elapsed: "há 18 min", camera: 3, type: "person", title: "Pessoa detectada", pending: true },
  { area: "Estacionamento", view: "parking", when: "Ontem, 23:47", elapsed: "há 2 h", camera: 2, type: "car", title: "Veículo detectado", pending: false },
] as const;

export function AlertsScreen() {
  return <div className={chrome.app}>
    <AppPropertyHeader />
    <div className={chrome.appBody}>
      <div className={styles.chips}>
        <span className={`${styles.chip} ${styles.on}`}>Todos</span>
        <span className={styles.chip}><i>{demo.pendingAlerts}</i>Pendentes</span>
        <span className={styles.chip}>Pessoas</span><span className={styles.chip}>Veículos</span>
      </div>
      <div className={styles.cameraFilter}>
        <Icon name="video" /><span><small>Filtrar por câmera</small><b>Todas as câmeras</b></span><Icon name="chevron" />
      </div>
      <div className={styles.rlist}>
        {alerts.map(alert => <figure className={styles.rcard} key={alert.area}>
          <TourCameraStill view={alert.view} />
          <figcaption>
            <span className={styles.rtop}>
              <span className={styles.oic} aria-hidden="true"><Icon name={alert.type} /></span>
              <span className={`${styles.rb} ${alert.pending ? styles.pend : styles.done}`}><Icon name={alert.pending ? "clock" : "check"} />{alert.pending ? "Pendente" : "Revisado"}</span>
            </span>
            <b>{alert.title}</b>
            <small>{alert.area} · {alert.when}</small>
            <small className={styles.alertMeta}><span>{alert.elapsed}</span><span>Cam {alert.camera}</span></small>
          </figcaption>
        </figure>)}
      </div>
    </div>
    <AppNavigation active={2} />
  </div>;
}
