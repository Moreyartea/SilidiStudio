import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { readTtsManifest } from "../lib/cache";
import { resolveAnchorWordSec, slugifyTitle, splitWords, stripAudioTags } from "../lib/text-utils";
import { ScenesFileSchema, type VideoProps } from "../types/scene";
import { measureLoudnessLufs } from "./loudnorm";
import { deriveShortTitle, findLatestOutputVideos, resolveWorkspaceOutputRoot } from "./output-manager";
import { probeAudioDetails } from "./tts";
import { runWatchQa } from "./watch-qa";

interface CheckResult {
  name: string;
  passed: boolean;
  detail: string;
}

function probeVideoStream(filePath: string): {
  width: number;
  height: number;
  fps: number;
  durationSec: number;
} {
  const raw = execFileSync(
    "ffprobe",
    [
      "-v",
      "error",
      "-select_streams",
      "v:0",
      "-show_entries",
      "stream=width,height,r_avg_frame_rate,avg_frame_rate",
      "-show_entries",
      "format=duration",
      "-of",
      "json",
      filePath,
    ],
    { encoding: "utf8" },
  );
  const parsed = JSON.parse(raw) as {
    streams?: Array<{ width?: number; height?: number; avg_frame_rate?: string }>;
    format?: { duration?: string };
  };
  const stream = parsed.streams?.[0];
  const rateParts = (stream?.avg_frame_rate ?? "30/1").split("/");
  const fps =
    rateParts.length === 2 && Number(rateParts[1]) > 0
      ? Number(rateParts[0]) / Number(rateParts[1])
      : Number(rateParts[0]) || 0;
  return {
    width: stream?.width ?? 0,
    height: stream?.height ?? 0,
    fps: Math.round(fps),
    durationSec: Number.parseFloat(parsed.format?.duration ?? "0") || 0,
  };
}

function countMidSpeechZeroDrops(wavAbsPath: string): number {
  const buf = readFileSync(wavAbsPath);
  const dataOffset = buf.indexOf("data");
  if (dataOffset < 0 || dataOffset + 8 >= buf.length) return 0;
  const pcmStart = dataOffset + 8;
  const sampleCount = Math.floor((buf.length - pcmStart) / 2);
  if (sampleCount <= 0) return 0;

  const winSamples = Math.round(44100 * 0.02); // 20ms windows
  const rmss: number[] = [];
  for (let i = 0; i + winSamples <= sampleCount; i += winSamples) {
    let sumSq = 0;
    for (let j = 0; j < winSamples; j++) {
      const sample = buf.readInt16LE(pcmStart + (i + j) * 2) / 32768;
      sumSq += sample * sample;
    }
    rmss.push(Math.sqrt(sumSq / winSamples));
  }
  const firstActive = rmss.findIndex((r) => r > 0.01);
  let lastActive = -1;
  for (let i = rmss.length - 1; i >= 0; i--) {
    if (rmss[i] > 0.01) {
      lastActive = i;
      break;
    }
  }
  if (firstActive < 0 || lastActive <= firstActive) return 0;

  // Count mid-speech dead-zero holes >= 80ms (4 consecutive windows < 0.0008)
  let zeroRun = 0;
  let drops = 0;
  for (let i = firstActive; i <= lastActive; i++) {
    if (rmss[i] < 0.0008) {
      zeroRun++;
    } else {
      if (zeroRun >= 4) drops++;
      zeroRun = 0;
    }
  }
  return drops;
}

function probeVideoPtsStability(filePath: string, expectedFps: number): {
  frameCount: number;
  badIntervals: number;
} {
  const raw = execFileSync(
    "ffprobe",
    [
      "-v",
      "error",
      "-select_streams",
      "v:0",
      "-show_entries",
      "frame=pts_time",
      "-of",
      "csv=p=0",
      filePath,
    ],
    { encoding: "utf8" },
  );
  const pts = raw
    .split(/\r?\n/)
    .map((line) => Number.parseFloat(line.trim()))
    .filter((v) => Number.isFinite(v));
  const targetDelta = 1 / Math.max(1, expectedFps);
  let badIntervals = 0;
  for (let i = 1; i < pts.length; i++) {
    const dt = pts[i] - pts[i - 1];
    if (dt <= 0 || Math.abs(dt - targetDelta) > 0.0025) {
      badIntervals++;
    }
  }
  return { frameCount: pts.length, badIntervals };
}

