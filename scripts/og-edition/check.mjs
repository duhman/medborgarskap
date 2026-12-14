// Standalone preflight for the shipped MP4, JPEG and their source records.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, realpathSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { cards, scene } from "./scene.mjs";

const { values } = parseArgs({ options: {
  video: { type: "string" }, poster: { type: "string" }, model: { type: "string" }, "source-root": { type: "string" },
} });
const root = realpathSync(values["source-root"] ?? fileURLToPath(new URL("../../", import.meta.url)));
const digest = (data) => createHash("sha256").update(data).digest("hex");
const pixels = 1200 * 630;

function luma(file, frames) {
  const output = execFileSync(process.env.FFMPEG || "ffmpeg", [
    "-v", "error", "-xerror", "-i", file, "-map", "0:v:0", "-fps_mode", "passthrough",
    "-vf", "format=gray", "-pix_fmt", "gray", "-f", "rawvideo", "-",
  ], { maxBuffer: pixels * (frames + 1) });
  assert.equal(output.length, pixels * frames, "Decoded dimensions or frame count");
  return output;
}

function difference(a, b, x = 0, y = 0, width = 1200, height = 630) {
  let total = 0;
  for (let row = y; row < y + height; row++) {
    const start = row * 1200 + x;
    for (let i = start; i < start + width; i++) total += Math.abs(a[i] - b[i]);
  }
  return total / (width * height);
}

function check(card) {
  const base = join(root, "public/og", card.stem);
  const video = values.video ?? base + ".mp4";
  const poster = values.poster ?? base + ".jpg";
  const proof = JSON.parse(readFileSync(values.model ?? base + ".mp4.model.json"));
  const bytes = readFileSync(video);
  const cover = readFileSync(poster);
  assert.equal(proof.sha256, digest(bytes), "MP4 SHA-256 mismatch");
  assert.equal(proof.poster_sha256, digest(cover), "Poster SHA-256 mismatch");
  assert(bytes.length <= 512 * 1024 && cover.length <= 150 * 1024, "Share byte budget");
  assert.equal(proof.pattern, "B");
  assert.equal(proof.verified, true);
  assert.equal(proof.omni, null);
  assert.equal(proof.og_title, card.title);
  assert.deepEqual(proof.compositor, { width: 2400, height: 1260, device_scale_factor: 2, fps: 30, frames: 150 });
  assert.equal(proof.text_items.find((item) => item.role === "wordmark")?.text, scene.name);
  assert.equal(proof.text_items.find((item) => item.role === "title")?.text, card.subtitle);
  assert(proof.text_items.every((item) => item.px >= 28), "Microcopy in artwork");
  assert.match(proof.first_frame_sha256, /^[a-f0-9]{64}$/);
  assert.equal(proof.first_frame_sha256, proof.last_frame_sha256, "Different lossless endpoints");
  const plate = "docs/media/og-edition/base.jpg";
  assert.equal(proof.base_still, "../../" + plate);
  for (const file of [plate, plate + ".model.json", scene.mark, "scripts/og-edition/render.mjs", "scripts/og-edition/scene.mjs"]) {
    assert(Object.hasOwn(proof.sources, file), `Missing source ${file}`);
  }
  for (const [file, hash] of Object.entries(proof.sources)) {
    const path = realpathSync(resolve(root, file));
    assert(path.startsWith(root + sep), "Source outside repository");
    assert.equal(digest(readFileSync(path)), hash, `Source hash drift for ${file}`);
  }
  const record = JSON.parse(readFileSync(join(root, plate + ".model.json")));
  assert.equal(record.sha256, proof.sources[plate], "Photo SHA-256 mismatch");
  assert(record.verified && record.requested_model === "gemini-nano-banana-3" && record.model_version === record.requested_model, "Photo model");
  assert(record.image_size === "2K" && record.thinking_level === "HIGH", "Photo quality");
  assert(["full_frame", "macro_crops", "no_hearts", "no_extra_text"].every((key) => record.review[key] === true), "Photo review");

  const boxes = [];
  for (let offset = 0; offset < bytes.length;) {
    const size = bytes.readUInt32BE(offset);
    assert(size >= 8 && offset + size <= bytes.length, "Truncated MP4 box");
    boxes.push(bytes.toString("ascii", offset + 4, offset + 8));
    offset += size;
  }
  assert(boxes.indexOf("moov") >= 0 && boxes.indexOf("moov") < boxes.indexOf("mdat"), "MP4 fast start");
  const probe = (file) => JSON.parse(execFileSync(process.env.FFPROBE || "ffprobe", [
    "-v", "error", "-of", "json", "-show_streams", "-show_entries", "frame=best_effort_timestamp_time", file,
  ]));
  const { streams, frames } = probe(video);
  assert.equal(streams.length, 1, "One silent video stream");
  for (const [field, expected] of Object.entries({
    codec_name: "h264", width: 1200, height: 630, pix_fmt: "yuv420p", sample_aspect_ratio: "1:1",
    avg_frame_rate: "30/1", r_frame_rate: "30/1", color_space: "bt709", color_transfer: "bt709",
    color_primaries: "bt709", color_range: "tv",
  })) assert.equal(streams[0][field], expected, field);
  assert.equal(frames.length, 150);
  assert(frames.every((frame, i) => Math.abs(Number(frame.best_effort_timestamp_time) - i / 30) < 0.00001), "Frame cadence");
  const [still] = probe(poster).streams;
  assert(still.codec_name === "mjpeg" && still.width === 1200 && still.height === 630, "1200 x 630 JPEG");
  const clip = luma(video, 150);
  const first = clip.subarray(0, pixels);
  const loop = difference(first, clip.subarray(-pixels));
  const match = difference(first, luma(poster, 1));
  assert(loop < 1.5 && match < 3, `Loop ${loop} or poster ${match} diverged`);
  const zone = proof.title_zone;
  assert.deepEqual(zone, { x: 60, y: 60, width: 536, height: 330 });
  let motion = 0;
  let title = 0;
  for (let i = 1; i < frames.length; i++) {
    const frame = clip.subarray(i * pixels, (i + 1) * pixels);
    title = Math.max(title, difference(first, frame, zone.x, zone.y, zone.width, zone.height));
    motion = Math.max(motion, difference(first, frame, 600, 0, 600, 630));
  }
  assert(title < 0.5 && motion > 0.5, `Title drift ${title} or missing object motion ${motion}`);
  console.log("OG_PREVIEW_CHECK_OK", card.stem, { loop, match, motion, title });
}

for (const card of cards) check(card);
