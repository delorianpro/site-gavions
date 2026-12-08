/** All times in seconds. Media out points are exclusive; holds name an exact frame. */
export type EquipmentState = "active" | "closed" | "protected";
export type NarrativeScene = { id: string; presentation?: "phone" | "ending"; screen?: string; equipment?: EquipmentState; transitionFrom?: EquipmentState } & (
  | { kind: "video"; src: string; in: number; out: number; rate: number }
  | { kind: "hold"; src: string; frame: number; duration: number }
  | { kind: "image"; src: string; duration: number; alt: string }
  | { kind: "interface"; screen: string; duration: number }
);
export type TimedScene = NarrativeScene & { start: number; end: number };

export function compileTimeline(scenes: readonly NarrativeScene[]): TimedScene[] {
  let cursor = 0;
  return scenes.map(scene => {
    const duration = scene.kind === "video" ? (scene.out - scene.in) / scene.rate : scene.duration;
    if (!Number.isFinite(duration) || duration <= 0 || (scene.kind === "video" && scene.rate <= 0)) throw new Error(`Invalid narrative scene: ${scene.id}`);
    const start = cursor;
    cursor += duration;
    return { ...scene, start, end: cursor };
  });
}

export const media = {
  intrusion: "/assets/na-pratica/tentativa-invasao.mp4",
  escape: "/assets/na-pratica/fuga-suspeito.mp4",
  protected: "/assets/na-pratica/empresa-protegida.png",
  active: "/assets/na-pratica/empresa-alerta-ativo.png",
  closed: "/assets/na-pratica/empresa-alerta-encerrado.png",
  poster: "/assets/na-pratica/derived/empresa-protegida.webp",
  photo: "/assets/na-pratica/derived/ocorrencia-0214.webp",
  export: "/assets/na-pratica/derived/ocorrencia-0214.mp4",
  activePreview: "/assets/na-pratica/derived/empresa-alerta-ativo.webp",
  closedPreview: "/assets/na-pratica/derived/empresa-alerta-encerrado.webp",
} as const;

// Audited source frames at 24 fps: siren LED 78, first red wave 91,
// floodlight 83. The red waves must be visible before the siren title.
// Stop before frame 103; freeze frame 102. Later frames repeat the climb.
export const sourceEvents = { detection: 36 / 24, siren: 78 / 24, sirenWaves: 91 / 24, floodlight: 83 / 24, lastFrame: 102 / 24, cut: 103 / 24 } as const;
export const captionEventDelay = .25;

// Titles and complete phrases get their own reading time, from the one narrative
// clock. Typing overlaps the entry fade; it never replaces the full-text hold.
export const reading = { fadeIn: .3, fadeOut: .25, gap: .1, phraseGap: .16, visible: 1.65, titleVisible: 1.35, charactersPerSecond: 46, wordsPerSecond: 3.6 } as const;
const reactionRate = .25;
const sirenVideoDuration = (sourceEvents.floodlight - sourceEvents.siren) / reactionRate;
const lightsVideoDuration = (sourceEvents.cut - sourceEvents.floodlight) / reactionRate;
const sirenCaptionOffset = (sourceEvents.sirenWaves-sourceEvents.siren)/reactionRate+captionEventDelay;

export const narrativeContent = {
  detection: { title: "Pessoa reconhecida no portão.", detail: "A IA confirma que é uma pessoa, não um gato nem uma sombra." },
  siren: { title: "A sirene dispara.", detail: "Pelo tempo que você configurar. Quem tenta invadir sabe que foi detectado." },
  floodlight: { title: "Os refletores acendem.", detail: "A área fica iluminada e a gravação, mais nítida." },
  active: { title: "Proteção acionada.", detail: "Empresa Modelo · Entrada principal" },
  notification: { title: "Seu celular toca, mesmo no silencioso.", detail: "Alerta crítico com o local. Um toque abre o vídeo do momento." },
  whatsapp: { title: "WhatsApp com foto.", detail: "O que foi detectado, a câmera, o horário e o link para o painel." },
  playback: { title: "Vídeo pronto para a polícia e o seguro.", detail: "Baixe o trecho do alerta em MP4 direto no celular." },
  escape: { title: "A ameaça se afasta.", detail: "A proteção ativa ajuda a inibir a tentativa de invasão." },
  closeAlert: { title: "O controle está em suas mãos.", detail: "Encerre o alerta e desligue os refletores diretamente pelo aplicativo." },
  protected: { title: "Sua empresa continua protegida.", detail: "O monitoramento inteligente permanece ativo." },
} as const;

