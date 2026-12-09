import Image from "next/image";
import styles from "./AppWidgets.module.css";

type View = "front" | "parking" | "loading" | "side" | "rear" | "entrance" | "event";
const views: Record<View, { file: string; position: string }> = {
  front: { file: "empresa-protegida", position: "50% 50%" },
  parking: { file: "empresa-alerta-encerrado", position: "80% 80%" },
  loading: { file: "empresa-alerta-encerrado", position: "70% 50%" },
  side: { file: "empresa-protegida", position: "0% 50%" },
  rear: { file: "empresa-protegida", position: "100% 50%" },
  entrance: { file: "empresa-alerta-encerrado", position: "20% 50%" },
  event: { file: "ocorrencia-0214", position: "50% 50%" },
};

// Reuse the site's authorized demonstration media, never customer recordings.
export function TourCameraStill({ view = "front" }: { view?: View }) {
  const { file, position } = views[view];
  return <Image className={styles.cameraImage} src={`/assets/na-pratica/derived/${file}.webp`}
    alt="" width={file === "ocorrencia-0214" ? 1280 : 1279} height={720} unoptimized loading="eager" sizes="(max-width: 699px) 100vw, 500px"
    style={{ objectPosition: position }} />;
}
