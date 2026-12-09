import { Icon } from "@/components/icons/Icon";
import { AppTourControl } from "./AppTourNavigation";
import { AppBrand } from "./AppBrand";
import styles from "@/components/app-preview/AppChrome.module.css";

export function AppPropertiesHeader() {
  return (
    <div className={styles.appTop}>
      <AppBrand />
      <div className={styles.appSelector}>
        <AppTourControl target="inicio" label="Voltar ao início do app" className={`${styles.mapBtn} ${styles.back}`}><Icon name="back" /></AppTourControl>
        <span className={styles.prop}>Galpão Central<Icon name="chevron" /></span>
      </div>
    </div>
  );
}
