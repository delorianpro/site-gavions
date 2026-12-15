"use client";

import Image from "next/image";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Icon } from "@/components/icons/Icon";
import { track } from "@/lib/analytics";
import { NarrativeController, initialSnapshot, narrativeDuration } from "@/lib/na-pratica/controller";
import { captionAt, closingContent, endingAt, equipmentImages, media, narrativeContent, parallelAt, parallelNotice, phoneEntryTiming, phoneScene, sourceEvents, timeline } from "@/lib/na-pratica/timeline";
import { personBounds } from "@/lib/na-pratica/tracking";
import { MessageFocus } from "@/components/na-pratica/MessageFocus";
import { InstitutionalEnding } from "@/components/na-pratica/InstitutionalEnding";
import { messageFocusAt } from "@/lib/na-pratica/focus";
import { NarrativePhone } from "@/components/na-pratica/NarrativePhone";
import { mobileFramingAt, mobileMediaAt } from "@/lib/na-pratica/mobile-framing";
import { useAppTourImmersionController } from "@/components/layout/AppTourImmersionProvider";
import shared from "@/components/ui/Primitives.module.css";
import styles from "./DetectionSimulation.module.css";

const clockLabel = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds) % 60).padStart(2, "0")}`;

// Seven-segment glyphs keep the camera timestamp independent of font loading.
const clockSegments = ["M3 1h10l-2 2H5Z", "M14 2v10l-2-2V4Z", "M14 14v10l-2-2v-6Z", "M3 25h10l-2-2H5Z", "M2 14v10l2-2v-6Z", "M2 2v10l2-2V4Z", "M3 13l2-1h6l2 1-2 1H5Z"];
const clockDigits = [[0,1,2,3,4,5], [0,1,3,4,6], [1,2], [1,2,5,6]];
function CameraClock({ time, reduced }: { time: number; reduced: boolean }) {
  return <time className={styles.recordingClock} dateTime="02:14" title="Horário da ocorrência: 02:14" data-camera-clock="">
    <span className={shared.sr}>02:14</span>
    <svg viewBox="0 0 78 26" aria-hidden="true">
      {clockDigits.map((segments,index) => <g key={index} transform={`translate(${index*18+(index>1?6:0)} 0)`}>{segments.map(segment => <path key={segment} d={clockSegments[segment]} />)}</g>)}
      <g data-clock-colon="" opacity={reduced || Math.floor(time*2)%2===0 ? 1 : 0}><rect x="37" y="7" width="2" height="3" rx=".5" /><rect x="37" y="17" width="2" height="3" rx=".5" /></g>
    </svg>
  </time>;
}

function TypedPhrase({ text, visible }: { text: string; visible: number }) {
  // Keep complete words in the layout while revealing their letters. Line breaks
  // and the height of the phrase stay stable throughout the typing effect.
  return <>{Array.from(text.matchAll(/\S+|\s+/gu)).map((match,index) => {
    const word = match[0];
    const count = Math.max(0, Math.min(word.length, visible-match.index));
    return /^\s+$/u.test(word) ? word : <span className={styles.typeWord} key={index}><span>{word.slice(0,count)}</span><span className={styles.typePending}>{word.slice(count)}</span></span>;
  })}</>;
}

function cacheFrame(surface: HTMLVideoElement, frames: WeakMap<HTMLVideoElement, HTMLCanvasElement>) {
  if (surface.readyState < 2 || surface.seeking) return null;
  let frame=frames.get(surface);
  if(!frame){frame=document.createElement("canvas");frame.width=1280;frame.height=720;frames.set(surface,frame);}
  frame.getContext("2d",{alpha:false})?.drawImage(surface,0,0,1280,720);
  return frame;
}

export function SimulationPlayer() {
  const stage = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const phoneVideo = useRef<HTMLVideoElement>(null);
  const mirror = useRef<HTMLCanvasElement>(null);
  const cameraFreeze = useRef<HTMLCanvasElement>(null);
  const phoneFreeze = useRef<HTMLCanvasElement>(null);
  const frames = useRef(new WeakMap<HTMLVideoElement, HTMLCanvasElement>());
  const [fullscreenActive,setFullscreenActive] = useState(false);
  const phoneFit = useRef<HTMLDivElement>(null);
  const inspected = useRef(false);
  const controller = useRef<NarrativeController | null>(null);
  const [state, setState] = useState(initialSnapshot);
  const [ready, setReady] = useState(false);
  const [canInspect, setCanInspect] = useState(false);
  const immersion = useAppTourImmersionController("simulation");

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const mobile = matchMedia("(max-width: 767px) and (orientation: portrait)");
    let frame = 0;
    const update = () => {
      frame = 0;
      const rect = element.getBoundingClientRect();
      const header = document.querySelector<HTMLElement>("[data-header]");
      const focused = mobile.matches && !document.fullscreenElement && rect.top <= (header?.offsetHeight ?? 72) + 12 && rect.bottom >= innerHeight * .6;
      if (focused && !immersion.getSnapshot() && header?.contains(document.activeElement)) {
        element.querySelector<HTMLButtonElement>("[data-narrative-play]")?.focus({ preventScroll: true });
      }
      immersion.setActive(focused);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    document.addEventListener("fullscreenchange", schedule);
    mobile.addEventListener("change", schedule);
    update();
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      document.removeEventListener("fullscreenchange", schedule);
      mobile.removeEventListener("change", schedule);
      immersion.setActive(false);
    };
  }, [immersion]);

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const header = document.querySelector<HTMLElement>("[data-header]");
    // Measure the fixed endpoints once per viewport. The narrative clock blends
    // only the mobile presentation; neither the player nor the app is resized.
    // The phone keeps its complete 360 × 756 interface; only its outer scale changes.
    const measure = () => {
      element.style.setProperty("--player-header", `${header?.getBoundingClientRect().height ?? 72}px`);
      element.style.setProperty("--inspect-scale", `${Math.min(1, (innerWidth-32)/360, (innerHeight-72)/756)}`);
      const width = element.clientWidth, height = element.clientHeight;
      const portrait = height > width;
      const compact = portrait && height < 520;
      const short = !portrait && height < 340;
      element.dataset.layout = compact ? "compact" : portrait ? "portrait" : short ? "short" : "wide";
      const mobile = matchMedia("(max-width: 767px) and (orientation: portrait)").matches;
      element.dataset.mobileComposition = mobile ? "portrait" : "false";
      if (mobile) {
        const filmWidth = width - 24;
        const previewWidth = Math.min(height < 640 ? 136 : 184, filmWidth * .52);
        const previewHeight = previewWidth * 9 / 16;
        const phoneHeight = Math.max(120, height - 88 - 80 - previewHeight - 32);
        const scale = Math.min(1, (width - 24) / 360, phoneHeight / 756);
        const phoneX = (width - 360 * scale) / 2;
        element.style.setProperty("--mobile-film-width", `${filmWidth}px`);
        element.style.setProperty("--mobile-film-max-height", `${Math.min(filmWidth * 1.1, (height - 200) * .8)}px`);
        element.style.setProperty("--phone-scale", `${scale}`);
        element.style.setProperty("--phone-x", `${phoneX}px`);
        element.style.setProperty("--phone-y", "12px");
        element.style.setProperty("--physical-x", `${(width - previewWidth) / 2}px`);
        element.style.setProperty("--physical-y", `${12 + 756 * scale + 8}px`);
        element.style.setProperty("--physical-width", `${previewWidth}px`);
        const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
        const narrativeSize = Math.max(1.25*rem, Math.min(1.65*rem, width*.062));
        const context = document.createElement("canvas").getContext("2d");
        if (context) context.font = `600 ${narrativeSize}px ${getComputedStyle(element).getPropertyValue("--practice-title") || "sans-serif"}`;
        const words = Object.values(narrativeContent).flatMap(content => `${content.title} ${content.detail}`.split(/\s+/u));
        const copyMinimum = Math.ceil(Math.max(...words.map(word => context?.measureText(word).width ?? narrativeSize*7)) + 6);
        const copyHeightMinimum = Math.max(160, narrativeSize*1.22*5+16);
        const availableHeight = height-88-24;
        const largeWidth = Math.max(1, Math.min(filmWidth, (availableHeight-copyHeightMinimum-16)*16/9));
        const largeHeight = largeWidth*9/16;
        const pairedScale = Math.max(.01, Math.min(scale*.84, filmWidth*.46/360, (filmWidth-copyMinimum-16)/360, (availableHeight-largeHeight-16)/756));
        const topHeight = Math.max(pairedScale*756, copyHeightMinimum);
        const topY = Math.max(12, (height-88-topHeight-16-largeHeight)/2);
        element.style.setProperty("--mobile-paired-scale", `${pairedScale}`);
        element.style.setProperty("--mobile-paired-phone-y", `${topY+(topHeight-pairedScale*756)/2}px`);
        element.style.setProperty("--mobile-paired-copy-x", `${12+pairedScale*360+16}px`);
        element.style.setProperty("--mobile-paired-copy-y", `${topY}px`);
        element.style.setProperty("--mobile-paired-copy-height", `${topHeight}px`);
        element.style.setProperty("--mobile-paired-media-y", `${topY+topHeight+16}px`);
        element.style.setProperty("--mobile-paired-media-width", `${largeWidth}px`);
        element.style.setProperty("--tap-size", "28px");
        element.dataset.phoneTools = scale < .55 ? "stacked" : "row";
        return;
      }
      const controls = 56;
      const captionHeight = 200;
      const media = portrait
        ? { x: 12, y: 12, w: width-24, h: Math.max(80, height-captionHeight-controls-32) }
        : short ? { x: 16, y: 16, w: width*.38-24, h: height-controls-32 }
        : { x: 0, y: 0, w: width, h: height };
      const cameraWidth = Math.min(media.w, media.h*16/9);
      element.style.setProperty("--camera-x", `${media.x+(media.w-cameraWidth)/2}px`);
      element.style.setProperty("--camera-y", `${media.y+(media.h-cameraWidth*9/16)/2}px`);
      element.style.setProperty("--camera-width", `${cameraWidth}px`);
      const previousArea = compact
        ? { x: 12, y: 16, w: width*.45, h: height-controls-32 }
        : portrait ? media : { x: 16, y: 16, w: width*(short ? .38 : .60)-24, h: height-controls-32 };
      const previousPhoto = compact ? previousArea.w : Math.min(214, previousArea.w*.32);
      const previousScale = Math.min(1, (compact ? previousArea.w : previousArea.w-previousPhoto-20)/360, (compact ? previousArea.h-previousPhoto*9/16-12 : previousArea.h)/756);
      // Short descriptions free the lower reading band on small phones. The
      // preview can now sit beside the handset instead of below it.
      const phoneArea = compact ? { x: 6, y: 12, w: width-12, h: Math.max(80,height-controls-132) } : previousArea;
      const minimumPhoneWidth = previousScale*360*(portrait ? .9 : 1);
      const photoWidth = Math.max(1, Math.min(340, phoneArea.w*(portrait ? .65 : .55), phoneArea.w-16-minimumPhoneWidth));
      const photoHeight = photoWidth*9/16;
      const phoneWidth = phoneArea.w-photoWidth-16;
      const phoneHeight = phoneArea.h;
      const scale = Math.min(1, phoneWidth/360, phoneHeight/756);
      let phoneX = phoneArea.x+(phoneWidth-360*scale)/2;
      const phoneY = phoneArea.y+(phoneHeight-756*scale)/2;
      const physicalX = phoneArea.x+phoneWidth+16;
      const physicalY = phoneArea.y+(phoneArea.h-photoHeight)/2;
      if (!portrait) {
        // Retain the balanced handset/text composition for scenes without media.
        const copyWidth = width*(short ? .55 : .32);
        const gap = short ? Math.max(24,Math.min(48,width*.045)) : Math.max(64,Math.min(96,width*.07));
        phoneX = (width-360*scale-gap-copyWidth)/2;
        const copyX = phoneX+360*scale+gap;
        element.style.setProperty("--phone-copy-x", `${copyX}px`);
        element.style.setProperty("--phone-copy-width", `${copyWidth}px`);
        // Media scenes get a larger, separate right column. Its caption space
        // is fixed per viewport, including when no caption is currently visible.
        // The handset scale above is deliberately independent of this preview.
        const mediaGap = short ? Math.max(20,Math.min(32,width*.04)) : Math.max(60,Math.min(80,width*.062));
        const captionGap = short ? 12 : Math.max(24,Math.min(32,width*.025));
        const captionSpace = short ? 80 : Math.max(104,Math.min(144,phoneArea.h*.26));
        const availableHeight = short ? height-controls-16 : phoneArea.h;
        const availableWidth = width-32-360*scale-mediaGap;
        const previewWidth = Math.max(1,Math.min(680,width*.58,availableWidth,(availableHeight-captionSpace-captionGap)*16/9));
        const columnWidth = short ? Math.max(previewWidth,Math.min(width*.62,availableWidth)) : previewWidth;
        const pairedPhoneX = (width-360*scale-mediaGap-columnWidth)/2;
        const pairedX = pairedPhoneX+360*scale+mediaGap;
        const pairedY = phoneY+756*scale/2-(previewWidth*9/16+captionGap+captionSpace)/2;
        element.style.setProperty("--paired-phone-x", `${pairedPhoneX}px`);
        element.style.setProperty("--paired-x", `${pairedX}px`);
        element.style.setProperty("--paired-media-y", `${pairedY}px`);
        element.style.setProperty("--paired-media-width", `${previewWidth}px`);
        element.style.setProperty("--paired-copy-y", `${pairedY+previewWidth*9/16+captionGap}px`);
        element.style.setProperty("--paired-copy-width", `${columnWidth}px`);
        element.style.setProperty("--paired-copy-height", `${captionSpace}px`);
      }
      element.style.setProperty("--phone-scale", `${scale}`);
      element.style.setProperty("--tap-size", `${portrait ? 28 : short ? 36 : 40}px`);
      element.style.setProperty("--phone-x", `${phoneX}px`);
      element.style.setProperty("--phone-y", `${phoneY}px`);
      element.style.setProperty("--physical-x", `${physicalX}px`);
      element.style.setProperty("--physical-y", `${physicalY}px`);
      element.style.setProperty("--physical-width", `${photoWidth}px`);
      element.dataset.phoneTools = scale < .55 ? "stacked" : "row";
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    if (header) observer.observe(header);
    window.addEventListener("resize", measure);
    document.addEventListener("fullscreenchange", measure);
    measure();
    let mounted = true;
    void document.fonts.ready.then(() => { if (mounted && element.dataset.mobileComposition === "portrait") measure(); });
    return () => {
      mounted = false;
      observer.disconnect();
      window.removeEventListener("resize", measure);
      document.removeEventListener("fullscreenchange", measure);
    };
  }, []);

  useEffect(() => {
    if (!stage.current || !video.current || !phoneVideo.current) return;
    const player = new NarrativeController(video.current, timeline, setState, scene => scene.presentation === "phone" ? phoneVideo.current! : video.current!, surface => {
      const frame=cacheFrame(surface,frames.current),canvas=mirror.current;
      if(frame&&canvas&&surface===phoneVideo.current)canvas.getContext("2d",{alpha:false})?.drawImage(frame,0,0,1280,720);
    }, surface => {
      // Latch the last committed pixels before mutating the visible decoder.
      // This front buffer stays fixed until the new scene's layout commit.
      const frame=frames.current.get(surface),canvas=surface===video.current?cameraFreeze.current:phoneFreeze.current;
      if(frame&&canvas){canvas.getContext("2d",{alpha:false})?.drawImage(frame,0,0,1280,720);canvas.style.visibility="visible";}
    });
    controller.current = player;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const updateMotion = () => player.setEnvironment({ reduced: motion.matches });
    const updateDocument = () => player.setEnvironment({ documentVisible: document.visibilityState === "visible" });
    updateMotion();
    updateDocument();
    motion.addEventListener("change", updateMotion);
    document.addEventListener("visibilitychange", updateDocument);
    const hide = () => player.setEnvironment({ documentVisible: false });
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", updateDocument);
    let visible = false;
    let observer: IntersectionObserver | undefined;
    const fallback = () => {
      if (document.fullscreenElement && stage.current!.contains(document.fullscreenElement)) { player.setEnvironment({ visible: true }); return; }
      const r = stage.current!.getBoundingClientRect();
      const fraction = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)) / Math.min(r.height, innerHeight);
      visible = fraction >= (visible ? .35 : .55);
      player.setEnvironment({ visible });
    };
    if (typeof IntersectionObserver === "function") {
      observer = new IntersectionObserver(([entry]) => {
        const fraction = entry.intersectionRect.height / Math.min(entry.boundingClientRect.height, innerHeight);
        const fullscreen = !!document.fullscreenElement && stage.current!.contains(document.fullscreenElement);
        visible = fullscreen || entry.isIntersecting && fraction >= (visible ? .35 : .55);
        player.setEnvironment({ visible });
      }, { threshold: Array.from({ length: 21 }, (_, index) => index / 20) });
      observer.observe(stage.current);
    } else {
      fallback();
      window.addEventListener("scroll", fallback, { passive: true });
      window.addEventListener("resize", fallback);
    }
    const fullscreenChanged = () => {
      setFullscreenActive(!!document.fullscreenElement);
      if (document.fullscreenElement === phoneFit.current) {
        inspected.current = true;
        phoneFit.current?.querySelector<HTMLButtonElement>("[data-phone-collapse]")?.focus({ preventScroll: true });
      }
      else if (!document.fullscreenElement && inspected.current) {
        inspected.current = false;
        stage.current?.querySelector<HTMLButtonElement>("[data-phone-expand]")?.focus({ preventScroll: true });
      }
      fallback();
    };
    document.addEventListener("fullscreenchange", fullscreenChanged);
    // Button enabled after the controller exists; no pre-hydration dead controls.
    const readyFrame = requestAnimationFrame(() => {
      setReady(true);
      setCanInspect(document.fullscreenEnabled && typeof phoneFit.current?.requestFullscreen === "function");
    });
    return () => {
      cancelAnimationFrame(readyFrame);
      observer?.disconnect();
      document.removeEventListener("fullscreenchange", fullscreenChanged);
      motion.removeEventListener("change", updateMotion);
      document.removeEventListener("visibilitychange", updateDocument);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", updateDocument);
      window.removeEventListener("scroll", fallback);
      window.removeEventListener("resize", fallback);
      player.destroy();
      controller.current = null;
    };
  }, []);

  useLayoutEffect(()=>{
    if(state.loading||state.error)return;
    if(video.current)cacheFrame(video.current,frames.current);
    const frame=phoneVideo.current?cacheFrame(phoneVideo.current,frames.current):null;
    if(frame&&mirror.current)mirror.current.getContext("2d",{alpha:false})?.drawImage(frame,0,0,1280,720);
    if(cameraFreeze.current)cameraFreeze.current.style.visibility="hidden";
    if(phoneFreeze.current)phoneFreeze.current.style.visibility="hidden";
  },[state.loading,state.sceneVersion,state.error]);

  const phoneMode = state.scene.presentation === "phone";
  const mobileFrame = mobileFramingAt(state.time, state.reduced);
  const endingMode = state.scene.presentation === "ending";
  const phoneSurface = phoneMode || endingMode;
  const physicalMode = phoneSurface && ["home", "opening-home", "opening", "player", "returning-home"].includes(state.scene.screen ?? "");
  const mirroredVideo = phoneMode && state.scene.screen === "player" && (state.scene.kind === "video" || state.scene.kind === "hold");
  const focusedMessage = !fullscreenActive ? messageFocusAt(state.time,state.reduced,state.scene) : null;
  const closing = endingAt(state.time,state.reduced);
  const phoneProgress = Math.max(0, Math.min(1, (state.time - phoneScene("phone-enter").start) / phoneEntryTiming.fade));
  const equipment = state.lightsOverride ? (state.lightsOverride.on ? "closed" : "protected") : state.scene.equipment ?? "active";
  const transitionFrom = state.lightsOverride ? (state.lightsOverride.on ? undefined : "closed") : state.scene.transitionFrom;
  const lightsOff = state.lightsOverride ? !state.lightsOverride.on : state.scene.id === "lights-off";
  const equipmentProgress = state.reduced || state.lightsOverride?.instant ? 1 : Math.max(0, Math.min(1, (state.time - (state.lightsOverride?.time ?? state.scene.start)) / (lightsOff ? .12 : .85)));
  // Keep the night image opaque under the fading floodlight to preserve ambient light.
  const equipmentOpacity = transitionFrom && !lightsOff ? equipmentProgress : 1;
  const caption = captionAt(state.time, state.reduced, state.mediaTime);
  const parallel = parallelAt(state.time, state.reduced);
  const bounds = personBounds(state.mediaTime);
  const detected = !phoneSurface && state.time >= timeline[1].start;
  const siren = state.mediaTime >= sourceEvents.siren;
  const floodlight = state.mediaTime >= sourceEvents.floodlight;
  const captionStyle = caption ? {
    opacity: caption.opacity,
    transform: state.reduced ? "none" : `translateY(${(1 - caption.opacity) * 6}px)`,
    filter: state.reduced ? "none" : `blur(${(1 - caption.opacity) * 1.4}px)`,
  } as CSSProperties : undefined;
  const sceneStatus = state.lightsOverride?.on || ["silence-alert", "alert-closed"].includes(state.scene.id)
    ? "Sirene silenciada. A proteção permanece ativa e os refletores continuam ligados."
    : ["lights-off", "protected"].includes(state.scene.id) ? "Refletores desligados. O monitoramento inteligente permanece ativo."
    : ["home-entry", "home-alert"].includes(state.scene.id) ? "Início do aplicativo em modo de alerta. Galpão Central, Entrada principal, 02:14."
    : state.scene.id === "playback" ? "Player da ocorrência. Pessoa detectada na Entrada principal, às 02:14."
    : state.scene.id === "notification" ? "Notificação Gavions. Pessoa detectada na Entrada principal. Galpão Central."
    : state.scene.id === "whatsapp" ? "WhatsApp de Gavions com foto da ocorrência. Galpão Central, Entrada principal, 02:14." : "";
  const playLabel = state.ended ? "Reproduzir demonstração novamente" : state.playing ? "Pausar demonstração" : "Reproduzir demonstração";
  const progressTime = state.pendingTime ?? state.time;
  const inspectPhone = () => {
    if (!phoneFit.current?.requestFullscreen) return;
    const wasPlaying = state.playing;
    if (wasPlaying) controller.current?.toggle();
    // Expand the existing DOM/player: no copy of the app, video or clock.
    void phoneFit.current.requestFullscreen().catch(() => {
      if (wasPlaying) controller.current?.toggle();
    });
  };

  return (
    <div ref={stage} className={`${styles.stage} ${phoneSurface ? styles.phonePresentation : ""}`} role="group" aria-label="Demonstração Gavions: detecção, notificações e controle da ocorrência" aria-describedby="practice-description"
      data-narrative="" data-presentation={endingMode ? "ending" : phoneMode ? "phone" : "cinema"} data-phone-preview={physicalMode} data-scene={state.scene.id} data-playing={state.playing} data-time={state.time.toFixed(3)} data-media-time={state.mediaTime.toFixed(3)} data-reduced={state.reduced} data-loading={state.loading}
      style={{ "--mobile-fill": mobileFrame.fill, "--mobile-focus": mobileFrame.focus, "--mobile-pair": mobileMediaAt(state.time,state.reduced), "--mobile-person-x": bounds.x, "--mobile-person-y": bounds.y, "--mobile-person-width": bounds.w, "--mobile-person-height": bounds.h } as CSSProperties}>
      <div className={styles.picture}>
        <div className={styles.phoneBackdrop} hidden={!phoneSurface} aria-hidden="true" style={{ opacity: state.reduced ? 1 : phoneProgress }}>
          {Object.entries(equipmentImages).map(([state,src])=><Image key={state} src={src} width={1280} height={720} unoptimized loading="eager" alt="" style={{opacity:state===equipment?equipmentOpacity:state===transitionFrom?1-equipmentProgress:0,zIndex:state===transitionFrom?1:0}} />)}
        </div>
        <div className={styles.cameraScene} data-sim-cam="" data-camera-viewport="">
        <video ref={video} className={styles.video} width="1280" height="720" preload="none" muted playsInline poster={media.poster} aria-hidden="true" disablePictureInPicture style={phoneSurface ? { opacity: endingMode ? 0 : 1 - phoneProgress, height: "auto", aspectRatio: "16 / 9" } : undefined} />
        <canvas ref={cameraFreeze} className={`${styles.video} ${styles.freezeFrame}`} width="1280" height="720" data-video-freeze="camera" aria-hidden="true" style={phoneSurface ? {opacity:endingMode?0:1-phoneProgress,height:"auto",aspectRatio:"16 / 9"}:undefined} />
        {state.scene.kind === "image" && !phoneSurface && (
          // eslint-disable-next-line @next/next/no-img-element -- Same fixed cinematic stage; future timeline media.
          <img className={styles.sceneImage} src={state.scene.src} alt={state.scene.alt} />
        )}
        <div className={styles.shade} aria-hidden="true" style={phoneSurface ? { opacity: endingMode ? 0 : 1-phoneProgress } : undefined} />
        <div className={styles.cameraMeta} aria-hidden="true" hidden={phoneSurface}>
          <span>Galpão Central <span className={styles.cameraName}>/ Entrada principal</span></span>
          <CameraClock time={state.time} reduced={state.reduced} />
        </div>
        {detected && <div className={styles.tracking} data-person-box="" aria-hidden="true" style={{ left: `var(--person-left, ${bounds.x * 100}%)`, top: `var(--person-top, ${bounds.y * 100}%)`, width: `var(--person-width, ${bounds.w * 100}%)`, height: `var(--person-height, ${bounds.h * 100}%)` }}>
          <span>Pessoa</span>
        </div>}
        <svg className={styles.equipment} viewBox="0 0 1280 720" aria-hidden="true" style={phoneSurface ? { display: "none" } : undefined}>
          {siren && <g className={styles.sirenMark} data-equipment="siren"><circle cx="275" cy="272" r="32" /><path d="M229 256a50 50 0 0 0 0 32m92-32a50 50 0 0 1 0 32" /></g>}
          {floodlight && <g className={styles.lightMark} data-equipment="floodlight"><path d="M1160 176v-18h22m68 18v-18h-22m-68 82v18h22m68-18v18h-22" /></g>}
        </svg>
        </div>
        {physicalMode && <div className={styles.physicalScene} data-physical-state={equipment} data-physical-kind={mirroredVideo ? "video" : "image"}>
          {mirroredVideo ? <canvas ref={mirror} width={1280} height={720} data-physical-video="" aria-label="Ocorrência ampliada, sincronizada com o vídeo do celular" /> : <>
            <Image src={state.scene.kind === "image" ? state.scene.src : ["opening", "player"].includes(state.scene.screen ?? "") ? media.photo : equipmentImages[equipment]} width={1280} height={720} unoptimized loading="eager" alt="Galpão Central · Entrada principal · 02:14" style={{ opacity: equipmentOpacity }} />
            {transitionFrom && <Image src={equipmentImages[transitionFrom]} width={1280} height={720} unoptimized loading="eager" alt="" style={{ opacity: 1-equipmentProgress }} />}
          </>}
          <span>Entrada principal · 02:14</span>
        </div>}
        <div ref={phoneFit} className={styles.phoneFit} data-phone-fit="" onKeyDown={event => {
          if (event.key !== "Tab" || document.fullscreenElement !== event.currentTarget) return;
          const targets = [...event.currentTarget.querySelectorAll<HTMLElement>("button, a[href], input")].filter(target => target.tabIndex >= 0 && !target.hasAttribute("disabled") && !target.closest("[inert]") && target.getClientRects().length > 0 && getComputedStyle(target).visibility === "visible");
          const first = targets[0], last = targets.at(-1);
          if (event.shiftKey && document.activeElement === first || !event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            (event.shiftKey ? last : first)?.focus({ preventScroll: true });
          }
        }}>
          <NarrativePhone state={state} focus={focusedMessage} videoRef={phoneVideo} freezeRef={phoneFreeze} onToggle={() => controller.current?.toggle()} onSeek={time => controller.current?.seek(time)} onSpeed={speed => controller.current?.setSpeed(speed)} onMute={muted => controller.current?.setMuted(muted)} onLightsChange={on => controller.current?.setLightsOn(on)} />
          <button type="button" className={styles.closeInspect} onClick={() => void document.exitFullscreen()} aria-label="Fechar ampliação do aplicativo" title="Fechar ampliação do aplicativo" data-phone-collapse="">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
          </button>
        </div>
      </div>
      <div className={styles.captionArea} data-anchor={caption && ["detection", "siren", "floodlight"].includes(caption.id) ? caption.id : undefined} data-lighting={!phoneMode && floodlight ? "bright" : "night"}>
        {!focusedMessage && caption?.phase && <div className={styles.caption} style={captionStyle} aria-hidden="true" data-caption={caption.id} data-caption-phase={caption.phase.kind} data-caption-entry={caption.phase.index} data-typing={caption.typing} data-visible-text={caption.visibleText} data-full-text={caption.fullText}>
          {caption.phase.kind === "title" ? <p className={styles.captionTitle}>{caption.fullText}</p> : <>
            <div className={styles.description}>
              {caption.entries.map(entry=><p key={`${caption.id}-${entry.index}`} className={styles.captionDetail} data-phrase={entry.index} data-reveal={entry.reveal}><TypedPhrase text={entry.text} visible={entry.visible} /></p>)}
            </div>
          </>}
        </div>}
      </div>
      {parallel && <div className={styles.parallelArea} aria-hidden="true" data-parallel="" style={{ opacity: parallel.opacity }}>
        <div className={styles.parallelComposition}>
          <div className={styles.parallelIcons} data-parallel-icons="" style={{ opacity: parallel.icons, transform: state.reduced ? "none" : `translateY(${(1-parallel.icons)*4}px)` }}>
            <span><Icon name="siren" /><span>Sirene</span></span>
            <span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="m4 5 12-2 2 10-12 2zM9 15v5m-3 0h7m7-14 2-1m-2 5h3m-3 4 2 1" /></svg><span>Refletores</span></span>
            <span><Icon name="bell" /><span>Notificações</span></span>
          </div>
          <p className={`${styles.captionTitle} ${styles.parallelResponse}`} style={{ opacity: parallel.response }}>Respostas <span>simultâneas.</span></p>
        </div>
      </div>}
      <MessageFocus state={state} stage={stage} fullscreen={fullscreenActive} />
      <InstitutionalEnding time={state.time} reduced={state.reduced} />
      {state.error && <p role="alert" className={styles.error}>Não foi possível carregar o vídeo. Use reiniciar para tentar novamente.</p>}
      <div className={styles.controls}>
        <button type="button" disabled={!ready} onClick={() => controller.current?.toggle()} aria-label={playLabel} title={playLabel} data-narrative-play="">
          {state.playing ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14" /></svg> : <Icon name="play" />}
        </button>
        <input className={styles.progress} data-narrative-progress="" type="range" min="0" max={narrativeDuration} step="0.05" value={progressTime} disabled={!ready}
          aria-label="Progresso da demonstração" aria-valuetext={`${Math.round(progressTime)} de ${Math.round(narrativeDuration)} segundos`}
          style={{ "--progress": `${progressTime / narrativeDuration * 100}%` } as CSSProperties}
          onChange={event => controller.current?.seek(Number(event.target.value))} />
        <span className={styles.elapsed} aria-hidden="true">{clockLabel(progressTime)} <span>/ {clockLabel(narrativeDuration)}</span></span>
        <button type="button" disabled={!ready || !phoneMode || !canInspect} style={{ visibility: phoneMode && canInspect ? "visible" : "hidden" }} onClick={inspectPhone} aria-label="Ampliar aplicativo em tela cheia" title="Ampliar aplicativo em tela cheia (pausa a demonstração)" data-phone-expand="">
          <Icon name="maximize" />
        </button>
        <button type="button" disabled={!ready} onClick={() => { controller.current?.restart(); track("sim_replay", {}); }} aria-label="Reiniciar demonstração" title="Reiniciar demonstração" data-sim-replay="">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10a8 8 0 1 1 1.5 7M4 4v6h6" /></svg>
        </button>
      </div>
      <p id="practice-description" className={shared.sr}>Demonstração ilustrativa, sem som. Às 02:14, uma pessoa se aproxima do portão do Galpão Central. {[narrativeContent.detection, narrativeContent.siren, narrativeContent.floodlight, narrativeContent.notification, narrativeContent.whatsapp, narrativeContent.playback, narrativeContent.escape, narrativeContent.closeAlert, narrativeContent.protected].map(content => `${content.title} ${content.detail}`).join(" ")} Proteção acionada. {parallelNotice} {Object.values(closingContent).join(" ")} Os tempos da apresentação não representam a latência do sistema.</p>
      <span className={shared.sr} role="status">{state.error ? "Vídeo indisponível" : state.ended ? "Demonstração concluída. Segurança que não apenas observa. Reage! Empresa protegida, sirene e refletores desligados. Monitoramento ativo." : closing ? closing.text ?? `${closingContent.promise} ${closingContent.response}` : sceneStatus ? `${state.playing ? "" : "Demonstração pausada. "}${sceneStatus}` : state.playing ? "Demonstração em reprodução" : "Demonstração pausada"}</span>
      <noscript><p className={styles.noScript}>Ative o JavaScript para reproduzir a demonstração. A Gavions detecta uma pessoa, a sirene dispara e o refletor acende.</p></noscript>
    </div>
  );
}
