import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(__dirname, '../extension/public/icon');
const SIZES = [16, 32, 48, 96, 128];

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let i = 0; i < 8; i += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function encodePng(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function lerp(a, b, t) {
  const c = Math.max(0, Math.min(1, t));
  return a + (b - a) * c;
}

function lerpColor(c1, c2, t) {
  return [
    lerp(c1[0], c2[0], t),
    lerp(c1[1], c2[1], t),
    lerp(c1[2], c2[2], t),
  ];
}

function blendOver(bg, fg, alpha) {
  const a = Math.max(0, Math.min(1, alpha));
  return [
    bg[0] * (1 - a) + fg[0] * a,
    bg[1] * (1 - a) + fg[1] * a,
    bg[2] * (1 - a) + fg[2] * a,
  ];
}

function sdRoundedRect(x, y, cx, cy, hw, hh, r) {
  const qx = Math.abs(x - cx) - hw + r;
  const qy = Math.abs(y - cy) - hh + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

function sdSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const h = Math.max(0, Math.min(1, (pax * bax + pay * bay) / (bax * bax + bay * bay)));
  return Math.hypot(pax - bax * h, pay - bay * h);
}

/**
 * Signed distance to a rounded triangle (negative inside, positive outside).
 * Vertices (ax,ay), (bx,by), (cx,cy) in CCW or CW order, corner rounding radius `r`.
 */
function sdRoundedTriangle(px, py, ax, ay, bx, by, cx, cy, r) {
  const d1 = sdSegment(px, py, ax, ay, bx, by);
  const d2 = sdSegment(px, py, bx, by, cx, cy);
  const d3 = sdSegment(px, py, cx, cy, ax, ay);
  const minEdge = Math.min(d1, d2, d3);

  const s1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
  const s2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
  const s3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
  const inside = (s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0);
  return (inside ? -minEdge : minEdge) - r;
}

function rotatePoint(x, y, pivotX, pivotY, deg) {
  const rad = (-deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = x - pivotX;
  const dy = y - pivotY;
  return [pivotX + dx * cos - dy * sin, pivotY + dx * sin + dy * cos];
}

/**
 * Renders the T2-A Pure Amber SubJump icon matching Android ic_launcher_background/foreground:
 * - Full-bleed rounded-square container: deep graphite upper card (#282D3A -> #12151C)
 *   + pure amber lower dock (#FCD34D -> #D97706) along a sloped horizon
 * - White sloped progress track + dark-centered white-ringed playhead orb on the horizon
 * - Large -12 deg tilted pure-white Play triangle with an amber kinetic Jump echo wing
 */
function renderIcon(size) {
  const samples = size <= 32 ? 6 : 4;
  const data = Buffer.alloc(size * size * 4);
  const aa = 1 / (size * 1.15);

  const graphiteTop = [0x28, 0x2d, 0x3a];
  const graphiteBot = [0x12, 0x15, 0x1c];
  const amberTop = [0xfc, 0xd3, 0x4d];
  const amberMid = [0xf5, 0x9e, 0x0b];
  const amberBot = [0xd9, 0x77, 0x06];
  const outlineDark = [0x1b, 0x1f, 0x29];

  // Horizon line y(x) sloping slightly upward from left to right (matches T2-A)
  const horizonY = (x) => 0.775 - 0.055 * x;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let accR = 0;
      let accG = 0;
      let accB = 0;
      let accA = 0;

      for (let sy = 0; sy < samples; sy += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const px = (x + (sx + 0.5) / samples) / size;
          const py = (y + (sy + 0.5) / samples) / size;

          const containerD = sdRoundedRect(px, py, 0.5, 0.5, 0.48, 0.48, 0.22);
          if (containerD > aa) continue;
          const containerAlpha = Math.max(0, Math.min(1, 0.5 - containerD / (2 * aa)));

          // 1) Base amber lower dock
          const ambT = (px * 0.45 + (py - 0.55) * 1.35);
          let col = ambT < 0.5
            ? lerpColor(amberTop, amberMid, ambT * 2)
            : lerpColor(amberMid, amberBot, (ambT - 0.5) * 2);

          // 2) Deep graphite upper card above the sloped horizon
          const hy = horizonY(px);
          const cardD = py - hy;
          if (cardD < aa) {
            const cardAlpha = Math.max(0, Math.min(1, 0.5 - cardD / (2 * aa)));
            let gCol = lerpColor(graphiteTop, graphiteBot, px * 0.35 + py * 0.85);
            // Subtle -12 deg watermark diagonal stripes on dark graphite card
            const [, wy] = rotatePoint(px, py, 0.5, 0.5, -12);
            const band = Math.abs(((wy * 4.2) % 1 + 1) % 1 - 0.5);
            if (band < 0.14) {
              gCol = blendOver(gCol, [255, 255, 255], 0.035);
            }
            col = blendOver(col, gCol, cardAlpha);
          }

          // 3) White progress track along the sloped horizon up to playhead orb (x = 0.72)
          const trackD = sdSegment(px, py, 0.02, horizonY(0.02), 0.71, horizonY(0.71)) - 0.017;
          if (trackD < aa) {
            const a = Math.max(0, Math.min(1, 0.5 - trackD / (2 * aa)));
            col = blendOver(col, [255, 255, 255], a);
          }

          // 4) Playhead orb on the horizon at x = 0.71
          const orbX = 0.71;
          const orbY = horizonY(orbX);
          const orbDist = Math.hypot(px - orbX, py - orbY);
          const orbOuterR = 0.056;
          const orbInnerR = 0.034;
          if (orbDist < orbOuterR + aa) {
            const outerA = Math.max(0, Math.min(1, (orbOuterR - orbDist) / (2 * aa) + 0.5));
            col = blendOver(col, [255, 255, 255], outerA);
            if (orbDist < orbInnerR + aa) {
              const innerA = Math.max(0, Math.min(1, (orbInnerR - orbDist) / (2 * aa) + 0.5));
              col = blendOver(col, outlineDark, innerA);
            }
          }

          // 5) Amber kinetic Jump echo wing behind main white Play triangle (-12 deg)
          const [ax, ay] = rotatePoint(px, py, 0.56, 0.49, -12);
          const amberTriD = sdRoundedTriangle(ax, ay, 0.42, 0.28, 0.42, 0.68, 0.75, 0.48, 0.048);
          if (amberTriD < aa) {
            const a = Math.max(0, Math.min(1, 0.5 - amberTriD / (2 * aa)));
            const wingCol = lerpColor(amberTop, amberBot, (ax - 0.36) * 1.4 + (ay - 0.25) * 1.1);
            col = blendOver(col, wingCol, a);
          }

          // 6) Soft drop shadow under main tilted Play triangle
          const [sxP, syP] = rotatePoint(px, py, 0.47, 0.525, -12);
          const shadowD = sdRoundedTriangle(sxP, syP, 0.31, 0.28, 0.31, 0.73, 0.69, 0.505, 0.055);
          if (shadowD < 0.045) {
            const sAlpha = Math.max(0, Math.min(1, (0.045 - shadowD) / 0.06)) * 0.34;
            col = blendOver(col, [9, 11, 16], sAlpha);
          }

          // 7) Main pure-white -12 deg tilted Play triangle protruding across the horizon
          const [wx, wy] = rotatePoint(px, py, 0.47, 0.50, -12);
          const whiteTriD = sdRoundedTriangle(wx, wy, 0.31, 0.275, 0.31, 0.725, 0.69, 0.50, 0.055);
          const strokeHalf = 0.028;
          if (whiteTriD < strokeHalf + aa) {
            const strokeA = Math.max(0, Math.min(1, (strokeHalf - whiteTriD) / (2 * aa) + 0.5));
            col = blendOver(col, outlineDark, strokeA);
          }
          if (whiteTriD < aa) {
            const fillA = Math.max(0, Math.min(1, 0.5 - whiteTriD / (2 * aa)));
            const wCol = lerpColor([255, 255, 255], [242, 244, 247], (wx + wy - 0.55) * 0.9);
            col = blendOver(col, wCol, fillA);
          }

          accR += col[0] * containerAlpha;
          accG += col[1] * containerAlpha;
          accB += col[2] * containerAlpha;
          accA += containerAlpha;
        }
      }

      const total = samples * samples;
      const index = (y * size + x) * 4;
      if (accA > 0) {
        data[index] = Math.round(accR / accA);
        data[index + 1] = Math.round(accG / accA);
        data[index + 2] = Math.round(accB / accA);
        data[index + 3] = Math.round((accA / total) * 255);
      }
    }
  }
  return encodePng(size, size, data);
}

mkdirSync(outDir, { recursive: true });
for (const size of SIZES) {
  const file = resolve(outDir, `${size}.png`);
  writeFileSync(file, renderIcon(size));
  console.log(`icon ${size} -> ${file}`);
}
