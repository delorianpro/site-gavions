import Image from "next/image";
import { BrandImage } from "@/components/ui/BrandImage";
import { closingContent, endingAt, media } from "@/lib/na-pratica/timeline";
import styles from "./InstitutionalEnding.module.css";

export function InstitutionalEnding({ time, reduced }: { time: number; reduced: boolean }) {
  const pose=endingAt(time,reduced);
  if(!pose)return null;
  const arrival=(opacity:number)=>({opacity,transform:reduced?'none':`translateY(${(1-opacity)*5}px) scale(${.985+opacity*.015})`,filter:reduced?'none':`blur(${(1-opacity)*2}px)`});
  return <div className={styles.ending} data-institutional-ending="" aria-hidden="true" style={{opacity:pose.backdrop}}>
    <Image className={styles.company} src={media.poster} width={1280} height={720} unoptimized loading="eager" alt="" style={{opacity:pose.company}} />
    <div className={styles.tone} />
    {!pose.signature&&<div className={styles.summary} data-ending-summary="" style={{opacity:pose.summaryOpacity}}>
      {pose.phrases.map((phrase,index)=><p key={phrase.text} className={`${styles.phrase} ${phrase.green?styles.green:''}`} data-ending-phrase={index} style={arrival(phrase.opacity)}>{phrase.text}</p>)}
    </div>}
    {pose.signature&&<div className={styles.signature} data-ending-signature="">
      <div className={styles.brand} style={arrival(pose.logo)}><BrandImage variant="icon" alt="" /><BrandImage variant="name" alt="" /></div>
      <p className={styles.promise} style={arrival(pose.promise)}>{closingContent.promise}</p>
      <p className={`${styles.reacts} ${styles.green}`} style={arrival(pose.response)}>{closingContent.response}</p>
    </div>}
  </div>;
}
