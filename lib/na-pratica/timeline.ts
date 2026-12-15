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
  detection: { title: "A Gavions detecta uma pessoa.", detail: "" },
  siren: { title: "A sirene dispara.", detail: "Uma reação para inibir a invasão." },
  floodlight: { title: "Os refletores acendem.", detail: "A cena fica mais nítida." },
  notification: { title: "Seu celular toca, mesmo no silencioso.", detail: "" },
  whatsapp: { title: "Alerta no WhatsApp.", detail: "" },
  playback: { title: "Evidências prontas para baixar em MP4.", detail: "" },
  escape: { title: "A ameaça se afasta.", detail: "" },
  closeAlert: { title: "Controle na palma da mão.", detail: "Silencie a sirene e desligue as luzes." },
  protected: { title: "Sua empresa segue protegida.", detail: "Monitoramento sempre ativo." },
} as const;

export type CaptionId = keyof typeof narrativeContent;
/** Each continuation is one concise phrase; the phone messages carry their own details. */
export const descriptionEntries = {
  detection: [],
  siren: [narrativeContent.siren.detail],
  floodlight: [narrativeContent.floodlight.detail],
  notification: [],
  whatsapp: [],
  playback: [],
  escape: [],
  closeAlert: [narrativeContent.closeAlert.detail],
  protected: [narrativeContent.protected.detail],
} as const satisfies Record<CaptionId, readonly string[]>;
const words = (text: string) => text.trim().split(/\s+/u).length;
export type RevealStyle = "type" | "fade";
export const typingDurationFor = (text: string) => Math.max(.4, text.length / reading.charactersPerSecond);
export const typedCharactersAt = (text: string, elapsed: number, reduced: boolean) => elapsed < 0 ? 0 : reduced ? text.length : Math.min(text.length, Math.floor(elapsed / typingDurationFor(text) * text.length));
export type CaptionBeat = { kind: "title" | "detail"; index: number; text: string; start: number; end: number; typingDuration: number; hold: number; reveal: RevealStyle };
export function captionBeats(id: CaptionId): CaptionBeat[] {
  const titleHold = Math.max(reading.titleVisible, words(narrativeContent[id].title)/reading.wordsPerSecond);
  const title: CaptionBeat = { kind: "title", index: 0, text: narrativeContent[id].title, start: 0, end: reading.fadeIn+titleHold+reading.fadeOut, typingDuration: 0, hold: titleHold, reveal: "fade" };
  const beats = [title];
  let cursor = title.end+reading.gap;
  descriptionEntries[id].forEach((text,index) => {
    const typingDuration = typingDurationFor(text);
    const hold = Math.max(reading.visible, words(text)/reading.wordsPerSecond);
    const end = cursor+typingDuration+hold+reading.fadeOut;
    beats.push({kind: "detail", index: index+1, text, start: cursor, end, typingDuration, hold, reveal: "type"});
    cursor = end+reading.phraseGap;
  });
  return beats;
}
export const captionDurationFor = (id: CaptionId) => captionBeats(id).at(-1)!.end;
const openingCaptionDurationFor = captionDurationFor;
export const parallelContent = { response: "Respostas simultâneas.", detail: "" } as const;
export const parallelTiming = { icons: 0, response: .45, typing: 1.8 } as const;
export const parallelDuration = 2.35;
export const parallelNotice = `Sirene, refletores e notificações. ${parallelContent.response}`;
const openingScenes: readonly NarrativeScene[] = [
  { id: "approach", kind: "video", src: media.intrusion, in: 0, out: sourceEvents.detection, rate: 1 },
  { id: "detection", kind: "video", src: media.intrusion, in: sourceEvents.detection, out: sourceEvents.siren, rate: 1 },
  { id: "reaction", kind: "video", src: media.intrusion, in: sourceEvents.siren, out: sourceEvents.floodlight, rate: reactionRate },
  { id: "reaction-lights", kind: "video", src: media.intrusion, in: sourceEvents.floodlight, out: sourceEvents.cut, rate: reactionRate },
  // Both physical reactions run before reading holds. Never freeze frame 82:
  // that frame predates the floodlight and the siren's red waves.
  { id: "siren-detail", kind: "hold", src: media.intrusion, frame: sourceEvents.lastFrame, duration: sirenCaptionOffset+openingCaptionDurationFor("siren")-sirenVideoDuration-lightsVideoDuration+reading.gap },
  { id: "lights-detail", kind: "hold", src: media.intrusion, frame: sourceEvents.lastFrame, duration: openingCaptionDurationFor("floodlight")+reading.gap },
  { id: "parallel", kind: "hold", src: media.intrusion, frame: sourceEvents.lastFrame, duration: parallelDuration },
];
export const openingTimeline = compileTimeline(openingScenes);
export const openingDuration = openingTimeline.at(-1)!.end;

