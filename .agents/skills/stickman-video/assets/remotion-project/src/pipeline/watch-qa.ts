import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { slugifyTitle } from "../lib/text-utils";
import type { VideoProps } from "../types/scene";

export interface WatchQaResult {
  videoPath: string;
  watchDir: string;
  contactSheetPath: string;
  extractedFrames: string[];
  blackSegments: string[];
  passed: boolean;
}

function findCandidateVideo(finalDir: string, explicitPath?: string): string {
  if (explicitPath) {
    const resolved = resolve(explicitPath);
    if (!existsSync(resolved)) {
      throw new Error(`Video not found: ${resolved}`);
    }
    return resolved;
  }
  if (!existsSync(finalDir)) {
    throw new Error(`Final output directory not found: ${finalDir}`);
  }
  const mp4s = readdirSync(finalDir)
    .filter((f) => f.endsWith(".mp4"))
    .sort((a, b) => statSync(join(finalDir, b)).mtimeMs - statSync(join(finalDir, a)).mtimeMs);
  if (mp4s.length === 0) {
    throw new Error(`No MP4 files found in ${finalDir}`);
  }
  return join(finalDir, mp4s[0]);
}

function detectBlackSegments(videoPath: string): string[] {
  const res = spawnSync(
    "ffmpeg",
    ["-hide_banner", "-i", videoPath, "-vf", "blackdetect=d=0.03:pix_th=0.14", "-f", "null", "-"],
    { encoding: "utf8" },
  );
  const lines = (res.stderr ?? "").split(/\r?\n/);
  return lines.filter((l) => l.includes("black_start:")).map((l) => l.trim());
}

export function runWatchQa(options: {
  projectRoot: string;
  videoPath?: string;
  propsPath?: string;
}): WatchQaResult {
  const propsPath = options.propsPath ?? join(options.projectRoot, "src", "generated", "video-props.json");
  if (!existsSync(propsPath)) {
    throw new Error(`Missing generated props at ${propsPath}. Run build-scenes first.`);
  }
  const videoProps = JSON.parse(readFileSync(propsPath, "utf8")) as VideoProps;
  const finalDir = join(options.projectRoot, "output", "final");
  const videoPath = findCandidateVideo(finalDir, options.videoPath);
  const slug = slugifyTitle(videoProps.title);
  const watchDir = join(options.projectRoot, "output", "watch", slug);
  mkdirSync(watchDir, { recursive: true });

  const extractedFrames: string[] = [];
  let cursorSec = 0;

  for (let i = 0; i < videoProps.scenes.length; i++) {
    const scene = videoProps.scenes[i];
    const dur = Math.max(0.8, scene.durationSec);
    const offsets = [
      Math.min(dur * 0.2, 0.35),
      dur * 0.5,
      Math.max(0.2, dur - 0.45),
    ];
    for (let k = 0; k < offsets.length; k++) {
      const ts = Math.max(0.05, cursorSec + offsets[k]);
      const frameFile = join(watchDir, `${String(i + 1).padStart(2, "0")}_${scene.id}_b${k + 1}.jpg`);
      execFileSync(
        "ffmpeg",
        [
          "-y",
          "-hide_banner",
          "-loglevel",
          "error",
          "-ss",
          ts.toFixed(3),
          "-i",
          videoPath,
          "-vframes",
          "1",
          "-vf",
          "scale=360:-2",
          "-q:v",
          "3",
          frameFile,
        ],
        { stdio: "inherit" },
      );
      extractedFrames.push(frameFile);
    }
    cursorSec += dur;
  }

  // Build contact sheet grid (3 columns = 3 beats per scene row)
  const contactSheetPath = join(finalDir, `${slug}_watch_grid.jpg`);
  const cols = 3;
  const rows = Math.max(1, Math.ceil(extractedFrames.length / cols));
  // Safe explicit multi-input concat + tile across extracted frames
  const inputArgs: string[] = [];
  const scaleNodes: string[] = [];
  for (let idx = 0; idx < extractedFrames.length; idx++) {
    inputArgs.push("-i", extractedFrames[idx]);
    scaleNodes.push(`[${idx}:v]setsar=1[v${idx}]`);
  }
  const concatInputs = extractedFrames.map((_, idx) => `[v${idx}]`).join("");
  const filterGraph = `${scaleNodes.join(";")};${concatInputs}concat=n=${extractedFrames.length}:v=1:a=0,tile=${cols}x${rows}:padding=8:color=0x0f172a[grid]`;

  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      ...inputArgs,
      "-filter_complex",
      filterGraph,
      "-map",
      "[grid]",
      "-frames:v",
      "1",
      "-q:v",
      "2",
      contactSheetPath,
    ],
    { stdio: "inherit" },
  );

  const blackSegments = detectBlackSegments(videoPath);
  const passed = extractedFrames.length > 0 && existsSync(contactSheetPath) && blackSegments.length === 0;

  console.log(`\n=== watch-qa Report ===`);
  console.log(`Video          : ${videoPath}`);
  console.log(`Frames/scene   : 3 beats (${extractedFrames.length} total) -> ${watchDir}`);
  console.log(`Contact Sheet  : ${contactSheetPath}`);
  console.log(
    blackSegments.length === 0
      ? `[PASS] Black frame check: 0 unexpected black segments`
      : `[FAIL] Black frame check: ${blackSegments.length} segment(s) -> ${blackSegments.join(" | ")}`,
  );

  return {
    videoPath,
    watchDir,
    contactSheetPath,
    extractedFrames,
    blackSegments,
    passed,
  };
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}` || process.argv[1]?.endsWith("watch-qa.ts")) {
  const args = process.argv.slice(2);
  const projectRoot = resolve(process.cwd());
  const videoIdx = args.indexOf("--video");
  const propsIdx = args.indexOf("--props");
  const res = runWatchQa({
    projectRoot,
    videoPath: videoIdx >= 0 ? args[videoIdx + 1] : undefined,
    propsPath: propsIdx >= 0 ? resolve(args[propsIdx + 1]) : undefined,
  });
  process.exit(res.passed ? 0 : 1);
}
