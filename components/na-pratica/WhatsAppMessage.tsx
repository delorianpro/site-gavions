import Image from "next/image";
import type { CSSProperties, ReactNode } from "react";
import { media } from "@/lib/na-pratica/timeline";
import styles from "./NarrativePhone.module.css";

/** The handset and its container transform share the exact message and action. */
export function WhatsAppMessage({ expanded = false, style, onOpen, actionStyle, target, pressed, children }: {
  expanded?: boolean;
  style?: CSSProperties;
  onOpen?: () => void;
  actionStyle?: CSSProperties;
  target?: boolean;
  pressed?: boolean;
  children?: ReactNode;
}) {
  return <div className={styles.message} data-whatsapp-message={expanded ? undefined : ""} data-focused-whatsapp={expanded ? "" : undefined} style={style}>
    {expanded ? <Image className={styles.messageImage} src={media.photo} width={1280} height={720} unoptimized loading="eager" alt="" /> : <div className={styles.messagePhotoSpace} />}
    <div className={styles.messageText}>
      <strong>🚨 ALERTA DE DETECÇÃO 🚨</strong>
      <p>A Gavions detectou pessoa no Galpão Central.</p>
      <p><span>📹 <strong>Câmera:</strong> Entrada principal</span><br /><span>⏰ <strong>Horário:</strong> 02:14</span></p>
      <p>🔗 <strong>Painel:</strong> <button type="button" onClick={onOpen} title="Abre somente o player desta demonstração" data-demo-occurrence-link={expanded ? undefined : ""} style={actionStyle} data-demo-target={target} data-demo-pressed={pressed} tabIndex={expanded ? -1 : undefined}>Acessar ocorrência{children}</button></p>
      <time>02:14</time>
    </div>
  </div>;
}
