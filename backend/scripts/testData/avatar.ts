import zlib from "node:zlib";

type Color = [number, number, number];
const SIZE = 256;

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(zlib.crc32(body), body.length + 4);
  return out;
}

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
  const rows = Buffer.alloc(SIZE * (SIZE * 3 + 1));
  let at = 0;
  for (let y = 0; y < SIZE; y++) {
    at++;
    for (let x = 0; x < SIZE; x++) {
      const samples = [0.25, 0.75].flatMap((dy) => [0.25, 0.75].map((dx) => colorAt(x + dx, y + dy)));
      for (let c = 0; c < 3; c++) rows[at++] = Math.round(samples.reduce((sum, s) => sum + s[c], 0) / 4);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(SIZE, 0);
  header.writeUInt32BE(SIZE, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", zlib.deflateSync(rows)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