export type CaptionId = keyof typeof narrativeContent;
/** The entries join back to the approved copy exactly, including punctuation. */
export const descriptionEntries = {
  detection: ["A IA confirma que é uma pessoa,", "não um gato nem uma sombra."],
  siren: ["Pelo tempo que você configurar.", "Quem tenta invadir sabe que foi detectado."],
  floodlight: ["A área fica iluminada", "e a gravação, mais nítida."],
  active: ["Empresa Modelo · Entrada principal"],
  notification: ["Alerta crítico com o local.", "Um toque abre o vídeo do momento."],
  whatsapp: ["O que foi detectado, a câmera,", "o horário e o link para o painel."],
  playback: ["Baixe o trecho do alerta em MP4", "direto no celular."],
  escape: ["A proteção ativa ajuda a inibir", "a tentativa de invasão."],
  closeAlert: ["Encerre o alerta", "e desligue os refletores diretamente pelo aplicativo."],
  protected: ["O monitoramento inteligente", "permanece ativo."],
} as const satisfies Record<CaptionId, readonly string[]>;
const words = (text: string) => text.trim().split(/\s+/u).length;
export type RevealStyle = "type" | "groups" | "fade" | "technical";
export type CaptionBeat = { kind: "title" | "detail"; index: number; text: string; start: number; end: number; typingDuration: number; hold: number; reveal: RevealStyle };
export function captionBeats(id: CaptionId): CaptionBeat[] {
  const titleHold = Math.max(reading.titleVisible, words(narrativeContent[id].title)/reading.wordsPerSecond);
  const title: CaptionBeat = { kind: "title", index: 0, text: narrativeContent[id].title, start: 0, end: reading.fadeIn+titleHold+reading.fadeOut, typingDuration: 0, hold: titleHold, reveal: "fade" };
  const beats = [title];
  // The enlarged notification/photo owns the middle of these scenes. The
  // approved description follows its return, rather than playing behind it.
  let cursor = id === "notification" ? 5.5 : id === "whatsapp" ? 5.15 : title.end+reading.gap;
  descriptionEntries[id].forEach((text,index) => {
    const reveal: RevealStyle = id === "active" ? "technical" : index===0 ? "type" : text.length<24 ? "fade" : "groups";
    const typingDuration = reveal === "type" ? Math.max(.4,text.length/reading.charactersPerSecond) : reveal === "groups" ? Math.ceil(words(text)/3)*.16 : .25;
    beats.push({kind: "detail", index: index+1, text, start: cursor, end: 0, typingDuration, hold: 0, reveal});
    cursor += typingDuration+reading.phraseGap;
  });
  const hold = Math.max(reading.visible,...descriptionEntries[id].map(text=>words(text)/reading.wordsPerSecond));
  const end = cursor-reading.phraseGap+hold+reading.fadeOut;
  for (const beat of beats.slice(1)) { beat.end = end; beat.hold = end-beat.start-beat.typingDuration-reading.fadeOut; }
  return beats;
}
export const captionDurationFor = (id: CaptionId) => captionBeats(id).at(-1)!.end;
const openingCaptionDurationFor = captionDurationFor;
export const parallelDuration = 5.9;
export const parallelContent = { detection: "Uma única detecção.", response: "Respostas simultâneas.", detail: "Um acionamento não precisa esperar pelo outro." } as const;
export const parallelTiming = { introductionEnd: 1.4, icons: 1.45, response: 1.9, typing: 2.45 } as const;
export const parallelNotice = `${parallelContent.detection} Sirene, refletores e notificações. ${parallelContent.response} ${parallelContent.detail}`;
const openingScenes: readonly NarrativeScene[] = [
  { id: "approach", kind: "video", src: media.intrusion, in: 0, out: sourceEvents.detection, rate: 1 },
  { id: "detection", kind: "hold", src: media.intrusion, frame: sourceEvents.detection, duration: captionEventDelay+openingCaptionDurationFor("detection") },
  { id: "gate", kind: "video", src: media.intrusion, in: sourceEvents.detection, out: sourceEvents.siren, rate: 1 },
  { id: "reaction", kind: "video", src: media.intrusion, in: sourceEvents.siren, out: sourceEvents.floodlight, rate: reactionRate },
  { id: "reaction-lights", kind: "video", src: media.intrusion, in: sourceEvents.floodlight, out: sourceEvents.cut, rate: reactionRate },
  // Both physical reactions run before reading holds. Never freeze frame 82:
  // that frame predates the floodlight and the siren's red waves.
  { id: "siren-detail", kind: "hold", src: media.intrusion, frame: sourceEvents.lastFrame, duration: sirenCaptionOffset+openingCaptionDurationFor("siren")-sirenVideoDuration-lightsVideoDuration+reading.gap },
  { id: "lights-detail", kind: "hold", src: media.intrusion, frame: sourceEvents.lastFrame, duration: openingCaptionDurationFor("floodlight")+reading.gap },
  { id: "parallel", kind: "hold", src: media.intrusion, frame: sourceEvents.lastFrame, duration: parallelDuration },
  { id: "active", kind: "hold", src: media.intrusion, frame: sourceEvents.lastFrame, duration: captionDurationFor("active") },
];
export const openingTimeline = compileTimeline(openingScenes);
export const openingDuration = openingTimeline.at(-1)!.end;

