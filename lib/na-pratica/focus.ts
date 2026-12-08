const smooth = (value: number) => { const t=Math.max(0,Math.min(1,value));return t*t*(3-2*t); };

export function messageFocusAt(time: number, reduced: boolean, scene: { id: string; start: number }) {
  const kind=scene.id === "notification" ? "notification" : scene.id === "whatsapp" ? "photo" : null;
  if(!kind)return null;
  const age=time-scene.start;
  const from=kind==="notification"?2.45:2.15,holdEnd=kind==="notification"?5:4.65,end=kind==="notification"?5.55:5.15;
  if(age<=from||age>=end)return null;
  const progress=reduced?1:age<from+.55?smooth((age-from)/.55):age<holdEnd?1:1-smooth((age-holdEnd)/(end-holdEnd));
  return {kind,progress,content:reduced?1:smooth(progress/.5),source:1-smooth(progress/.25)} as const;
}
