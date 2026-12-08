export const gestureScenes = ["whatsapp", "home-entry", "playback", "escape-clear", "home-alert", "alert-closed"] as const;
export type GestureScene = typeof gestureScenes[number];
export const gestureDuration = 1.8;
const smooth = (value: number) => { const t = Math.max(0,Math.min(1,value)); return t*t*(3-2*t); };

/** The same story time drives approach, press, response and release. There are
 * no timers or CSS animation clocks; seeking recreates every part of the pose. */
export function gestureAt(time: number, reduced: boolean, scene: { id: string; end: number }) {
  const end = scene.end;
  const age = time-(end-gestureDuration);
  if (reduced || !gestureScenes.some(id=>id===scene.id) || age<0 || time>=end) return null;
  const arrival = smooth((age-.3)/.35);
  const press = smooth((age-1.18)/.1)*(1-smooth((age-1.6)/.14));
  return {
    highlight: smooth(age/.2)*smooth((gestureDuration-age)/.16),
    opacity: arrival*smooth((gestureDuration-age)/.22),
    x: (1-arrival)*14,
    y: (1-arrival)*18,
    scale: 1-.1*press,
    pressed: age>=1.18 && age<1.72,
    waves: [0,.14].map(delay=>{
      const progress = (age-1.18-delay)/(.62-delay);
      return { opacity: progress<0 || progress>=1 ? 0 : .75*(1-progress), scale: .65+Math.max(0,Math.min(1,progress))*1.05 };
    }),
  };
}