// One controller owns both video surfaces and all phone animation clocks.
const phoneScenes: readonly NarrativeScene[] = [
  { id: "phone-enter", kind: "interface", screen: "notification", presentation: "phone", equipment: "active", duration: 1 },
  { id: "notification", kind: "interface", screen: "notification", presentation: "phone", equipment: "active", duration: Math.max(8.5,captionDurationFor("notification")+captionEventDelay) },
  { id: "whatsapp", kind: "interface", screen: "whatsapp", presentation: "phone", equipment: "active", duration: Math.max(8.4,captionDurationFor("whatsapp")+captionEventDelay) },
  { id: "open-home", kind: "interface", screen: "opening-home", presentation: "phone", equipment: "active", duration: .85 },
  { id: "home-entry", kind: "interface", screen: "home", presentation: "phone", equipment: "active", duration: 2.4 },
  { id: "open-event", kind: "interface", screen: "opening", presentation: "phone", equipment: "active", duration: .9 },
  { id: "playback", kind: "hold", src: media.intrusion, frame: sourceEvents.lastFrame, presentation: "phone", screen: "player", equipment: "active", duration: Math.max(6.2,captionDurationFor("playback")+captionEventDelay) },
  { id: "escape", kind: "video", src: media.escape, in: 0, out: 83 / 24, rate: 1, presentation: "phone", screen: "player", equipment: "active" },
  { id: "escape-clear", kind: "image", src: media.activePreview, alt: "Empresa Modelo, sem o suspeito, com sirene e refletor ativos", presentation: "phone", screen: "player", equipment: "active", duration: Math.max(2,captionDurationFor("escape")+captionEventDelay-83/24) },
  { id: "return-home", kind: "interface", screen: "returning-home", presentation: "phone", equipment: "active", duration: .7 },
  { id: "home-alert", kind: "interface", screen: "home", presentation: "phone", equipment: "active", duration: 3.4 },
  { id: "silence-alert", kind: "interface", screen: "home", presentation: "phone", equipment: "closed", transitionFrom: "active", duration: .85 },
  { id: "alert-closed", kind: "interface", screen: "home", presentation: "phone", equipment: "closed", duration: 2.1 },
  { id: "lights-off", kind: "interface", screen: "home", presentation: "phone", equipment: "protected", transitionFrom: "closed", duration: .85 },
  { id: "protected", kind: "interface", screen: "home", presentation: "phone", equipment: "protected", duration: Math.max(5.2,captionDurationFor("protected")+.3) },
];
export const closingContent = { detection: "Pessoa detectada.", active: "Proteção acionada.", escape: "Ameaça afastada.", promise: "Segurança que não apenas observa.", response: "Reage." } as const;
const endingScenes: readonly NarrativeScene[] = [
  { id: "closing-detection", kind: "interface", screen: "home", presentation: "ending", equipment: "protected", duration: 2.4 },
  { id: "closing-active", kind: "interface", screen: "home", presentation: "ending", equipment: "protected", duration: 1.9 },
  { id: "closing-escape", kind: "interface", screen: "home", presentation: "ending", equipment: "protected", duration: 2.1 },
  { id: "signature", kind: "interface", screen: "home", presentation: "ending", equipment: "protected", duration: 4 },
];
export const timeline = compileTimeline([...openingScenes, ...phoneScenes, ...endingScenes]);
export const duration = timeline.at(-1)!.end;
export const phoneScene = (id: string) => timeline.find(scene => scene.id === id)!;
export const equipmentImages = { active: media.activePreview, closed: media.closedPreview, protected: media.poster } as const;

