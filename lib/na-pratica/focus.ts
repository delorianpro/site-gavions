const smooth = (value: number) => { const t=Math.max(0,Math.min(1,value));return t*t*(3-2*t); };

// The narrative clock also reserves the return and the following app gesture.
export const focusTiming = {
  notification: { start: 2.45, enter: .55, holdEnd: 5, end: 5.55 },
  whatsapp: { start: 2.15, enter: .55, holdEnd: 6.7, end: 7.25 },
} as const;

export function messageFocusAt(time: number, reduced: boolean, scene: { id: string; start: number }) {
  const kind=scene.id === "notification" ? "notification" : scene.id === "whatsapp" ? "whatsapp" : null;
  if(!kind)return null;
  const age=time-scene.start, timing=focusTiming[kind];
  if(age<=timing.start||age>=timing.end)return null;
  const progress=reduced?1:age<timing.start+timing.enter?smooth((age-timing.start)/timing.enter):age<timing.holdEnd?1:1-smooth((age-timing.holdEnd)/(timing.end-timing.holdEnd));
  // The moving surface owns the message for this whole interval. Keeping the
  // source in layout but invisible prevents a second visible copy in transit.
  return {kind,progress,content:1,source:0} as const;
}