// One controller owns both video surfaces and all phone animation clocks.
export const phoneEntryTiming = { duration: .65, fade: .6 } as const;
const phoneScenes: readonly NarrativeScene[] = [
  { id: "phone-enter", kind: "interface", screen: "notification", presentation: "phone", equipment: "active", duration: phoneEntryTiming.duration },
  { id: "notification", kind: "interface", screen: "notification", presentation: "phone", equipment: "active", duration: 5.8 },
  { id: "whatsapp", kind: "interface", screen: "whatsapp", presentation: "phone", equipment: "active", duration: 7.7 },
  { id: "open-home", kind: "interface", screen: "opening-home", presentation: "phone", equipment: "active", duration: .85 },
  { id: "home-entry", kind: "interface", screen: "home", presentation: "phone", equipment: "active", duration: 2.4 },
  { id: "open-event", kind: "interface", screen: "opening", presentation: "phone", equipment: "active", duration: .9 },
  { id: "playback", kind: "hold", src: media.intrusion, frame: sourceEvents.lastFrame, presentation: "phone", screen: "player", equipment: "active", duration: Math.max(2.4,captionDurationFor("playback")+captionEventDelay) },
  { id: "escape", kind: "video", src: media.escape, in: 0, out: 83 / 24, rate: 1, presentation: "phone", screen: "player", equipment: "active" },
  { id: "escape-clear", kind: "image", src: media.activePreview, alt: "Galpão Central, sem o suspeito, com sirene e refletor ativos", presentation: "phone", screen: "player", equipment: "active", duration: Math.max(2,captionDurationFor("escape")+captionEventDelay-83/24) },
  { id: "return-home", kind: "interface", screen: "returning-home", presentation: "phone", equipment: "active", duration: .7 },
  { id: "home-alert", kind: "interface", screen: "home", presentation: "phone", equipment: "active", duration: Math.max(2,captionDurationFor("closeAlert")-(.85+2.1+.85)) },
  { id: "silence-alert", kind: "interface", screen: "home", presentation: "phone", equipment: "closed", transitionFrom: "active", duration: .85 },
  { id: "alert-closed", kind: "interface", screen: "home", presentation: "phone", equipment: "closed", duration: 2.1 },
  { id: "lights-off", kind: "interface", screen: "home", presentation: "phone", equipment: "protected", transitionFrom: "closed", duration: .85 },
  { id: "protected", kind: "interface", screen: "home", presentation: "phone", equipment: "protected", duration: Math.max(4.7,captionDurationFor("protected")+.25) },
];
export const closingContent = { detection: "Pessoa detectada.", active: "Proteção acionada.", escape: "Ameaça afastada.", promise: "Segurança que não apenas observa.", response: "Reage!" } as const;
export const summaryTiming = { start: .65, interval: .65, enter: .3, hold: 1, exit: .25 } as const;
export const summaryDuration = summaryTiming.start+2*summaryTiming.interval+summaryTiming.enter+summaryTiming.hold+summaryTiming.exit;
// End on the last entrance's final pose; the signature remains on screen.
export const signatureTiming = { logo: 0, promise: .5, response: 1.35, fade: .4 } as const;
const endingScenes: readonly NarrativeScene[] = [
  { id: "closing-detection", kind: "interface", screen: "home", presentation: "ending", equipment: "protected", duration: summaryTiming.start+summaryTiming.interval },
  { id: "closing-active", kind: "interface", screen: "home", presentation: "ending", equipment: "protected", duration: summaryTiming.interval },
  { id: "closing-escape", kind: "interface", screen: "home", presentation: "ending", equipment: "protected", duration: summaryTiming.enter+summaryTiming.hold+summaryTiming.exit },
  { id: "signature", kind: "interface", screen: "home", presentation: "ending", equipment: "protected", duration: signatureTiming.response+signatureTiming.fade },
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
const detection = openingScene("detection"), reaction = openingScene("reaction"), lights = openingScene("reaction-lights");
export const captionEvents = {
  detection: { mediaTime: sourceEvents.detection, time: detection.start },
  siren: { mediaTime: sourceEvents.sirenWaves, time: reaction.start+(sourceEvents.sirenWaves-sourceEvents.siren)/reactionRate },
  floodlight: { mediaTime: sourceEvents.floodlight, time: lights.start },
} as const;
export const captions = [
  { id: "detection", start: captionEvents.detection.time, end: lights.start-.15, ...narrativeContent.detection },
  { id: "siren", start: captionEvents.siren.time+captionEventDelay, end: captionEvents.siren.time+captionEventDelay+openingCaptionDurationFor("siren"), ...narrativeContent.siren },
  { id: "floodlight", start: openingScene("lights-detail").start, end: openingScene("lights-detail").start+openingCaptionDurationFor("floodlight"), ...narrativeContent.floodlight },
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
  // A title without a continuation leaves after its reading hold. It must not
  // return when an enlarged phone message settles back into the handset.
  // Detection stays over the moving approach until just before illumination.
  if (caption.id === "detection" || beats.at(-1)!.kind === "detail") beats.at(-1)!.end = caption.end-caption.start;
  const age = time-caption.start;
  const phase = beats.find(beat => age >= beat.start && age < beat.end) ?? null;
  if (!phase) return { ...caption, phase: null, entries: [], fullText: "", visibleText: "", typing: false, opacity: 0 };
  const detail = phase.kind === "detail";
  const visible = detail ? typedCharactersAt(phase.text, age-phase.start, reduced) : phase.text.length;
  return { ...caption, phase,
    entries: detail ? [{ index: phase.index, text: phase.text, visible, reveal: phase.reveal }] : [],
    fullText: phase.text, visibleText: phase.text.slice(0,visible),
    typing: !reduced && detail && visible > 0 && visible < phase.text.length,
    opacity: reduced ? 1 : envelope(age,phase.start,phase.end) };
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
  const hasDetail = parallelContent.detail.length > 0;
  const typingStart = parallelTiming.typing;
  const responseEnd = hasDetail ? typingStart-reading.gap : end;
  return { opacity: pose(0), icons: pose(parallelTiming.icons,responseEnd), response: pose(parallelTiming.response,responseEnd), detail: hasDetail ? pose(typingStart) : 0,
    visible: typedCharactersAt(parallelContent.detail,age-typingStart,reduced) };
}

/** Closing poses remain reconstructible at the final frame, including replay. */
export const endingStart = phoneScene("closing-detection").start;
export function endingAt(time: number, reduced: boolean) {
  const scene=sceneAt(time);
  if(scene.presentation!=="ending")return null;
  const age=time-endingStart,local=time-scene.start;
  const signature=scene.id==="signature";
  const phrases=[closingContent.detection,closingContent.active,closingContent.escape].map((text,index)=>{
    const start=summaryTiming.start+index*summaryTiming.interval;
    return { text, green:index===2, opacity:reduced?Number(age>=start):smooth((age-start)/summaryTiming.enter) };
  });
  const text=signature?null:phrases.filter(phrase=>phrase.opacity>0).map(phrase=>phrase.text).join(" ")||closingContent.detection;
  const fade=(from:number)=>reduced?Number(local>=from):smooth((local-from)/signatureTiming.fade);
  return { age, text, phrases, signature, backdrop:reduced?1:smooth(age/.65),
    company:reduced?0:1-smooth((age-1)/Math.min(3,summaryDuration-1)), summaryOpacity:reduced?1:smooth((summaryDuration-age)/summaryTiming.exit),
    logo:fade(signatureTiming.logo),promise:fade(signatureTiming.promise),response:fade(signatureTiming.response) };
}
export const nextScenes: readonly NarrativeScene[] = [];
