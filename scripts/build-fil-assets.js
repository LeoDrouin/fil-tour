/**
 * Builds every runtime image derived from the canonical Fil artwork in
 * assets/fil/source. The source files are never modified: this script only
 * resizes and composes them (app icon, splash, adaptive icon, favicon).
 *
 * Usage: node scripts/build-fil-assets.js
 */
const path = require('path');
const sharp = require('sharp');

const root = path.resolve(__dirname, '..');
const src = (name) => path.join(root, 'assets/fil/source', name);
const out = (name) => path.join(root, 'assets', name);

const INK = '#0B0A0F';

function glowBackground(size, strength = 0.38) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
    <defs>
      <radialGradient id="g" cx="50%" cy="58%" r="55%">
        <stop offset="0%" stop-color="#6B3FD1" stop-opacity="${strength}"/>
        <stop offset="60%" stop-color="#2A1650" stop-opacity="${strength / 2.5}"/>
        <stop offset="100%" stop-color="${INK}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="100%" height="100%" fill="${INK}"/>
    <rect width="100%" height="100%" fill="url(#g)"/>
  </svg>`;
  return sharp(Buffer.from(svg)).png();
}

async function main() {
  // Runtime art: same image, sized for up to ~3x density at the largest use.
  await sharp(src('fil-idle.png')).resize({ width: 600 }).png({ compressionLevel: 9 }).toFile(out('fil/fil-sit.png'));
  await sharp(src('fil-peek.png')).resize({ width: 600 }).png({ compressionLevel: 9 }).toFile(out('fil/fil-peek.png'));

  // iOS / universal icon: Fil peeking up from the bottom edge, no alpha.
  const peekIcon = await sharp(src('fil-peek.png')).resize({ width: 860 }).toBuffer();
  const peekMeta = await sharp(peekIcon).metadata();
  const bg = await glowBackground(1024).toBuffer();
  await sharp(bg)
    .composite([{ input: peekIcon, left: Math.round((1024 - 860) / 2), top: 1024 - (peekMeta.height ?? 0) + 40 }])
    .flatten({ background: INK })
    .png()
    .toFile(out('icon.png'));

  // Android adaptive icon: foreground must sit inside the central safe zone.
  const sitFg = await sharp(src('fil-idle.png')).resize({ height: 560 }).toBuffer();
  const sitMeta = await sharp(sitFg).metadata();
  await sharp({ create: { width: 1024, height: 1024, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: sitFg, left: Math.round((1024 - (sitMeta.width ?? 0)) / 2), top: Math.round((1024 - 560) / 2) + 10 }])
    .png()
    .toFile(out('android-icon-foreground.png'));
  await glowBackground(1024, 0.3).toFile(out('android-icon-background.png'));

  // Monochrome (themed) icon: Fil's silhouette in white.
  const alpha = await sharp(sitFg).extractChannel('alpha').toBuffer();
  const white = await sharp({ create: { width: sitMeta.width ?? 0, height: 560, channels: 3, background: '#FFFFFF' } })
    .joinChannel(alpha)
    .png()
    .toBuffer();
  await sharp({ create: { width: 1024, height: 1024, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: white, left: Math.round((1024 - (sitMeta.width ?? 0)) / 2), top: Math.round((1024 - 560) / 2) + 10 }])
    .png()
    .toFile(out('android-icon-monochrome.png'));

  // Splash: Fil sitting, transparent, centered by the splash plugin.
  await sharp(src('fil-idle.png')).resize({ width: 400 }).png({ compressionLevel: 9 }).toFile(out('splash-icon.png'));

  // Favicon.
  await sharp(out('icon.png')).resize(48, 48).png().toFile(out('favicon.png'));
  console.log('Fil assets built.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
