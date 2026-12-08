import { Icon } from "@/components/icons/Icon";
import { AppTourControl } from "./AppTourNavigation";
import styles from "@/components/app-preview/AppChrome.module.css";

export function AppPropertyHeader() {
  return (
    <div className={styles.appTop}>
      <div className={styles.appSelector}>
        <AppTourControl target="imoveis" label="Ver todos os imóveis" className={styles.mapBtn}><Icon name="map" /></AppTourControl>
        <AppTourControl target="imoveis" label="Trocar de imóvel: Galpão Central" className={styles.prop}>Galpão Central<Icon name="chevron" /></AppTourControl>
      </div>
    </div>
  );
}
