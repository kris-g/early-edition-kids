// Makes the app and tray icons from the same "E" as the dashboard's (web/scripts/make-icons.mjs).
//   npm run icons   (needs the server's node_modules, for sharp)
// Writes assets/icon.png (1024, the app icon electron-builder turns into .icns and .ico), the macOS
// menu-bar template (black on clear, @1x and @2x) and the Windows and Linux tray icons.

import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const desktop = fileURLToPath(new URL("..", import.meta.url));
const sharp = createRequire(path.join(desktop, "..", "server", "package.json"))("sharp");
const out = (f) => path.join(desktop, "assets", f);

// Keep in step with BRAND in web/src/config.ts.
const BRAND = "#0b6b53";

const letter = (fill, scale) => `
  <g transform="translate(256 256) scale(${scale}) translate(-261 -256)" fill="${fill}">
    <rect x="150" y="126" width="80" height="260"/>
    <rect x="150" y="126" width="222" height="72"/>
    <rect x="150" y="221" width="198" height="70"/>
    <rect x="150" y="314" width="222" height="72"/>
  </g>`;

// The app icon: a rounded square with a margin, as macOS app icons have; Windows uses it too.
const appIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect x="41" y="41" width="430" height="430" rx="96" fill="${BRAND}"/>
  ${letter("#ffffff", 0.84)}
</svg>`;

// Tray icons: the letter alone. macOS tints a "Template" image for light and dark menu bars.
const trayMac = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">${letter("#000000", 1.45)}</svg>`;
const trayColour = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect x="0" y="0" width="512" height="512" rx="112" fill="${BRAND}"/>
  ${letter("#ffffff", 1.05)}
</svg>`;

const png = (svg, size, file) => sharp(Buffer.from(svg), { density: 300 }).resize(size, size).png().toFile(out(file));

await png(appIcon, 1024, "icon.png");
await png(trayMac, 16, "trayTemplate.png");
await png(trayMac, 32, "trayTemplate@2x.png");
await png(trayColour, 32, "tray.png");
await png(trayColour, 16, "tray-win.png");
await png(trayColour, 32, "tray-win@2x.png");
console.log("wrote assets/icon.png and the tray icons");
