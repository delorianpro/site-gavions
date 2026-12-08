import { Icon } from "@/components/icons/Icon";
import { AppTourControl } from "./AppTourNavigation";
import styles from "@/components/app-preview/AppChrome.module.css";

export function AppPropertiesHeader() {
  return (
    <div className={styles.appTop}>
      <div className={styles.appSelector}>
        <AppTourControl target="inicio" label="Voltar ao início do app" className={`${styles.mapBtn} ${styles.back}`}><Icon name="back" /></AppTourControl>
        <span className={styles.prop}>Todos os imóveis</span>
      </div>
    </div>
  );
}
