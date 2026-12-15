import { BrandImage } from "@/components/ui/BrandImage";
import { Icon } from "@/components/icons/Icon";
import { AppAvatar } from "./AppAvatar";
import styles from "./AppChrome.module.css";

/** Presentational chrome only; account and system indicators have no actions. */
export function AppBrand() {
  return <>
    <div className={styles.statusBar} aria-hidden="true">
      <span>02:16</span>
      <span className={styles.statusIcons}><Icon name="signal" /><span>5G</span>
        <svg viewBox="0 0 28 16" className={styles.battery}><rect x="1" y="2" width="23" height="12" rx="3" /><path d="M27 6v4" /><rect x="4" y="5" width="16" height="6" rx="1" fill="currentColor" stroke="none" /></svg>
      </span>
    </div>
    <div className={styles.appBrand}>
      <span className={styles.brandLockup}><Icon name="back" /><BrandImage variant="name" alt="Gavions" /></span>
      <AppAvatar />
    </div>
  </>;
}

export function AppLocationPin() {
  return <svg className={styles.locationPin} viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0Z" /><circle cx="12" cy="10" r="3" /></svg>;
}
