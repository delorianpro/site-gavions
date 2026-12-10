"use client";

import { useEffect, useRef, useState } from "react";

const titles = [
  "Pessoa detectada na Entrada principal",
  "Moto detectada na Entrada principal",
  "Cachorro detectado na Entrada principal",
] as const;

export function HeroNotificationTitle({ className }: { className: string }) {
  const titleRef = useRef<HTMLParagraphElement>(null);
  const [titleIndex, setTitleIndex] = useState(0);

  useEffect(() => {
    const notification = titleRef.current?.closest<HTMLElement>("[data-push]");
    if (!notification) return;

    let frame: number;
    let wasVisible = false;
    const followAnimation = () => {
      // Read the existing CSS animation, including its reduced-motion state.
      // Advance once after the exit finishes, during the hidden idle interval.
      const visible = getComputedStyle(notification).opacity !== "0";
      if (!visible && wasVisible) {
        setTitleIndex(index => (index + 1) % titles.length);
      }
      wasVisible = visible;
      frame = requestAnimationFrame(followAnimation);
    };

    frame = requestAnimationFrame(followAnimation);
    return () => cancelAnimationFrame(frame);
  }, []);

  return <p ref={titleRef} className={className}>{titles[titleIndex]}</p>;
}
