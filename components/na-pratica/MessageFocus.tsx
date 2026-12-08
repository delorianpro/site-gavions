"use client";

import Image from "next/image";
import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { NarrativeSnapshot } from "@/lib/na-pratica/controller";
import { messageFocusAt } from "@/lib/na-pratica/focus";
import { media } from "@/lib/na-pratica/timeline";
import { NativeNotification } from "./NativeNotification";
import styles from "./MessageFocus.module.css";

type Geometry = { x: number; y: number; width: number; height: number; targetX: number; targetY: number; targetWidth: number; targetHeight: number; layoutWidth: number; radius: number };
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;

export function MessageFocus({ state, stage, fullscreen }: { state: NarrativeSnapshot; stage: RefObject<HTMLDivElement | null>; fullscreen: boolean }) {
  const pose=state.loading||fullscreen?null:messageFocusAt(state.time,state.reduced,state.scene);
  const kind=pose?.kind;
  const [geometry,setGeometry]=useState<Geometry|null>(null);
  const target=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    const root=stage.current,node=target.current;
    if(!root||!kind||!node)return;
    const source=root.querySelector<HTMLElement>(kind==="notification"?'[data-native-notification]':'[data-whatsapp-photo]');
    const phone=root.querySelector<HTMLElement>('[data-narrative-phone] [data-phone]');
    if(!source||!phone)return;
    const measure=()=>{
      const r=root.getBoundingClientRect(),origin=source.getBoundingClientRect(),p=phone.getBoundingClientRect();
      const w=root.clientWidth,h=root.clientHeight,portrait=h>w,short=!portrait&&h<340;
      const x=portrait?16:p.right-r.left-root.clientLeft+(short?24:48);
      const availableWidth=Math.max(80,w-x-(portrait?16:24));
      const maxHeight=Math.max(60,h-88);
      const layoutWidth=kind==="notification"?Math.min(520,availableWidth):Math.min(662,availableWidth,maxHeight*16/9);
      if(kind==="notification")node.style.width=`${layoutWidth}px`;
      const naturalHeight=kind==="notification"?node.offsetHeight:layoutWidth*9/16;
      const fit=Math.min(1,maxHeight/naturalHeight);
      const targetWidth=layoutWidth*fit,targetHeight=naturalHeight*fit;
      const targetY=Math.max(12,(h-56-targetHeight)/2);
      const next={x:origin.left-r.left-root.clientLeft,y:origin.top-r.top-root.clientTop,width:origin.width,height:origin.height,targetX:x+(availableWidth-targetWidth)/2,targetY,targetWidth,targetHeight,layoutWidth,radius:kind==="notification"?20:8};
      setGeometry(old=>old&&Object.keys(next).every(k=>Math.abs(old[k as keyof Geometry]-next[k as keyof Geometry])<.1)?old:next);
    };
    measure();
    const resize=new ResizeObserver(measure);resize.observe(root);resize.observe(source);
    return()=>resize.disconnect();
  },[kind,stage,state.sceneVersion]);

  if(!pose)return null;
  const p=pose.progress,g=geometry;
  const width=g?mix(g.width,g.targetWidth,p):0,height=g?mix(g.height,g.targetHeight,p):0;
  return <div className={styles.focus} data-message-focus={pose.kind} data-focus-progress={p.toFixed(4)} aria-hidden="true" style={{left:g?mix(g.x,g.targetX,p):0,top:g?mix(g.y,g.targetY,p):0,width,height,opacity:g?1:0,borderRadius:g?mix(g.radius*(g.width/g.targetWidth),g.radius,p):0}}>
    {pose.kind==="notification"?<div ref={target} className={styles.native} style={{width:g?.layoutWidth??320,transform:g?`scale(${width/g.layoutWidth})`:'none',opacity:pose.content}}><NativeNotification expanded style={{margin:0,width:'100%'}} /></div>:<div ref={target} className={styles.photo}>
      <Image src={media.photo} width={1280} height={720} unoptimized loading="eager" alt="" />
      <span style={{opacity:pose.content}}>Empresa Modelo · Entrada principal · 02:14</span>
    </div>}
  </div>;
}
