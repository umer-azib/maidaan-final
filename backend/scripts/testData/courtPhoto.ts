import type { Sport } from "../../src/models/supabaseRepo.js";
import { drawPng, type Color } from "./png.js";

const WIDTH = 640, HEIGHT = 360;
const GROUND: Record<Sport, { outside: Color; court: Color }> = {
  cricket: { outside: [92, 148, 74], court: [204, 178, 128] },
  football: { outside: [46, 104, 58], court: [70, 142, 76] },
  padel: { outside: [40, 58, 84], court: [44, 108, 176] },
  badminton: { outside: [120, 74, 52], court: [58, 128, 98] },
};

/** Draws a court from above, so no photo of a real place is used for a demo listing. */
export function drawCourt(sport: Sport): Buffer {
  const { outside, court } = GROUND[sport];
  // The cricket pitch is a narrow strip. The other courts fill most of the picture.
  const [left, top] = sport === "cricket" ? [150, 145] : [70, 50];
  const right = WIDTH - left, bottom = HEIGHT - top, line = 5;
  const near = (value: number, target: number) => Math.abs(value - target) < line / 2;
  return drawPng(WIDTH, HEIGHT, (x, y) => {
    if (x < left || x > right || y < top || y > bottom) return outside;
    const border = x < left + line || x > right - line || y < top + line || y > bottom - line;
    const middle = near(x, WIDTH / 2);
    const inside = {
      cricket: near(x, left + 45) || near(x, right - 45),
      football: middle || Math.abs(Math.hypot(x - WIDTH / 2, y - HEIGHT / 2) - 48) < line / 2,
      padel: middle || near(x, left + 85) || near(x, right - 85) || (near(y, HEIGHT / 2) && x > left + 85 && x < right - 85),
      badminton: middle || near(y, top + 26) || near(y, bottom - 26) || near(x, WIDTH / 2 - 70) || near(x, WIDTH / 2 + 70),
    }[sport];
    return border || inside ? [246, 246, 240] : court;
  });
}