/** Product flow confirmed by the user: WhatsApp -> home in alert mode ->
 * Últimos alertas -> player; silencing returns to green without a confirmation.
 * The native notification destination remains unconfirmed and is not simulated.
 */
export const flowEvidence = { nativeDestination: "unconfirmed", whatsappDestination: "home-alert", openEventVerified: true, silenceProcedureVerified: true } as const;

export function sceneAt(time: number, scenes = timeline) {
  return scenes.find(scene => time < scene.end) ?? scenes[scenes.length - 1];
}
export function mediaTimeAt(scene: TimedScene, time: number) {
  if (scene.kind === "hold") return scene.frame;
  if (scene.kind === "video") return Math.min(scene.out - 1 / 24, scene.in + Math.max(0, time - scene.start) * scene.rate);
  return 0;
}

const openingScene = (id: string) => openingTimeline.find(scene=>scene.id===id)!;
const detection = openingScene("detection"), reaction = openingScene("reaction"), lights = openingScene("reaction-lights"), active = openingScene("active");
export const captionEvents = {
  detection: { mediaTime: sourceEvents.detection, time: detection.start },
  siren: { mediaTime: sourceEvents.sirenWaves, time: reaction.start+(sourceEvents.sirenWaves-sourceEvents.siren)/reactionRate },
  floodlight: { mediaTime: sourceEvents.floodlight, time: lights.start },
} as const;
export const captions = [
  { id: "detection", start: captionEvents.detection.time+captionEventDelay, end: detection.end, ...narrativeContent.detection },
  { id: "siren", start: captionEvents.siren.time+captionEventDelay, end: captionEvents.siren.time+captionEventDelay+openingCaptionDurationFor("siren"), ...narrativeContent.siren },
  { id: "floodlight", start: openingScene("lights-detail").start, end: openingScene("lights-detail").start+openingCaptionDurationFor("floodlight"), ...narrativeContent.floodlight },
  { id: "active", start: active.start, end: openingDuration + 1, ...narrativeContent.active },
  { id: "notification", start: phoneScene("notification").start+captionEventDelay, end: phoneScene("notification").end, ...narrativeContent.notification },
  { id: "whatsapp", start: phoneScene("whatsapp").start+captionEventDelay, end: phoneScene("whatsapp").end, ...narrativeContent.whatsapp },
  { id: "playback", start: phoneScene("playback").start+captionEventDelay, end: phoneScene("playback").end, ...narrativeContent.playback },
  { id: "escape", start: phoneScene("escape").start+captionEventDelay, end: phoneScene("escape-clear").end, ...narrativeContent.escape },
  { id: "closeAlert", start: phoneScene("home-alert").start, end: phoneScene("protected").start, ...narrativeContent.closeAlert },
  { id: "protected", start: phoneScene("protected").start, end: phoneScene("protected").end, ...narrativeContent.protected },
] as const;

/** Seeking, pausing and reduced motion use the same deterministic text pose.
 * No timeouts, setInterval, CSS animation clocks or per-character live messages. */
