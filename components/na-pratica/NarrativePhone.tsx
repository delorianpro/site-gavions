"use client";

import Image from "next/image";
import { memo, useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { PhoneFrame } from "@/components/app-preview/PhoneFrame";
import { Icon, type IconName } from "@/components/icons/Icon";
import { BrandImage } from "@/components/ui/BrandImage";
import type { NarrativeSnapshot } from "@/lib/na-pratica/controller";
import { endingStart, flowEvidence, media, phoneEntryTiming, phoneScene } from "@/lib/na-pratica/timeline";
import { gestureAt, type GestureScene } from "@/lib/na-pratica/gestures";
import { NativeNotification } from "./NativeNotification";
import { WhatsAppMessage } from "./WhatsAppMessage";
import home from "@/components/app-preview/screens/HeroScreen.module.css";
import styles from "./NarrativePhone.module.css";

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const smooth = (value: number) => { const t = clamp(value); return t * t * (3 - 2 * t); };
// The first alert's center is 02:14:00; 43 SVG units represent two minutes.
const occurrenceTimelineY = 132.5;
const timelineUnitsPerSecond = 43 / 120;
const nav: { label: string; icon: IconName }[] = [
  { label: "Início", icon: "home" }, { label: "Câmeras", icon: "video" },
  { label: "Proteção", icon: "shield" }, { label: "Alertas", icon: "bell" },
];

type Props = {
  state: NarrativeSnapshot;
  videoRef: RefObject<HTMLVideoElement | null>;
  freezeRef: RefObject<HTMLCanvasElement | null>;
  onToggle: () => void;
  onSeek: (time: number) => void;
  onSpeed: (speed: number) => void;
  onMute: (muted: boolean) => void;
  onLightsChange: (on: boolean) => void;
  focus?: {kind: "notification" | "whatsapp"; source: number} | null;
};

export const NarrativePhone = memo(function NarrativePhone({ state, videoRef, freezeRef, onToggle, onSeek, onSpeed, onMute, onLightsChange, focus }: Props) {
  const screen = useRef<HTMLDivElement>(null);
  const homePhoto = useRef<HTMLImageElement>(null);
  const [photoOrigin, setPhotoOrigin] = useState({ left: 9, top: 135, width: 24 });
  const lightsControl = useRef<HTMLButtonElement>(null);
  const occurrenceControl = useRef<HTMLButtonElement>(null);
  const silenceControl = useRef<HTMLButtonElement>(null);
  const playControl = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef<"lights" | "occurrence" | "silence" | "player" | null>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const player = useRef<HTMLDivElement>(null);
  const [feedback, setFeedback] = useState<{ scene: string; version: number; text: string } | null>(null);
  const ending = state.scene.presentation === "ending";
  const active = state.scene.presentation === "phone" || ending;
  const endingOpacity = ending ? 1-smooth((state.time-endingStart)/.65) : 1;
  useEffect(() => {
    if (!homePhoto.current || !screen.current) return;
    const measure = () => {
      const root = screen.current?.getBoundingClientRect(), image = homePhoto.current?.getBoundingClientRect();
      if (!root?.width || !image?.width) return;
      const value = { left: (image.left-root.left)/root.width*100, top: (image.top-root.top)/root.width*100, width: image.width/root.width*100 };
      setPhotoOrigin(previous => Math.abs(previous.top-value.top)+Math.abs(previous.left-value.left)+Math.abs(previous.width-value.width) < .05 ? previous : value);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(homePhoto.current); observer.observe(screen.current);
    return () => observer.disconnect();
  }, [active, state.scene.id]);
  const elapsed = Math.max(0, state.time - state.scene.start);
  const mode = state.scene.screen ?? "notification";
  useEffect(() => {
    const requested = pendingFocus.current;
    if (!requested || (requested === "player" ? mode !== "player" : mode !== "home")) return;
    const target = requested === "player" ? playControl.current : requested === "lights" ? lightsControl.current : requested === "occurrence" ? occurrenceControl.current : silenceControl.current;
    if (target) { target.focus({ preventScroll: true }); pendingFocus.current = null; }
  }, [state.sceneVersion, mode]);
  const entering = smooth((state.time - phoneScene("phone-enter").start) / phoneEntryTiming.fade);
  const notificationAge = state.time - phoneScene("notification").start;
  const banner = state.reduced ? 1 : smooth(notificationAge / .65);
  const opening = state.reduced ? 1 : smooth(elapsed / Math.max(.1,state.scene.end-state.scene.start));
  const chatEntry = state.reduced ? 1 : smooth(elapsed / .65);
  const vibration = !state.reduced && notificationAge >= 0 && notificationAge < .6 ? Math.sin(notificationAge * 65) * (1 - notificationAge / .6) * 1.5 : 0;
  const sirenActive = state.scene.equipment === "active";
  const lightsOn = state.lightsOverride?.on ?? state.scene.equipment !== "protected";
  const escape = phoneScene("escape");
  const pendingEscapeTime = state.pendingTime !== null && state.pendingTime >= escape.start && state.pendingTime < escape.end ? state.pendingTime-escape.start : null;
  const escapeProgress = state.scene.id === "escape" ? clamp(state.mediaTime / (83 / 24)) : state.scene.id === "escape-clear" ? 1 : 0;
  const occurrenceElapsed = escapeProgress * (83 / 24);
  const tell = (text: string) => setFeedback({ scene: state.scene.id, version: state.sceneVersion, text });
  const openDemo = () => { pendingFocus.current = "occurrence"; onSeek(phoneScene(state.reduced || !state.playing ? "home-entry" : "open-home").start); };
  const openOccurrence = () => { pendingFocus.current = "player"; onSeek(phoneScene(state.reduced || !state.playing ? "playback" : "open-event").start); };
  const togglePlayer = () => {
    if (state.scene.kind !== "video") { onSeek(phoneScene("escape").start); if (!state.playing) onToggle(); }
    else onToggle();
  };
  const mediaPlaying = state.playing && state.scene.kind === "video";
  const capture = () => {
    const source = state.scene.kind === "image" ? viewport.current?.querySelector("img") : freezeRef.current?.style.visibility === "visible" ? freezeRef.current : videoRef.current;
    if (!source) return;
    const canvas = document.createElement("canvas");
    canvas.width = 1280; canvas.height = 720;
    canvas.getContext("2d")?.drawImage(source, 0, 0, 1280, 720);
    const link = document.createElement("a");
    link.href = canvas.toDataURL("image/png"); link.download = "Gavions-Empresa-Modelo-0214.png"; link.click();
    tell("Imagem demonstrativa capturada.");
  };
  const fullscreen = () => {
    if (document.fullscreenElement) { void document.exitFullscreen(); return; }
    if (player.current?.requestFullscreen) void player.current.requestFullscreen().catch(() => tell("Tela cheia indisponível neste navegador."));
    else tell("Tela cheia indisponível neste navegador.");
  };
  const gesture = gestureAt(state.time,state.reduced,state.scene);
  const targetAt = (id: GestureScene) => state.scene.id===id && !!gesture || undefined;
  const targetStyle = (id: GestureScene) => state.scene.id===id && gesture ? { "--target-highlight": gesture.highlight } as CSSProperties : undefined;
  const pressedAt = (id: GestureScene) => state.scene.id===id && gesture?.pressed || undefined;
  const tapAt = (id: GestureScene) => {
    if (state.scene.id!==id || !gesture) return null;
    return <span className={styles.touch} data-simulated-tap={id} data-tap-pressed={gesture.pressed} aria-hidden="true"
      style={{ opacity: gesture.opacity, "--tap-x": `${gesture.x}px`, "--tap-y": `${gesture.y}px`, "--tap-scale": gesture.scale } as CSSProperties}>
      {gesture.waves.map((wave,index)=><span key={index} className={styles.touchWave} data-tap-wave="" style={{ opacity: wave.opacity, transform: `translate(-50%, -50%) scale(${wave.scale})` }} />)}
      <svg className={styles.touchHand} data-tap-hand="" viewBox="0 0 50 54">
        <path d="M14 29V7a4 4 0 0 1 8 0v15c0-4 8-4 8 0v2c0-4 8-4 8 0v3c0-4 8-3 8 1v9c0 7-5 13-12 13H24c-5 0-8-3-11-7L5 32c-3-4 2-8 5-5l4 3Z" />
        <path className={styles.fingerCreases} d="M22 23v9m8-6v7m8-4v6" />
      </svg>
    </span>;
  };

  return (
    <div className={styles.phoneStage} data-narrative-phone="" data-mode={mode} data-equipment-state={state.scene.equipment} aria-hidden={!active || ending} inert={!active || ending}
      style={{ opacity: active ? (state.reduced ? (ending ? 0 : 1) : entering*endingOpacity) : 0, transform: state.reduced ? "none" : `translateY(${(1 - entering) * 24}px) scale(${.96 + entering * .04}) translateX(${vibration}px)` }}>
      <PhoneFrame>
        <div ref={screen} className={styles.screen} style={{ filter: mode === "notification" ? `brightness(${.4 + banner * .6})` : undefined }}>
          <div className={styles.statusBar} aria-hidden="true"><span>02:14</span><span><Icon name="signal" /><span>4G</span><svg viewBox="0 0 28 16"><rect x="1" y="2" width="23" height="12" rx="3" /><path d="M27 6v4M4 5h17v6H4Z" /></svg></span></div>
          <div className={styles.lockScreen} hidden={mode !== "notification" && mode !== "whatsapp"} aria-hidden={mode !== "notification"} style={{ opacity: mode === "whatsapp" ? 1-chatEntry : 1 }}>
            <Icon name="lock" /><p className={styles.lockTime}>02:14</p><p className={styles.lockLabel}>Galpão Central</p>
            <NativeNotification style={{ opacity: banner*(focus?.kind==="notification"?focus.source:1), transform: state.reduced ? "none" : `translateY(${(1-banner)*-28}px)` }} />
          </div>
          <div className={styles.whatsapp} hidden={mode !== "whatsapp" && mode !== "opening-home"} inert={mode === "opening-home"} aria-hidden={mode === "opening-home"} style={{ opacity: mode === "opening-home" ? 1 - opening : chatEntry }}>
            <header className={styles.waHeader}><Icon name="back" /><span className={styles.waAvatar}><BrandImage variant="icon" alt="" /></span><span><strong>Gavions</strong><small>Mensagem de segurança</small></span><Icon name="video" /><svg className={styles.waSystemIcon} viewBox="0 0 24 24" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3-8.7A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.4 2.1L8.1 10a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.9.6 2.9.7a2 2 0 0 1 1.6 1.9Z" /></svg><b aria-hidden="true">⋮</b></header>
            <div className={styles.waDate}>Hoje</div>
            <WhatsAppMessage onOpen={openDemo} actionStyle={targetStyle("whatsapp")} target={targetAt("whatsapp")} pressed={pressedAt("whatsapp")} style={{opacity:focus?.kind==="whatsapp"?focus.source:1}}>{tapAt("whatsapp")}</WhatsAppMessage>
            <div className={styles.waComposer} aria-hidden="true"><span>☺</span><span>Mensagem</span><svg className={styles.waSystemIcon} viewBox="0 0 24 24"><path d="m21 11-8 8a6 6 0 0 1-9-9l9-9a4 4 0 0 1 6 6l-9 9a2 2 0 0 1-3-3l8-8" /></svg><Icon name="camera" /><span className={styles.microphone}><svg viewBox="0 0 24 24"><rect x="9" y="2" width="6" height="13" rx="3" /><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-4 0h8" /></svg></span></div>
          </div>
          <div ref={player} className={styles.eventPlayer} data-event-player="" data-visible={mode === "player" || mode === "opening" || mode === "returning-home"} inert={mode !== "player" && mode !== "opening"} aria-hidden={mode !== "player" && mode !== "opening"}
            style={{ opacity: mode === "opening" ? opening : mode === "returning-home" ? 1-opening : mode === "player" ? 1 : 0 }}>
            <header className={styles.playerHeader}>
              <button type="button" aria-label="Voltar ao início do aplicativo demonstrativo" style={targetStyle("escape-clear")} data-demo-target={targetAt("escape-clear")} data-demo-pressed={pressedAt("escape-clear")} onClick={() => { pendingFocus.current = "silence"; onSeek(phoneScene("home-alert").start); }}><Icon name="back" />{tapAt("escape-clear")}</button>
              <div><p><strong>Pessoa detectada</strong><time>02:14</time></p><p>Entrada principal <button type="button" onClick={() => tell("Visualização demonstrativa, sem acesso a câmeras reais.")}><Icon name="signal" />Ver ao vivo</button></p></div>
            </header>
            <div className={styles.playerViewport} ref={viewport}>
              <video ref={videoRef} muted playsInline preload="none" width="1280" height="720" poster={active ? media.photo : undefined} aria-label="Vídeo demonstrativo da ocorrência na Entrada principal" />
              <canvas ref={freezeRef} className={styles.freezeFrame} width="1280" height="720" data-video-freeze="phone" aria-hidden="true" />
              {state.scene.kind === "image" && state.scene.presentation === "phone" && <Image src={state.scene.src} width={1280} height={720} unoptimized loading="eager" alt={state.scene.alt} data-player-image="" />}
              <span className={styles.videoStamp} aria-hidden="true">Galpão Central · 02:14</span>
            </div>
            <div className={styles.playerTools}>
              <button ref={playControl} type="button" className={styles.bluePlay} style={targetStyle("playback")} data-demo-target={targetAt("playback")} data-demo-pressed={pressedAt("playback")} aria-label={mediaPlaying ? "Pausar vídeo da ocorrência" : "Reproduzir vídeo da ocorrência"} onClick={togglePlayer}>{mediaPlaying ? <svg viewBox="0 0 24 24" aria-hidden="true" data-player-pause=""><rect x="6" y="4" width="4" height="16" rx="1" /><rect x="14" y="4" width="4" height="16" rx="1" /></svg> : <Icon name="play" />}{tapAt("playback")}</button>
              <button type="button" aria-label={`Velocidade do vídeo: ${state.speed} vezes`} onClick={() => onSpeed(state.speed === 1 ? 1.5 : state.speed === 1.5 ? 2 : state.speed === 2 ? .5 : 1)}><Icon name="clock" />{state.speed}x</button>
              <a href={media.export} download="Gavions-Empresa-Modelo-0214.mp4" title="Baixar trecho demonstrativo em MP4"><Icon name="download" />Baixar</a>
              <button type="button" aria-label="Capturar imagem da ocorrência" onClick={capture}><Icon name="camera" /></button>
              <button type="button" aria-label={state.muted ? "Ativar áudio do vídeo demonstrativo" : "Silenciar áudio do vídeo demonstrativo"} onClick={() => { onMute(!state.muted); tell("O arquivo demonstrativo não contém faixa de áudio."); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4Z" />{state.muted ? <path d="m17 9 5 6m0-6-5 6" /> : <path d="M17 8a7 7 0 0 1 0 8" />}</svg></button>
              <button type="button" aria-label="Tela cheia do player demonstrativo" onClick={fullscreen}><Icon name="maximize" /></button>
            </div>
            <div className={styles.eventTimeline}>
              <svg viewBox="0 0 300 270" aria-hidden="true">
                <defs><linearGradient id="narrative-alert" x2="0" y2="1"><stop stopColor="#a52c3b" /><stop offset="1" stopColor="#72202d" /></linearGradient></defs>
                {["02:20", "02:18", "02:16", "02:14", "02:12", "02:10"].map((t,i) => <g key={t} data-timeline-tick={t}><path d={`M0 ${occurrenceTimelineY+(i-3)*43}h5`} stroke="#77808d" /><text x="11" y={occurrenceTimelineY+5+(i-3)*43}>{t}</text></g>)}
                <path d="M154 8v252" stroke="#b49326" strokeDasharray="1 3" />
                <g fill="url(#narrative-alert)" data-timeline-alerts=""><rect x="62" y="121" width="217" height="23" rx="7" /><rect x="62" y="177" width="217" height="25" rx="7" /><rect x="62" y="225" width="217" height="17" rx="5" /></g>
                <g stroke="#e1b724" strokeWidth="2">{[0,1,2,3,4,5].map(i => <path key={i} d={`M${154-i*2.5} ${156+i*3}h${i*5+1}`} />)}</g>
                <g data-timeline-needle="" transform={`translate(0 ${-occurrenceElapsed*timelineUnitsPerSecond})`}><path d={`M0 ${occurrenceTimelineY}h300`} stroke="#55a1f5" strokeWidth="2" /><rect x="116" y={occurrenceTimelineY-11} width="77" height="22" rx="11" fill="#55a1f5" /><text x="154" y={occurrenceTimelineY+4} textAnchor="middle" className={styles.timelineTime}>02:14:0{Math.floor(occurrenceElapsed)}</text></g>
              </svg>
              <input type="range" min="0" max="3.458333" step=".05" value={pendingEscapeTime ?? (state.scene.id === "escape" ? state.mediaTime : 0)} aria-label="Buscar no vídeo demonstrativo da ocorrência" onChange={e => onSeek(escape.start + Number(e.target.value))} />
              <div className={styles.timelineLegend}><span><i />Alerta</span><span><i />Movimento</span></div>
            </div>
          </div>
          {(mode === "whatsapp" || mode === "opening-home" || mode === "opening") && active && <div className={styles.sharedPhoto} data-whatsapp-photo={mode === "whatsapp" ? "" : undefined} style={mode === "opening" ? { left: `${photoOrigin.left * (1-opening)}cqw`, top: `${photoOrigin.top + (28-photoOrigin.top)*opening}cqw`, width: `${photoOrigin.width + (100-photoOrigin.width)*opening}cqw`, borderRadius: `${2*(1-opening)}cqw` } : { left: "9cqw", top: "35cqw", width: "84cqw", borderRadius: "2cqw", opacity: mode === "opening-home" ? 1-opening : chatEntry*(focus?.kind==="whatsapp"?focus.source:1) }}><Image src={media.photo} width={1280} height={720} unoptimized loading="eager" alt="Pessoa no portão do Galpão Central, quadro extraído da ocorrência às 02:14" /></div>}
          <div className={`${home.app} ${styles.home}`} hidden={mode !== "home" && mode !== "opening-home" && mode !== "opening" && mode !== "returning-home"} aria-hidden={mode === "opening"} inert={mode === "opening"} style={{ opacity: mode === "opening-home" || mode === "returning-home" ? opening : mode === "opening" ? 1-opening : 1, transform: (mode === "opening-home" || mode === "returning-home") && !state.reduced ? `translateY(${(1-opening)*12}px) scale(${.94+opening*.06})` : undefined }} data-occurrence-home="" data-siren-active={sirenActive} data-lights-on={lightsOn}>
            <header className={home.header}><div className={home.brandRow}><BrandImage variant="name" alt="Gavions" /><span className={home.avatar}>E</span></div><div className={home.locationRow}><span className={home.locationIcon}><Icon name="map" /></span><span className={home.location}>Galpão Central<Icon name="chevron" /></span></div></header>
            <div className={home.body}>
              {sirenActive ? <div className={styles.activeAlert} data-active-alert=""><span className={styles.alertEmblem}><Icon name="bell" /></span><span><Icon name="alert" />ALERTA DE SEGURANÇA</span><h3>Sirene disparada<br />no seu imóvel!</h3><small><Icon name="clock" />Disparada às 02:14</small><button ref={silenceControl} type="button" style={targetStyle("home-alert")} data-demo-target={targetAt("home-alert")} data-demo-pressed={pressedAt("home-alert")} aria-disabled={!flowEvidence.silenceProcedureVerified} onClick={() => { if (flowEvidence.silenceProcedureVerified) { pendingFocus.current = "lights"; onSeek(phoneScene(state.playing && !state.reduced ? "silence-alert" : "alert-closed").start); } }}><Icon name="bell" />Silenciar alerta{tapAt("home-alert")}</button></div> : <div className={home.protectionCard} data-protection-card=""><div className={home.protectionTop}><span className={`${home.protectionState} ${styles.homeProtectionState}`}><span className={home.statusDot} />Protegendo</span><span className={`${home.automatic} ${styles.homeAutomatic}`}><Icon name="zap" />Automático</span></div><span className={home.protectionEmblem}><Icon name="shield" /></span><p className={`${home.protectionTitle} ${styles.homeProtectionTitle}`}>Protegendo <strong>5 áreas</strong><br />no Galpão Central agora</p><p className={`${home.activeHours} ${styles.homeActiveHours}`}><Icon name="clock" />Monitoramento inteligente ativo</p><div className={styles.homeMetrics}><span><b>5</b>CÂMERAS</span><span><b>1</b>ALERTA</span><span><b>1,92 M</b>ANÁLISES</span></div></div>}
              <div className={home.actions}>
                <button ref={lightsControl} type="button" style={targetStyle("alert-closed")} data-demo-target={targetAt("alert-closed")} data-demo-pressed={pressedAt("alert-closed")} className={`${home.actionCard} ${styles.homeActionCard} ${lightsOn ? styles.lightsOn : home.lightsOff}`} onClick={() => { if (sirenActive) return; if (lightsOn && !state.lightsOverride) onSeek(phoneScene(state.playing && !state.reduced ? "lights-off" : "protected").start); else onLightsChange(!lightsOn); }} aria-label={lightsOn ? "Desligar refletores nesta demonstração" : "Ligar refletores nesta demonstração"} aria-pressed={lightsOn} data-lights-control=""><span className={lightsOn ? styles.lightIcon : home.bulbOff}><Icon name="bulb" /></span><span>Refletores<br />{lightsOn ? "ligados" : "desligados"}</span>{tapAt("alert-closed")}</button>
                <span className={`${home.actionCard} ${styles.homeActionCard}`}><Icon name="video" /><span>5 câmeras</span></span><span className={`${home.actionCard} ${styles.homeActionCard}`}><Icon name="bell" /><span>Alertas</span></span>
              </div>
              <div className={styles.lastAlert}><span>ÚLTIMOS ALERTAS</span><button ref={occurrenceControl} type="button" style={targetStyle("home-entry")} data-demo-target={targetAt("home-entry")} data-demo-pressed={pressedAt("home-entry")} onClick={openOccurrence} aria-label="Abrir ocorrência: Pessoa detectada na Entrada principal às 02:14" data-open-occurrence="">{active && <Image ref={homePhoto} src={media.photo} width={1280} height={720} unoptimized loading="eager" alt="" />}<span><strong>Pessoa detectada</strong><small>Entrada principal · 02:14</small></span>{sirenActive ? <Icon name="clock" /> : <Icon name="check" />}{tapAt("home-entry")}</button>
                <div className={styles.alertExample} data-example-alert=""><span className={styles.alertThumbnail} data-view="person">{active && <Image src={media.photo} width={1280} height={720} unoptimized loading="eager" alt="" />}</span><span><strong>Pessoa detectada</strong><small>Entrada lateral · 01:52</small></span><Icon name="check" /></div>
                <div className={styles.alertExample} data-example-alert=""><span className={styles.alertThumbnail} data-view="access">{active && <Image src={media.closedPreview} width={1279} height={720} unoptimized loading="eager" alt="" />}</span><span><strong>Veículo detectado</strong><small>Acesso de serviço · 01:36</small></span><Icon name="check" /></div>
              </div>
            </div>
            <div className={home.navigation}>{nav.map((item,i) => <span key={item.label} className={i===0?home.selected:undefined}><Icon name={item.icon} />{item.label}</span>)}<span><b className={home.accountAvatar}>E</b>Conta</span></div>
          </div>
          <div className={styles.localFeedback} role="status">{feedback?.scene === state.scene.id && feedback.version === state.sceneVersion ? feedback.text : ""}</div>
        </div>
      </PhoneFrame>
    </div>
  );
}, samePhoneFrame);

// The narrative still ticks every frame. Static phone screens do not need to
// rebuild their React tree between transitions, gestures or presented frames.
function hasPhoneAnimation(state: NarrativeSnapshot) {
  const elapsed = state.time - state.scene.start;
  if (state.reduced) return false;
  if (state.scene.presentation === "ending") return state.time-endingStart<.7;
  if (state.scene.id === "phone-enter" && elapsed < phoneEntryTiming.duration) return true;
  if (state.scene.id === "notification" && elapsed < .7) return true;
  if (state.scene.screen === "whatsapp" && elapsed < .7) return true;
  if (["opening", "opening-home", "returning-home"].includes(state.scene.screen ?? "")) return true;
  return gestureAt(state.time,state.reduced,state.scene)!==null;
}
function samePhoneFrame(previous: Props, next: Props) {
  const a = previous.state, b = next.state;
  if(previous.focus?.kind!==next.focus?.kind || previous.focus?.source!==next.focus?.source)return false;
  if (!a.scene.presentation && !b.scene.presentation) return true;
  if (a.sceneVersion !== b.sceneVersion || a.loading !== b.loading || a.playing !== b.playing || a.pendingTime !== b.pendingTime
    || a.reduced !== b.reduced || a.speed !== b.speed || a.muted !== b.muted || a.mediaTime !== b.mediaTime || a.lightsOverride !== b.lightsOverride) return false;
  return !hasPhoneAnimation(a) && !hasPhoneAnimation(b);
}
