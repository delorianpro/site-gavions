import { captions, openingTimeline } from "./timeline";

const siren = captions.find(caption => caption.id === "siren")!.start;
const floodlight = captions.find(caption => caption.id === "floodlight")!.start;
const parallel = openingTimeline.find(scene => scene.id === "parallel")!.start;
const detection = openingTimeline.find(scene => scene.id === "detection")!.start;
const frames = [
  { time: 0, focus: .35, fill: 0 },
  { time: detection, focus: .4, fill: 1 },
  { time: siren - .5, focus: .4, fill: 1 },
  { time: siren + .4, focus: .3, fill: 1 },
  { time: floodlight - .6, focus: .3, fill: 1 },
  { time: floodlight + .3, focus: .75, fill: 1 },
  { time: parallel, focus: .75, fill: 1 },
  { time: parallel + .65, focus: .5, fill: 0 },
];

/** Presentation only: crops the existing camera and tracking together, using
 * the same story clock for playback, pause, seeking and reduced motion. */
export function mobileFramingAt(time: number, reduced: boolean) {
  const index = frames.findIndex(frame => frame.time > time);
  if (index < 0) return frames.at(-1)!;
  if (index === 0) return frames[0];
  const a = frames[index - 1], b = frames[index];
  const t = reduced ? 0 : (time - a.time) / (b.time - a.time);
  const blend = t * t * (3 - 2 * t);
  return { focus: a.focus + (b.focus - a.focus) * blend, fill: a.fill + (b.fill - a.fill) * blend };
}
