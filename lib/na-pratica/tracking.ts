/** Manual body bounds against the 1280×720 source, sampled every 3–6 frames.
 * Normalized to the uncropped video. Linear interpolation avoids overshoot.
 * Includes hands and shoes. No inference/model/network work in the browser.
 */
const keys = [
  [36, 404, 286, 582, 700],
  [39, 415, 296, 628, 697],
  [42, 432, 307, 648, 694],
  [45, 490, 307, 690, 696],
  [48, 535, 300, 705, 695],
  [51, 560, 292, 718, 685],
  [54, 578, 302, 710, 666],
  [57, 590, 297, 720, 658],
  [60, 600, 295, 736, 649],
  [63, 605, 293, 744, 635],
  [66, 607, 292, 753, 624],
  [69, 608, 290, 759, 616],
  [72, 609, 290, 763, 615],
  [75, 610, 290, 766, 618],
  [78, 611, 290, 771, 624],
  [81, 611, 288, 775, 628],
  [84, 612, 287, 778, 629],
  [87, 612, 288, 779, 625],
  [90, 613, 290, 780, 622],
  [93, 613, 290, 780, 620],
  [96, 614, 291, 782, 619],
  [99, 614, 290, 783, 618],
  [102, 614, 291, 784, 618],
].map(([frame, left, top, right, bottom]) => ({ time: frame / 24, x: left / 1280, y: top / 720, w: (right - left) / 1280, h: (bottom - top) / 720 }));

export function personBounds(time: number) {
  const rightIndex = keys.findIndex(key => key.time >= time);
  if (rightIndex <= 0) return rightIndex === 0 ? keys[0] : keys[keys.length - 1];
  const a = keys[rightIndex - 1], b = keys[rightIndex];
  const mix = (time - a.time) / (b.time - a.time);
  return { x: a.x + (b.x - a.x) * mix, y: a.y + (b.y - a.y) * mix, w: a.w + (b.w - a.w) * mix, h: a.h + (b.h - a.h) * mix };
}
