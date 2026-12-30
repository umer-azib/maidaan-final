import { VenueError } from '../models/venueRepo.js';

const BAD_IMAGE = 'Select a JPEG, PNG or WebP photo under 5 MB.';

/** Checks an uploaded photo by its own first bytes, never by the name or type the client claims. */
export function decodeImage(value: unknown): { data: Buffer; type: string; extension: string } {
  if (typeof value !== 'string' || value.length > 7000000 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) throw new VenueError(400, BAD_IMAGE);
  const data = Buffer.from(value, 'base64');
  const [type, extension] =
    data[0] === 255 && data[1] === 216 && data[2] === 255 ? ['image/jpeg', 'jpg']
    : data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? ['image/png', 'png']
    : data.subarray(0, 4).toString() === 'RIFF' && data.subarray(8, 12).toString() === 'WEBP' ? ['image/webp', 'webp']
    : ['', ''];
  if (!type || data.length > 5242880) throw new VenueError(400, BAD_IMAGE);
  return { data, type, extension };
}
