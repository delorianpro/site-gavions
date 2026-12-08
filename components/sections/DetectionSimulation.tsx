import localFont from "next/font/local";
import shared from "@/components/ui/Primitives.module.css";
import styles from "./DetectionSimulation.module.css";
import { SimulationPlayer } from "./SimulationPlayer";

// Scoped here: the existing Hero, tour and other sections keep their typography.
const oxanium = localFont({ src: "../../public/assets/fonts/oxanium-variable.ttf", variable: "--practice-title", weight: "400 800", display: "swap" });
const manrope = localFont({ src: "../../public/assets/fonts/manrope-variable.ttf", variable: "--practice-body", weight: "200 800", display: "swap" });

export function DetectionSimulation() {
  return (
    <section className={`${shared.section} ${styles.section} ${oxanium.variable} ${manrope.variable}`} id="simulacao" aria-labelledby="practice-title">
      <div className={shared.wrap}>
        <header className={styles.heading}>
          <p className={shared.eyebrow}>Na prática</p>
          <h2 id="practice-title">02:14 da madrugada. Alguém tenta invadir sua empresa.</h2>
        </header>
        <SimulationPlayer />
      </div>
    </section>
  );
}
