import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, renameSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { findLatestOutputVideos, resolveWorkspaceOutputRoot } from "./output-manager";

interface LoudnormStats {
  input_i?: string;
  input_tp?: string;
  input_lra?: string;
  input_thresh?: string;
  target_offset?: string;
}

function analyzeLoudnorm(videoPath: string): LoudnormStats | null {
  const res = spawnSync(
    "ffmpeg",
    ["-hide_banner", "-i", videoPath, "-af", "loudnorm=I=-14:TP=-1.0:LRA=11:print_format=json", "-f", "null", "-"],
    { encoding: "utf8" },
  );
  const stderr = res.stderr ?? "";
  const match = stderr.match(/\{[\s\S]*"input_i"\s*:[\s\S]*\}/);
  if (!match) return null;
  try {
    return JSON.parse(match[0]) as LoudnormStats;
  } catch {
    return null;
  }
}

export function measureLoudnessLufs(videoPath: string): { integratedLufs: number | null; truePeak: number | null } {
  const json = analyzeLoudnorm(videoPath);
  if (!json) {
    return { integratedLufs: null, truePeak: null };
  }
  const lufs = Number.parseFloat(json.input_i ?? "");
  const tp = Number.parseFloat(json.input_tp ?? "");
  return {
    integratedLufs: Number.isFinite(lufs) ? lufs : null,
    truePeak: Number.isFinite(tp) ? tp : null,
  };
}

export function normalizeVideoLoudness(inputPath: string): void {
  const measured = analyzeLoudnorm(inputPath);
  const canLinear =
    measured &&
    Number.isFinite(Number.parseFloat(measured.input_i ?? "")) &&
    Number.isFinite(Number.parseFloat(measured.input_tp ?? "")) &&
    Number.isFinite(Number.parseFloat(measured.input_lra ?? "")) &&
    Number.isFinite(Number.parseFloat(measured.input_thresh ?? "")) &&
    Number.isFinite(Number.parseFloat(measured.target_offset ?? ""));

  const filter = canLinear
    ? `loudnorm=I=-14:TP=-1.0:LRA=11:measured_I=${measured.input_i}:measured_TP=${measured.input_tp}:measured_LRA=${measured.input_lra}:measured_thresh=${measured.input_thresh}:offset=${measured.target_offset}:linear=true`
    : "loudnorm=I=-14:TP=-1.0:LRA=11";

  const tempOut = `${inputPath}.norm.mp4`;
  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      inputPath,
      "-c:v",
      "copy",
      "-af",
      filter,
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      tempOut,
    ],
    { stdio: "inherit" },
  );
  renameSync(tempOut, inputPath);
  const after = measureLoudnessLufs(inputPath);
  console.log(
    `[loudnorm] Normalized ${basename(inputPath)} (${canLinear ? "2-pass linear" : "1-pass"}) -> I=${after.integratedLufs ?? "?"} LUFS, TP=${after.truePeak ?? "?"} dBTP`,
  );
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}` || process.argv[1]?.endsWith("loudnorm.ts")) {
  const args = process.argv.slice(2);
  const projectRoot = resolve(process.cwd());
  const fileIdx = args.indexOf("--file");

  if (fileIdx >= 0 && args[fileIdx + 1]) {
    normalizeVideoLoudness(resolve(args[fileIdx + 1]));
  } else {
    const workspaceOut = resolveWorkspaceOutputRoot(projectRoot);
    const structuredMp4s = findLatestOutputVideos(workspaceOut);
    if (structuredMp4s.length > 0) {
      normalizeVideoLoudness(structuredMp4s[0]);
    } else {
      const finalDir = join(projectRoot, "output", "final");
      mkdirSync(finalDir, { recursive: true });
      const mp4s = readdirSync(finalDir)
        .filter((f) => f.endsWith(".mp4") && !f.includes("_preview"))
        .map((f) => join(finalDir, f));
      if (mp4s.length === 0) {
        console.error(`[loudnorm] No final MP4 files found in ${workspaceOut} or ${finalDir}`);
        process.exit(1);
      }
      for (const file of mp4s) {
        if (existsSync(file)) {
          normalizeVideoLoudness(file);
        }
      }
    }
  }
}