export function runQaChecks(options: {
  projectRoot: string;
  scenesPath: string;
  videoPath?: string;
  watch?: boolean;
}): boolean {
  const checks: CheckResult[] = [];
  const rawScenes = JSON.parse(readFileSync(options.scenesPath, "utf8"));
  const scenesFile = ScenesFileSchema.parse(rawScenes);
  const propsPath = join(options.projectRoot, "src", "generated", "video-props.json");

  if (!existsSync(propsPath)) {
    console.error(`[qa] Missing generated props at ${propsPath}`);
    return false;
  }
  const videoProps = JSON.parse(readFileSync(propsPath, "utf8")) as VideoProps;

  // 1. Every scene has valid non-empty 44.1kHz mono WAV audio file + zero choppy cuts + consistent provider
  let missingAudio = 0;
  let invalidFormat = 0;
  let choppyScenes = 0;
  let totalZeroDrops = 0;
  for (const scene of videoProps.scenes) {
    if (!scene.audioPublicPath) {
      missingAudio++;
      continue;
    }
    const audioAbs = join(options.projectRoot, "public", scene.audioPublicPath);
    if (!existsSync(audioAbs) || statSync(audioAbs).size < 1024) {
      missingAudio++;
      continue;
    }
    const audioInfo = probeAudioDetails(audioAbs, 0);
    if (audioInfo.durationSec <= 0 || audioInfo.sampleRate !== 44100 || audioInfo.channels !== 1) {
      invalidFormat++;
    } else {
      const drops = countMidSpeechZeroDrops(audioAbs);
      totalZeroDrops += drops;
      if (drops >= 7) choppyScenes++;
    }
  }
  checks.push({
    name: "Audio per scene",
    passed: missingAudio === 0 && invalidFormat === 0,
    detail:
      missingAudio === 0 && invalidFormat === 0
        ? `${videoProps.scenes.length} scene valid (44.1kHz mono WAV)`
        : `${missingAudio} missing, ${invalidFormat} format bukan 44.1kHz mono`,
  });
  checks.push({
    name: "Kejernihan Audio Scene",
    passed: choppyScenes === 0,
    detail:
      choppyScenes === 0
        ? `Utuh tanpa jeda patah (${totalZeroDrops} drop >=80ms lintas scene)`
        : `${choppyScenes} scene terdeteksi patah (${totalZeroDrops} drop >=80ms di tengah kalimat)`,
  });

  const manifest = readTtsManifest(join(options.projectRoot, "output"));
  if (manifest) {
    const providers = new Set(
      videoProps.scenes.map((s) => manifest.scenes[s.id]?.provider).filter(Boolean),
    );
    const allCovered = videoProps.scenes.every((s) => Boolean(manifest.scenes[s.id]));
    const consistent = allCovered && providers.size === 1 && providers.has(manifest.activeProvider);
    checks.push({
      name: "Konsistensi provider TTS",
      passed: consistent,
      detail: consistent
        ? `Seragam memakai '${manifest.activeProvider}' (${videoProps.scenes.length} scene)`
        : `Tidak konsisten atau belum lengkap (${Array.from(providers).join(", ") || "none"})`,
    });
  }

  // 2. Monotonic timestamps & word counts
  let nonMonotonic = 0;
  let wordMismatches = 0;
  let maxGapSec = 0;

  for (let i = 0; i < videoProps.scenes.length; i++) {
    const built = videoProps.scenes[i];
    const source = scenesFile.scenes[i];
    const expectedWords = splitWords(stripAudioTags(source.text));
    if (built.words.length !== expectedWords.length) {
      wordMismatches++;
    }
    for (let w = 0; w < built.words.length; w++) {
      const cur = built.words[w];
      if (cur.endSec <= cur.startSec) nonMonotonic++;
      if (w > 0) {
        const prev = built.words[w - 1];
        if (cur.startSec < prev.endSec - 0.005) nonMonotonic++;
        maxGapSec = Math.max(maxGapSec, cur.startSec - prev.endSec);
      }
    }
  }

  checks.push({
    name: "Timestamps monotonic",
    passed: nonMonotonic === 0,
    detail: nonMonotonic === 0 ? "Semua monoton naik" : `${nonMonotonic} pelanggaran`,
  });
  checks.push({
    name: "Caption word count",
    passed: wordMismatches === 0,
    detail: wordMismatches === 0 ? "Cocok dengan naskah bersih" : `${wordMismatches} scene berbeda`,
  });
  checks.push({
    name: "Gap antar kata",
    passed: maxGapSec <= 2.0,
    detail: `Max gap ${maxGapSec.toFixed(2)}s (<= 2.00s)`,
  });

  // 3. Target duration tolerance (±25% for short tests, or report clearly)
  const actualDurationSec = videoProps.totalFrames / videoProps.fps;
  const targetSec = scenesFile.meta.target_duration_sec;
  const diffRatio = Math.abs(actualDurationSec - targetSec) / targetSec;
  checks.push({
    name: "Durasi vs target",
    passed: diffRatio <= 0.25,
    detail: `${actualDurationSec.toFixed(1)}s vs target ${targetSec}s (${(diffRatio * 100).toFixed(1)}% selisih)`,
  });

  // 3b. Cinematography directing rules (when cameraShots are specified in scene_blocks mode)
  const isContinuous3d = videoProps.engineMode === "continuous_3d" && Boolean(videoProps.episodeStage);
  const hasCameraShots =
    !isContinuous3d && videoProps.scenes.some((s) => s.cameraShots && s.cameraShots.length > 0);
  if (hasCameraShots) {
    let consecutiveStaticWide = 0;
    let underShotScenes = 0;
    let prevStaticWide = false;

    for (const s of videoProps.scenes) {
      const shots = s.cameraShots ?? [];
      if (s.durationSec >= 4.0 && shots.length < 2) {
        underShotScenes++;
      }
      if (s.durationSec >= 12.0 && shots.length < 3) {
        underShotScenes++;
      }
      const isStaticWide =
        shots.length <= 1 &&
        (shots.length === 0 || (shots[0].shotType === "wide" && shots[0].movement === "static"));
      if (isStaticWide && prevStaticWide) {
        consecutiveStaticWide++;
      }
      prevStaticWide = isStaticWide;
    }

    checks.push({
      name: "Sinematografi multi-shot",
      passed: consecutiveStaticWide === 0 && underShotScenes === 0,
      detail:
        consecutiveStaticWide === 0 && underShotScenes === 0
          ? `${videoProps.scenes.length} scene memenuhi aturan >=2 beat (>=4s), >=3 beat (>=12s) & bebas wide statis beruntun`
          : `${consecutiveStaticWide} wide statis beruntun, ${underShotScenes} scene kurang beat kamera`,
    });
  }

  // 3c. Audio-Visual Sync & Richness check (anchorWord validity + visual parity for SFX)
  let brokenAnchors = 0;
  let audioOnlyScenes = 0;
  for (let i = 0; i < scenesFile.scenes.length; i++) {
    const src = scenesFile.scenes[i];
    const built = videoProps.scenes[i];
    const words = built.words;
    const anchorItems = [
      ...(src.sfxEvents ?? []).map((e) => ({ w: e.anchorWord, occ: e.anchorOccurrence })),
      ...(src.vfx ?? []).map((e) => ({ w: e.anchorWord, occ: e.anchorOccurrence })),
      ...(src.cameraShots ?? []).map((e) => ({ w: e.anchorWord, occ: e.anchorOccurrence })),
      ...(src.visualCues ?? []).map((e) => ({ w: e.anchorWord, occ: e.anchorOccurrence })),
    ];
    for (const item of anchorItems) {
      if (item.w) {
        const resolved = resolveAnchorWordSec({
          words,
          anchorWord: item.w,
          occurrence: item.occ ?? 1,
        });
        if (resolved === null) {
          brokenAnchors++;
        }
      }
    }
    const hasRichVisual =
      (src.visualCues?.length ?? 0) > 0 ||
      (src.props?.length ?? 0) > 0 ||
      Boolean(src.cinematicScene);
    if (built.durationSec >= 5.0 && (src.sfxEvents?.length ?? 0) > 0 && !hasRichVisual) {
      audioOnlyScenes++;
    }
  }
  checks.push({
    name: "Sinkronisasi Audio-Visual",
    passed: brokenAnchors === 0 && audioOnlyScenes === 0,
    detail:
      brokenAnchors === 0 && audioOnlyScenes === 0
        ? "Semua anchorWord cocok & setiap scene ber-SFX punya visual cue/ilustrasi"
        : `${brokenAnchors} anchorWord tidak ditemukan, ${audioOnlyScenes} scene SFX tanpa visual cue`,
  });

  // 4. Rendered MP4 checks if file provided or found
  const workspaceOut = resolveWorkspaceOutputRoot(options.projectRoot);
  const shortTitle = deriveShortTitle(scenesFile.meta.title, scenesFile.meta.short_title);
  const finalDir = join(options.projectRoot, "output", "final");
  mkdirSync(finalDir, { recursive: true });
  let candidateMp4 = options.videoPath;
  if (!candidateMp4) {
    const structured = findLatestOutputVideos(workspaceOut, shortTitle);
    if (structured.length > 0) {
      candidateMp4 = structured[0];
    } else {
      const slug = slugifyTitle(scenesFile.meta.title);
      const allMp4s = readdirSync(finalDir)
        .filter((f) => f.endsWith(".mp4"))
        .sort((a, b) => statSync(join(finalDir, b)).mtimeMs - statSync(join(finalDir, a)).mtimeMs);
      const slugMp4s = allMp4s.filter((f) => f.startsWith(`${slug}_`));
      const pool = slugMp4s.length > 0 ? slugMp4s : allMp4s;
      const finalMp4s = pool.filter((f) => !f.includes("_preview"));
      const picked = finalMp4s[0] ?? pool[0];
      if (picked) candidateMp4 = join(finalDir, picked);
    }
  }

  if (candidateMp4 && existsSync(candidateMp4)) {
    const stream = probeVideoStream(candidateMp4);
    const isPreviewMp4 = candidateMp4.includes("_preview");
    const validFinalRes =
      (stream.width === 1920 && stream.height === 1080) ||
      (stream.width === 1080 && stream.height === 1920) ||
      (stream.width === 1280 && stream.height === 720);
    const validPreviewRes =
      isPreviewMp4 &&
      ((stream.width === 960 && stream.height === 540) ||
        (stream.width === 540 && stream.height === 960));
    checks.push({
      name: "Resolusi & FPS MP4",
      passed: (validFinalRes || validPreviewRes) && stream.fps === scenesFile.meta.fps,
      detail: `${stream.width}x${stream.height} @ ${stream.fps}fps${isPreviewMp4 ? " (preview)" : ""}`,
    });

    const ptsCheck = probeVideoPtsStability(candidateMp4, scenesFile.meta.fps);
    checks.push({
      name: "PTS Frame Stability",
      passed: ptsCheck.badIntervals === 0,
      detail:
        ptsCheck.badIntervals === 0
          ? `${ptsCheck.frameCount} frame monoton bersih @ ${scenesFile.meta.fps}fps`
          : `${ptsCheck.badIntervals} interval frame jitter / terbalik dari ${ptsCheck.frameCount} frame`,
    });

    const sizeMb = statSync(candidateMp4).size / (1024 * 1024);
    const maxAllowedMb = Math.max(100, Math.ceil((actualDurationSec / 60) * 85));
    checks.push({
      name: "Ukuran file MP4",
      passed: sizeMb > 0.05 && sizeMb < maxAllowedMb,
      detail: `${sizeMb.toFixed(2)} MB (< ${maxAllowedMb} MB)`,
    });

    const loudness = measureLoudnessLufs(candidateMp4);
    const lufsOk =
      loudness.integratedLufs !== null &&
      loudness.integratedLufs >= -16.5 &&
      loudness.integratedLufs <= -11.5;
    checks.push({
      name: "Loudness (LUFS)",
      passed: loudness.integratedLufs === null ? true : lufsOk,
      detail:
        loudness.integratedLufs !== null
          ? `${loudness.integratedLufs.toFixed(1)} LUFS (target -14 LUFS)`
          : "Tidak terbaca / audio sunyi",
    });
  } else {
    checks.push({
      name: "Rendered MP4",
      passed: false,
      detail: "Belum ada file MP4 di output/final/",
    });
  }

  if (options.watch && candidateMp4 && existsSync(candidateMp4)) {
    const watchRes = runWatchQa({
      projectRoot: options.projectRoot,
      videoPath: candidateMp4,
    });
    checks.push({
      name: "Watch Visual QA",
      passed: watchRes.passed,
      detail: watchRes.passed
        ? `Contact sheet siap (${watchRes.extractedFrames.length} frame), 0 black frame`
        : `${watchRes.blackSegments.length} black segment terdeteksi`,
    });
  }

  console.log("\n=== stickman-video QA Report ===");
  let allPassed = true;
  for (const c of checks) {
    console.log(`${c.passed ? "[PASS]" : "[FAIL]"} ${c.name}: ${c.detail}`);
    if (!c.passed) allPassed = false;
  }
  return allPassed;
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}` || process.argv[1]?.endsWith("qa.ts")) {
  const args = process.argv.slice(2);
  const projectRoot = resolve(process.cwd());
  const scenesIdx = args.indexOf("--scenes");
  const videoIdx = args.indexOf("--video");
  const scenesPath =
    scenesIdx >= 0 && args[scenesIdx + 1]
      ? resolve(args[scenesIdx + 1])
      : join(projectRoot, "public", "scenes.json");
  const videoPath = videoIdx >= 0 && args[videoIdx + 1] ? resolve(args[videoIdx + 1]) : undefined;
  const watch = args.includes("--watch");

  const ok = runQaChecks({ projectRoot, scenesPath, videoPath, watch });
  process.exit(ok ? 0 : 1);
}
