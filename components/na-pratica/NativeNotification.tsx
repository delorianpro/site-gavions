import type { CSSProperties } from "react";
import { BrandImage } from "@/components/ui/BrandImage";
import styles from "./NarrativePhone.module.css";

/** One approved notification design, shared by the handset and its cinematic
 * container transform. The enlarged view changes only its outer geometry. */
export function NativeNotification({ style, expanded = false }: { style?: CSSProperties; expanded?: boolean }) {
  return <div className={styles.notification} data-native-notification={expanded ? undefined : ""} data-focused-notification={expanded ? "" : undefined} style={style}>
    <span className={styles.notificationBrand}><BrandImage variant="icon" alt="" /></span>
    <span><span className={styles.nativeLabel}>GAVIONS · AGORA</span><strong>Pessoa detectada na Entrada principal</strong><span className={styles.nativeBody}>Galpão Central · toque para ver o vídeo</span></span>
  </div>;
}
