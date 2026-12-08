"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import styles from "./SiteHeader.module.css";
import { useAppTourImmersive } from "./AppTourImmersionProvider";

function subscribe(onChange: () => void) {
  window.addEventListener("scroll", onChange, { passive: true });
  return () => window.removeEventListener("scroll", onChange);
}
const getSnapshot = () => window.scrollY > 8;
const getServerSnapshot = () => false;

export function HeaderSkipLink() {
  const immersive = useAppTourImmersive();
  return <a className={styles.skip} href="#conteudo" data-header-skip=""
    inert={immersive} aria-hidden={immersive || undefined} tabIndex={immersive ? -1 : undefined}>Pular para o conteúdo</a>;
}

export function HeaderShell({ children }: { children: ReactNode }) {
  const scrolled = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const immersive = useAppTourImmersive();
  return <header className={styles.siteHeader} data-header="" data-scrolled={scrolled ? "" : undefined}
    data-app-tour-immersive={immersive ? "" : undefined} aria-hidden={immersive || undefined} inert={immersive}>{children}</header>;
}
