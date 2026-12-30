import { drawPng, type Color } from "./png.js";

/** Draws a simple illustrated portrait as a PNG, so no real person's photo is used. */
export function drawAvatar(look: { background: Color; shirt: Color; hair: Color; skin: Color; longHair: boolean }): Buffer {
  const ellipse = (x: number, y: number, cx: number, cy: number, rx: number, ry: number) =>
    ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
  const colorAt = (x: number, y: number): Color => {
    if (ellipse(x, y, 108, 122, 6, 7) || ellipse(x, y, 148, 122, 6, 7)) return [40, 32, 30];
    if (ellipse(x, y, 128, 146, 17, 9) && y > 147) return [170, 70, 65];
    if (ellipse(x, y, 128, 122, 46, 54) && !(ellipse(x, y, 128, 78, 50, 26) && y < 98)) return look.skin;
    if (ellipse(x, y, 128, 100, 56, 52) && y < 122) return look.hair;
    if (look.longHair && ellipse(x, y, 128, 140, 62, 72)) return look.hair;
    if (x > 110 && x < 146 && y > 160 && y < 200) return look.skin;
    if (ellipse(x, y, 128, 262, 92, 74)) return look.shirt;
    return look.background;
  };
  return drawPng(256, 256, colorAt);
}