export function captionAt(time: number, reduced: boolean, presentedMediaTime = mediaTimeAt(sceneAt(time),time)) {
  const caption = captions.find(c => time >= c.start && time < c.end);
  if (!caption) return null;
  // The expanded story clock alone is insufficient while decoding/seeking.
  // A cue can be reconstructed only after its source action is on screen.
  if (caption.id in captionEvents && presentedMediaTime+1e-5 < captionEvents[caption.id as keyof typeof captionEvents].mediaTime) return null;
  const beats = captionBeats(caption.id);
  for (const beat of beats.slice(1)) beat.end = caption.end-caption.start;
  const age = time-caption.start;
  const phase = beats.findLast(beat => age >= beat.start && age < beat.end) ?? null;
  const entries = beats.slice(1).map(beat=>{
    const elapsed = age-beat.start;
    let visible = 0;
    if (elapsed>=0) {
      if (reduced || beat.reveal === "fade" || beat.reveal === "technical") visible=beat.text.length;
      else if (beat.reveal === "type") visible=Math.min(beat.text.length,Math.floor(elapsed/beat.typingDuration*beat.text.length));
      else {
        const groups = [...beat.text.matchAll(/(?:\S+\s*){1,3}/gu)];
        const count = Math.min(groups.length,Math.floor(elapsed/.16)+1);
        visible = count>0 ? groups.slice(0,count).map(group=>group[0]).join("").length : 0;
      }
    }
    const groups=[...beat.text.matchAll(/(?:\S+\s*){1,3}/gu)].map((group,index)=>({text:group[0],opacity:elapsed<0?0:reduced?1:smooth((elapsed-index*.16)/.2)}));
    return {text:beat.text,visible,reveal:beat.reveal,groups,opacity:elapsed<0?0:reduced?1:smooth(elapsed/(beat.reveal === "groups"?.22:.3))};
  });
  if (!phase) return { ...caption, phase: null, entries, fullText: "", visibleText: "", typing: false, opacity: 0 };
  const detail = phase.kind === "detail";
  const fullText = detail ? caption.detail : phase.text;
  const visibleText = detail ? entries.map(entry=>entry.text.slice(0,entry.visible)).filter(Boolean).join(" ") : phase.text;
  return { ...caption, phase, entries, fullText, visibleText, typing: !reduced && detail && entries.some(entry=>entry.reveal === "type" && entry.visible>0 && entry.visible<entry.text.length),
    opacity: reduced ? 1 : envelope(age,detail ? beats[1].start : phase.start,phase.end) };
}

const smooth = (value: number) => { const t = Math.max(0,Math.min(1,value)); return t*t*(3-2*t); };
function envelope(age: number, start: number, end: number) {
  return Math.min(smooth((age-start)/reading.fadeIn),smooth((end-age)/reading.fadeOut));
}
/** All three icons share a single pose, derived solely from the narrative clock. */
export function parallelAt(time: number, reduced: boolean) {
  const scene = openingTimeline.find(scene=>scene.id === "parallel")!;
  if (time < scene.start || time >= scene.end) return null;
  const age = time-scene.start, end = scene.end-scene.start;
  const pose = (start: number, until = end) => reduced ? Number(age>=start&&age<until) : envelope(age,start,until);
  const typingStart = parallelTiming.typing;
  return { opacity: pose(0), detection: pose(0,parallelTiming.introductionEnd), icons: pose(parallelTiming.icons), response: pose(parallelTiming.response), detail: pose(typingStart),
    visible: age < typingStart ? 0 : reduced ? parallelContent.detail.length : Math.min(parallelContent.detail.length,Math.floor((age-typingStart)*reading.charactersPerSecond)) };
}

/** Closing poses remain reconstructible at the final frame, including replay. */
export const endingStart = phoneScene("closing-detection").start;
export function endingAt(time: number, reduced: boolean) {
  const scene=sceneAt(time);
  if(scene.presentation!=="ending")return null;
  const age=time-endingStart,local=time-scene.start;
  const text=scene.id==="closing-detection"?closingContent.detection:scene.id==="closing-active"?closingContent.active:scene.id==="closing-escape"?closingContent.escape:null;
  const start=scene.id==="closing-detection"?.65:0;
  const fade=(from:number)=>reduced?Number(local>=from):smooth((local-from)/.4);
  return { age, text, green:scene.id==="closing-escape", signature:scene.id==="signature", backdrop:reduced?1:smooth(age/.65),
    company:reduced?0:1-smooth((age-1)/3), opacity:text?(reduced?Number(local>=start):envelope(local,start,scene.end-scene.start)):1,
    logo:fade(0),promise:fade(.5),response:fade(1.35) };
}
export const nextScenes: readonly NarrativeScene[] = [];
