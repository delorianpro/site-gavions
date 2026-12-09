import { AppNavigation } from "@/components/app-preview/AppNavigation";
import { AppPropertyHeader } from "@/components/app-preview/AppPropertyHeader";
import { TourCameraStill } from "@/components/app-preview/TourCameraStill";
import { tourDemo as demo } from "@/components/app-preview/tourDemo";
import { Icon } from "@/components/icons/Icon";
import chrome from "@/components/app-preview/AppChrome.module.css";
import styles from "@/components/app-preview/AppWidgets.module.css";

export function CamerasScreen() {
  return <div className={chrome.app}>
    <AppPropertyHeader />
    <div className={chrome.appBody}>
      <div className={styles.camsHead}>
        <span><b>{demo.protectedAreas} de {demo.areas}</b> áreas protegidas</span>
        <span className={styles.camsTools} role="img" aria-label="Visualização em grade">
          <span><svg className={styles.listIcon} viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1" /></svg></span>
          <span className={styles.selected}><Icon name="grid" /></span><svg className={styles.listIcon} viewBox="0 0 24 24" aria-hidden="true"><path d="m9 3-1 3-3 1-2 3 2 2-1 3 3 2 2-1 3 1 2-2 3 1 2-3-1-2 1-3-3-1-1-3-3 1Z" /><circle cx="12" cy="12" r="3" /></svg>
        </span>
      </div>
      <div className={styles.camGrid}>
        {demo.camerasList.map((camera, index) => <figure key={camera.area} className={`${styles.ccard} ${camera.protected ? styles.protected : ""}`}>
          <div className={styles.cameraPreview} data-camera=""><TourCameraStill view={camera.view} /></div>
          <figcaption>
            <span><b>{camera.area}</b><small>{camera.protected ? `Cam ${index + 1} · Noturno` : "Retorna às 18:00"}</small></span>
            <span className={`${styles.sw} ${camera.protected ? styles.on : ""}`} aria-hidden="true">
              <span className={styles.switchThumb}><Icon name={camera.protected ? "shield" : "shield-off"} /></span>
            </span>
          </figcaption>
          <span className={`${styles.pb} ${camera.protected ? styles.ok : styles.off}`}>{camera.protected ? "Protegendo" : "Sem proteção"}</span>
        </figure>)}
      </div>
    </div>
    <AppNavigation active={1} />
  </div>;
}
