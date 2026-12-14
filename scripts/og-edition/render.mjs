// Render the share artwork offline, using the exact same camera for the still and its moving parts.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { cards, scene, frameAt } from "./scene.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (file) => readFileSync(resolve(root, file));
const sha = (file) => createHash("sha256").update(read(file)).digest("hex");
const embed = (file, type) => `data:${type};base64,${read(file).toString("base64")}`;
const media = "docs/media/og-edition/base.jpg";
const archivo = "src/styles/splice-84/fonts/archivo.woff2";
const plex = "node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2";
const inputs = [media, media + ".model.json", scene.mark, archivo, plex, "scripts/og-edition/scene.mjs", "scripts/og-edition/render.mjs"];
const sources = Object.fromEntries(inputs.map((path) => [path, sha(path)]));
const base = JSON.parse(read(media + ".model.json"));
if (base.sha256 !== sha(media) || base.verified !== true) throw new Error("Unverified plate");

// Coordinates in scene.mjs refer to the central 1200 x 630 crop of the 16:9 exposure.
// The modest horizontal camera offset keeps the central system play control clear.
function stage(card) {
  return `<!doctype html><meta charset="utf-8"><style>
    @font-face { font-family: Archivo; src: url("${embed(archivo, "font/woff2")}"); font-weight:400 800; font-stretch:62% 100% }
    @font-face { font-family: Plex; src: url("${embed(plex, "font/woff2")}"); font-weight:500 }
    * { margin:0; box-sizing:border-box }
    body { font-family:Archivo; color:#1e1f1b; text-rendering:geometricPrecision; background:${scene.paper}; overflow:hidden }
    #camera { position:absolute; width:1200px; height:630px; left:${scene.offset}px;
      mask-image:linear-gradient(to right,transparent,#000 15%) }
    #plate,svg { display:block; position:absolute; inset:0; width:100%; height:100%; object-fit:cover }
    #ink { mix-blend-mode:${scene.blend} }
    #mark { position:absolute; left:64px; top:64px; width:${scene.markWidth}px; height:52px; object-fit:contain; object-position:left }
    main { position:absolute; left:64px; top:234px; white-space:nowrap }
    h1 { font-size:${scene.size}px; line-height:1; font-weight:700; font-stretch:80%; letter-spacing:-.025em }
    p { margin-top:14px; font-size:40px; font-weight:500; line-height:1.12; color:#383933; letter-spacing:-.016em; font-stretch:94% }
    footer { display:flex; align-items:center; gap:17px; position:absolute; bottom:64px; left:64px; height:64px; padding:0 20px;
      border-radius:3px; border:1px solid #2e2d2b; color:#d5d4ce; background:#191a16;
      box-shadow:inset 0 2px 6px #000b, 0 1px 1px #fff8; font:500 39px/1 Plex; white-space:pre }
    i { display:block; width:18px; height:18px; border-radius:50%; background:#262622; border:1.6px solid #aba9a4; box-shadow:inset 0 2px 3px #0009 }
    .on { color:#f5f2e9 }
    .on i { border-color:#ffb178; background:#ed731f; box-shadow:0 0 14px #ff8e47, inset 0 2px 3px #fff0dcdd }
    strong { color:#ff9b55; font-weight:500 }
  </style>
  <div id="camera"><img id="plate" src="${embed(media, "image/jpeg")}"><svg id="ink" viewBox="0 0 1200 630"></svg></div>
  <img id="mark" src="${embed(scene.mark, "image/svg+xml")}">
  <main><h1>${scene.name}</h1><p>${card.subtitle}</p></main>
  <footer><i></i><span></span></footer>`;
}

const ffmpeg = (args) => execFileSync(process.env.FFMPEG || "ffmpeg", ["-y", "-loglevel", "error", "-xerror", ...args]);
function encode(temp, stem) {
  const video = join(temp, stem + ".mp4");
  const poster = join(temp, stem + ".jpg");
  ffmpeg(["-framerate", "30", "-i", join(temp, "%03d.png"), "-vf",
    "scale=1200:630:flags=lanczos,format=gbrp,zscale=pin=709:tin=iec61966-2-1:min=gbr:rin=full:p=709:t=709:m=709:r=limited,format=yuv420p,setsar=1",
    "-an", "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-profile:v", "main", "-level:v", "3.1",
    "-g", "150", "-keyint_min", "150", "-sc_threshold", "0", "-color_range", "tv", "-colorspace", "bt709",
    "-color_primaries", "bt709", "-color_trc", "bt709", "-movflags", "+faststart", video]);
  ffmpeg(["-i", video, "-f", "null", "-"]);
  ffmpeg(["-i", video, "-frames:v", "1", "-q:v", "2", poster]);
  if (statSync(video).size > 512 * 1024 || statSync(poster).size > 150 * 1024) throw new Error("Share asset exceeds budget");
  return { video, poster };
}

