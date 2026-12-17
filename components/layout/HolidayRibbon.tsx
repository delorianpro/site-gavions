"use client";

import { getImageProps } from "next/image";
import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { holidayRibbonClock } from "@/lib/holiday-ribbon-clock";
import styles from "./HolidayRibbon.module.css";

export function HolidayBadge() {
  const bannerRef = useRef<HTMLDivElement>(null);
  const ribbon = useSyncExternalStore(
    holidayRibbonClock.subscribe,
    holidayRibbonClock.getSnapshot,
    holidayRibbonClock.getServerSnapshot,
  );

  useLayoutEffect(() => {
    const banner = bannerRef.current;
    const hero = document.getElementById("topo");
    if (!ribbon || !banner || !hero) return;

    const mobile = window.matchMedia("(width < 640px)");
    const reset = () => {
      hero.removeAttribute("data-holiday-background");
      hero.style.removeProperty("--holiday-hero-background-extension");
    };
    const measure = () => {
      if (!mobile.matches) {
        reset();
        return;
      }
      // A diferença entre as caixas independe da rolagem e inclui as medidas
      // reais da faixa e do header. Nenhuma compensação fixa entra no layout.
      const extension = hero.getBoundingClientRect().top - banner.getBoundingClientRect().top;
      hero.style.setProperty("--holiday-hero-background-extension", `${Math.max(0, extension)}px`);
      hero.setAttribute("data-holiday-background", "");
    };
    const observer = new ResizeObserver(measure);
    observer.observe(banner);
    observer.observe(hero);
    const header = document.querySelector("[data-header]");
    if (header) observer.observe(header);
    mobile.addEventListener("change", measure);
    measure();

    return () => {
      observer.disconnect();
      mobile.removeEventListener("change", measure);
      reset();
    };
  }, [ribbon]);

  if (!ribbon) return null;

  const { props: imageProps } = getImageProps({
    src: ribbon.src,
    width: ribbon.width,
    height: ribbon.height,
    alt: ribbon.alt,
    unoptimized: true,
    loading: "eager",
  });

  const mobileClass = ribbon.id === "christmas"
    ? styles.christmasMobileBanner
    : styles.newYearMobileBanner;

  // Montado antes do header: mobile no fluxo; desktop absoluto relativo à página.
  return (
    <div ref={bannerRef} className={`${styles.badge} ${mobileClass}`} data-holiday-ribbon={ribbon.id} data-holiday-badge={ribbon.id}>
      <picture key={ribbon.id}>
        <source
          media="(width < 640px)"
          srcSet={ribbon.mobile.src}
          width={ribbon.mobile.width}
          height={ribbon.mobile.height}
        />
        <img {...imageProps} alt={imageProps.alt} draggable={false} />
      </picture>
    </div>
  );
}

// Compatibilidade com a montagem existente; outros sites podem usar HolidayBadge.
export { HolidayBadge as HolidayRibbon };