async function render(browser, card, temp) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2, colorScheme: "light" });
  await page.setContent(stage(card));
  await page.evaluate(async () => {
    await Promise.all([...document.images].map((image) => image.decode()));
    await document.fonts.load('500 39px Plex');
    await document.fonts.ready;
  });
  // Reserve the widest lamp reading before capture so its bezel cannot jump.
  const timeline = Array.from({ length: 150 }, (_, i) => frameAt(i));
  await page.evaluate((readings) => {
    const well = document.querySelector("footer");
    const width = Math.max(...readings.map((label) => {
      well.querySelector("span").innerHTML = label;
      return well.getBoundingClientRect().width;
    }));
    well.style.width = Math.ceil(width) + "px";
  }, [...new Set(timeline.map(({ label }) => label))]);
  const held = new Map();
  const labels = new Set();
  const frame = (i) => join(temp, String(i).padStart(3, "0") + ".png");
  for (let i = 0; i < 150; i++) {
    const state = timeline[i];
    const key = JSON.stringify(state);
    // Lossless holds can share bytes. Capture both endpoints independently.
    if (i !== 149 && held.has(key)) {
      linkSync(held.get(key), frame(i));
      continue;
    }
    const label = await page.evaluate(({ ink, lit, label }) => {
      document.querySelector("#ink").innerHTML = ink;
      document.querySelector("footer").className = lit ? "on" : "";
      const meter = document.querySelector("footer span");
      meter.innerHTML = label;
      for (const selector of ["main", "#mark", "footer"]) {
        const { left, right, top, bottom } = document.querySelector(selector).getBoundingClientRect();
        if (left < 60 || right > 494 || top < 60 || bottom > 570) throw new Error(`Unsafe ${selector}: ${right}`);
      }
      return meter.textContent.trim();
    }, state);
    labels.add(label);
    await page.screenshot({ path: frame(i), animations: "disabled" });
    held.set(key, frame(i));
  }
  await page.close();
  if (sha(frame(0)) !== sha(frame(149))) throw new Error("Source frames do not close the loop");
  const { video, poster } = encode(temp, card.stem);
  const proof = {
    pattern: "B", verified: true, base_still: "../../" + media, omni: null,
    compositor: { width: 2400, height: 1260, device_scale_factor: 2, fps: 30, frames: 150 },
    action: scene.action, og_title: card.title,
    text_items: [
      { role: "wordmark", text: scene.name, px: scene.size },
      { role: "title", text: card.subtitle, px: 40 },
      ...[...labels].map((text) => ({ role: "label", text, px: 39 })),
      ...scene.markings.map(([text, px]) => ({ role: "marking", text, px })),
    ],
    title_zone: { x: 60, y: 60, width: 536, height: 330 },
    sources, first_frame_sha256: sha(frame(0)), last_frame_sha256: sha(frame(149)),
    sha256: sha(video), poster_sha256: sha(poster),
  };
  const out = join(root, "public/og", card.stem);
  copyFileSync(video, out + ".mp4");
  copyFileSync(poster, out + ".jpg");
  writeFileSync(out + ".mp4.model.json", JSON.stringify(proof, null, 2) + "\n");
  console.log(card.stem, statSync(video).size, statSync(poster).size);
}

const browser = await chromium.launch({ channel: "chrome", chromiumSandbox: true });
try {
  mkdirSync(join(root, "public/og"), { recursive: true });
  for (const card of cards) {
    const temp = mkdtempSync(join(tmpdir(), "og-render-"));
    try { await render(browser, card, temp); }
    finally { rmSync(temp, { recursive: true, force: true }); }
  }
} finally {
  await browser.close();
}
