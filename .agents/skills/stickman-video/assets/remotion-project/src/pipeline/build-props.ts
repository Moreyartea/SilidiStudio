import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { basename, join, resolve } from "node:path";
import { readTtsManifest, type StoredAlignmentFile } from "../lib/cache";
import { resolveAnchorWordSec, splitWords, stripAudioTags } from "../lib/text-utils";
import { getSkinConfig } from "../skins";
import {
  type BuiltCharacter,
  type BuiltScene,
  type BuiltSfxEvent,
  type BuiltVisualCue,
  type CameraShot,
  type Particle3DEmitter,
  ScenesFileSchema,
  type VfxEvent,
  type VideoProps,
} from "../types/scene";
import { buildWeightedWordTimestamps } from "./align";
import { ensureBuiltinSfx } from "./generate-sfx";
import { MOCK_WORDS_PER_SEC } from "./tts-adapter";

function probeAudioDurationSec(filePath: string): number | null {
  try {
    const out = execFileSync(
      "ffprobe",
      [
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        filePath,
      ],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    ).trim();
    const val = Number.parseFloat(out);
    return Number.isFinite(val) && val > 0 ? val : null;
  } catch {
    return null;
  }
}

function findSceneAudioFile(
  outputAudioDir: string,
  sceneId: string,
  cacheKey?: string,
): string | null {
  if (!existsSync(outputAudioDir)) return null;
  if (cacheKey && cacheKey !== "none") {
    const metaFile = join(outputAudioDir, `${sceneId}_${cacheKey}.meta.json`);
    if (existsSync(metaFile)) {
      try {
        const meta = JSON.parse(readFileSync(metaFile, "utf8")) as { audioFileName?: string };
        if (meta.audioFileName) {
          const candidate = join(outputAudioDir, meta.audioFileName);
          if (existsSync(candidate)) return candidate;
        }
      } catch {
        // fall through
      }
    }
  }
  return null;
}

function computeVoiceRms30Hz(wavAbsPath: string): number[] {
  try {
    const buf = readFileSync(wavAbsPath);
    const dataIdx = buf.indexOf("data");
    if (dataIdx < 0 || dataIdx + 8 >= buf.length) return [];
    const sr = buf.length >= 28 ? buf.readUInt32LE(24) : 44100;
    const channels = buf.length >= 24 ? buf.readUInt16LE(22) : 1;
    const pcmStart = dataIdx + 8;
    const bytesPerFrame = Math.max(2, channels * 2);
    const totalSamples = Math.floor((buf.length - pcmStart) / bytesPerFrame);
    const hop = Math.max(1, Math.round(sr / 30));
    const rawRms: number[] = [];
    let peak = 1e-4;
    for (let s = 0; s < totalSamples; s += hop) {
      const end = Math.min(totalSamples, s + hop);
      let sumSq = 0;
      for (let i = s; i < end; i++) {
        const val = buf.readInt16LE(pcmStart + i * bytesPerFrame) / 32768;
        sumSq += val * val;
      }
      const r = Math.sqrt(sumSq / Math.max(1, end - s));
      rawRms.push(r);
      if (r > peak) peak = r;
    }
    const normDiv = Math.max(0.08, peak * 0.85);
    return rawRms.map((r) => Number(Math.min(1, r / normDiv).toFixed(2)));
  } catch {
    return [];
  }
}

function resolveSfxPublicPath(projectRoot: string, sfxName: string): string | null {
  if (!sfxName || sfxName === "none") return null;
  const wavName = sfxName.endsWith(".wav") || sfxName.endsWith(".mp3") ? sfxName : `${sfxName}.wav`;
  const sfxAbs = join(projectRoot, "public", "sfx", wavName);
  return existsSync(sfxAbs) ? `sfx/${wavName}` : null;
}

export function runBuildProps(options: {
  projectRoot: string;
  scenesPath: string;
}): VideoProps {
  ensureBuiltinSfx(options.projectRoot);

  const raw = JSON.parse(readFileSync(options.scenesPath, "utf8"));
  const scenesFile = ScenesFileSchema.parse(raw);
  const skinCfg = getSkinConfig(scenesFile.meta.skin);
  const fps = scenesFile.meta.fps;
  const outputDir = join(options.projectRoot, "output");
  const outputAudioDir = join(outputDir, "audio");
  const publicAudioDir = join(options.projectRoot, "public", "audio");
  const alignDir = join(outputDir, "alignment");

  mkdirSync(publicAudioDir, { recursive: true });
  mkdirSync(join(options.projectRoot, "src", "generated"), { recursive: true });

  // Track last known position per character ID for continuity across scenes
  const lastCharacterX = new Map<string, number>();
  const manifest = readTtsManifest(outputDir);
  const builtScenes: BuiltScene[] = [];

  for (const scene of scenesFile.scenes) {
    const cleanText = stripAudioTags(scene.text);
    const alignPath = join(alignDir, `${scene.id}.json`);
    let alignment: StoredAlignmentFile | null = null;
    if (existsSync(alignPath)) {
      alignment = JSON.parse(readFileSync(alignPath, "utf8")) as StoredAlignmentFile;
    }

    const effectiveCacheKey =
      alignment?.cacheKey && alignment.cacheKey !== "none"
        ? alignment.cacheKey
        : manifest?.scenes?.[scene.id]?.cacheKey;

    const tempo = scenesFile.meta.audio_tempo ?? 1.0;
    const srcAudioPath = findSceneAudioFile(outputAudioDir, scene.id, effectiveCacheKey);
    let audioPublicPath: string | null = null;
    let resolvedPublicAudioAbs: string | null = null;
    if (srcAudioPath) {
      const baseName = basename(srcAudioPath);
      if (Math.abs(tempo - 1.0) > 0.005) {
        const stem = baseName.replace(/\.wav$/i, "");
        const destFileName = `${stem}_t${Math.round(tempo * 100)}.wav`;
        const destPath = join(publicAudioDir, destFileName);
        execFileSync(
          "ffmpeg",
          [
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            srcAudioPath,
            "-af",
            `atempo=${tempo.toFixed(3)}`,
            "-ar",
            "44100",
            "-ac",
            "1",
            "-c:a",
            "pcm_s16le",
            destPath,
          ],
          { stdio: "ignore" },
        );
        audioPublicPath = `audio/${destFileName}`;
        resolvedPublicAudioAbs = destPath;
      } else {
        const destPath = join(publicAudioDir, baseName);
        copyFileSync(srcAudioPath, destPath);
        audioPublicPath = `audio/${baseName}`;
        resolvedPublicAudioAbs = destPath;
      }
    }

    const probedDuration = resolvedPublicAudioAbs ? probeAudioDurationSec(resolvedPublicAudioAbs) : null;
    const rawDurationSec =
      probedDuration ??
      alignment?.durationSec ??
      scene.duration_hint_sec ??
      Math.max(1.2, splitWords(cleanText).length / MOCK_WORDS_PER_SEC);

    // Configurable scene padding (default 0.4s breathing room; 0.0-0.05s for zero-dead-air Shorts)
    const padSec = scene.pad_sec ?? scenesFile.meta.scene_pad_sec ?? 0.4;
    const totalSceneSec = rawDurationSec + padSec;
    const durationInFrames = Math.max(Math.round(fps * 0.8), Math.ceil(totalSceneSec * fps));

    const words =
      alignment && alignment.words.length > 0
        ? alignment.words
        : buildWeightedWordTimestamps(cleanText, rawDurationSec);

    const sfxPublicPaths: string[] = [];
    for (const sfxName of scene.sfx) {
      const resolved = resolveSfxPublicPath(options.projectRoot, sfxName);
      if (resolved) sfxPublicPaths.push(resolved);
    }

    const audioLeadSec = 3 / fps;
    const sfxEvents: BuiltSfxEvent[] = [];
    for (const ev of scene.sfxEvents ?? []) {
      const resolved = resolveSfxPublicPath(options.projectRoot, ev.name);
      if (resolved) {
        const anchoredSec = ev.anchorWord
          ? resolveAnchorWordSec({
              words,
              anchorWord: ev.anchorWord,
              occurrence: ev.anchorOccurrence ?? 1,
              offsetSec: ev.anchorOffsetSec ?? 0,
              audioLeadSec,
            })
          : null;
        const resolvedAtSec =
          ev.atSec ??
          anchoredSec ??
          (ev.at > 1.0 ? ev.at : Number((ev.at * totalSceneSec).toFixed(3)));
        sfxEvents.push({
          name: ev.name,
          publicPath: resolved,
          at: ev.at,
          atSec: Math.min(Math.max(0, totalSceneSec - 0.1), resolvedAtSec),
          volume: ev.volume,
        });
      }
    }

    const resolvedVfx: VfxEvent[] = (scene.vfx ?? []).map((ev) => {
      const anchoredSec = ev.anchorWord
        ? resolveAnchorWordSec({
            words,
            anchorWord: ev.anchorWord,
            occurrence: ev.anchorOccurrence ?? 1,
            offsetSec: ev.anchorOffsetSec ?? 0,
            audioLeadSec,
          })
        : null;
      const startAtSec =
        ev.startAtSec ??
        anchoredSec ??
        (ev.startAt > 1.0 ? ev.startAt : Number((ev.startAt * totalSceneSec).toFixed(3)));
      const durationSec =
        ev.durationSec ??
        (ev.duration > 1.0 ? ev.duration : Number((ev.duration * totalSceneSec).toFixed(3)));
      return {
        ...ev,
        startAtSec: Math.min(Math.max(0, totalSceneSec - 0.1), startAtSec),
        durationSec,
      };
    });

    const resolvedCameraShots: CameraShot[] | undefined = scene.cameraShots?.map((shot, idx) => {
      if (idx === 0 && !shot.anchorWord && shot.startAtSec === undefined) {
        return { ...shot, startAtSec: 0 };
      }
      const anchoredSec = shot.anchorWord
        ? resolveAnchorWordSec({
            words,
            anchorWord: shot.anchorWord,
            occurrence: shot.anchorOccurrence ?? 1,
            offsetSec: shot.anchorOffsetSec ?? 0,
            audioLeadSec,
          })
        : null;
      const startAtSec =
        shot.startAtSec ??
        anchoredSec ??
        (shot.startAt > 1.0 ? shot.startAt : Number((shot.startAt * totalSceneSec).toFixed(3)));
      return {
        ...shot,
        startAtSec: Math.min(Math.max(0, totalSceneSec - 0.2), startAtSec),
      };
    });

    const resolvedVisualCues: BuiltVisualCue[] = (scene.visualCues ?? []).map((cue) => {
      const anchoredSec = cue.anchorWord
        ? resolveAnchorWordSec({
            words,
            anchorWord: cue.anchorWord,
            occurrence: cue.anchorOccurrence ?? 1,
            offsetSec: cue.anchorOffsetSec ?? 0,
            audioLeadSec,
          })
        : null;
      const startSec =
        anchoredSec ??
        (cue.at > 1.0 ? cue.at : Number((cue.at * totalSceneSec).toFixed(3)));
      const clampedStart = Math.min(Math.max(0, totalSceneSec - 0.15), startSec);
      const endSec = cue.duration ? Math.min(totalSceneSec, clampedStart + cue.duration) : undefined;
      return {
        id: cue.id,
        visual: cue.visual,
        startSec: clampedStart,
        endSec,
        label: cue.label,
        highlight: cue.highlight,
      };
    });

    // Auto-Transition SFX: trigger subtle transition foley automatically when not manually doubled
    const autoSfxEvents: BuiltSfxEvent[] = [];
    const hasNear = (targetName: string, targetSec: number) =>
      sfxEvents.some((e) => {
        const eSec = e.atSec ?? (e.at > 1.0 ? e.at : e.at * totalSceneSec);
        return e.name === targetName && Math.abs(eSec - targetSec) < 0.45;
      });

    if (
      (scene.transition_in === "whip_pan_left" || scene.transition_in === "whip_pan_right") &&
      !hasNear("whip_pan", 0)
    ) {
      const p = resolveSfxPublicPath(options.projectRoot, "whip_pan");
      if (p) autoSfxEvents.push({ name: "whip_pan", publicPath: p, at: 0, atSec: 0, volume: 0.22 });
    } else if (
      (scene.transition_in === "zoom_in_cut" || scene.transition_in === "zoom_out_cut") &&
      !hasNear("whoosh_fast", 0)
    ) {
      const p = resolveSfxPublicPath(options.projectRoot, "whoosh_fast");
      if (p) autoSfxEvents.push({ name: "whoosh_fast", publicPath: p, at: 0, atSec: 0, volume: 0.22 });
    }

    // Auto-shot transition SFX for mid-scene zoom_burst & whip_pan shots
    if (resolvedCameraShots && resolvedCameraShots.length > 0) {
      const sorted = [...resolvedCameraShots].sort((a, b) => (a.startAtSec ?? a.startAt) - (b.startAtSec ?? b.startAt));
      for (let i = 0; i < sorted.length; i++) {
        const shot = sorted[i];
        const shotSec = shot.startAtSec ?? (shot.startAt > 1.0 ? shot.startAt : shot.startAt * totalSceneSec);
        const ratio = Math.min(0.95, shotSec / totalSceneSec);
        if (shot.transition === "zoom_burst" && !hasNear("sub_boom", shotSec)) {
          const p = resolveSfxPublicPath(options.projectRoot, "sub_boom");
          if (p) autoSfxEvents.push({ name: "sub_boom", publicPath: p, at: ratio, atSec: shotSec, volume: 0.2 });
        } else if (i > 0 && shot.transition === "whip_pan" && !hasNear("whip_pan", shotSec)) {
          const p = resolveSfxPublicPath(options.projectRoot, "whip_pan");
          if (p) autoSfxEvents.push({ name: "whip_pan", publicPath: p, at: ratio, atSec: shotSec, volume: 0.2 });
        }
      }
    }

    const resolvedParticles3d: Particle3DEmitter[] | undefined = scene.particles_3d?.map((em) => {
      const anchoredSec = em.anchorWord
        ? resolveAnchorWordSec({
            words,
            anchorWord: em.anchorWord,
            occurrence: em.anchorOccurrence ?? 1,
            offsetSec: em.anchorOffsetSec ?? 0,
            audioLeadSec,
          })
        : null;
      const startAtSec =
        em.startAtSec ??
        anchoredSec ??
        (em.startAt > 1.0 ? em.startAt : Number((em.startAt * totalSceneSec).toFixed(3)));
      return {
        ...em,
        startAtSec: Math.min(Math.max(0, totalSceneSec - 0.1), startAtSec),
      };
    });

    const builtCharacters: BuiltCharacter[] = scene.characters.map((char) => {
      const prevX = lastCharacterX.get(char.id);
      lastCharacterX.set(char.id, char.position.x);
      return {
        ...char,
        startXOverride: prevX,
      };
    });

    builtScenes.push({
      id: scene.id,
      speaker: scene.speaker,
      text: scene.text,
      cleanText,
      emotionTags: scene.emotion_tags,
      durationSec: Number(totalSceneSec.toFixed(3)),
      durationInFrames,
      audioPublicPath,
      sfxPublicPaths,
      sfxEvents,
      autoSfxEvents,
      vfx: resolvedVfx,
      visualCues: resolvedVisualCues,
      words,
      camera: scene.camera,
      cameraShots: resolvedCameraShots,
      characters: builtCharacters,
      props: scene.props,
      background: scene.background,
      transitionIn: scene.transition_in,
      transitionOut: scene.transition_out,
      doorOpenAtSec: scene.doorOpenAtSec,
      moodStage: scene.moodStage,
      backgroundCues: scene.backgroundCues,
      layoutStyle: scene.layoutStyle,
      cinematicScene: scene.cinematicScene,
      hideHud: scene.hide_hud,
      particles3d: resolvedParticles3d,
      glbProps: scene.glb_props,
      postFx: scene.post_fx,
      voiceRms30Hz: resolvedPublicAudioAbs ? computeVoiceRms30Hz(resolvedPublicAudioAbs) : undefined,
    });
  }

  const totalFrames = builtScenes.reduce((acc, s) => acc + s.durationInFrames, 0);
  const resolvedAspect = scenesFile.meta.aspect_ratio === "9:16" ? "9:16" : "16:9";
  const bgmTrack = scenesFile.meta.bgm?.track ?? skinCfg.bgm.defaultTrack;
  const bgmPublic = bgmTrack && bgmTrack !== "none" ? resolveSfxPublicPath(options.projectRoot, bgmTrack) : null;
  const bgm = bgmPublic
    ? { publicPath: bgmPublic, volume: scenesFile.meta.bgm?.volume ?? skinCfg.bgm.defaultVolume }
    : null;

  const videoProps: VideoProps = {
    title: scenesFile.meta.title,
    language: scenesFile.meta.language,
    aspectRatio: resolvedAspect,
    fps,
    totalFrames,
    skin: skinCfg.id,
    captionStyle: scenesFile.meta.caption_style,
    captionVariant: scenesFile.meta.caption_variant,
    emphasisWords: scenesFile.meta.emphasis_words,
    engineMode: scenesFile.meta.engine_mode,
    episodeStage: scenesFile.meta.episode_stage,
    bgm,
    thumbnail: scenesFile.meta.thumbnail,
    scenes: builtScenes,
  };

  const outPropsPath = join(options.projectRoot, "src", "generated", "video-props.json");
  writeFileSync(outPropsPath, JSON.stringify(videoProps, null, 2), "utf8");
  console.log(
    `[build-props] Wrote ${builtScenes.length} scenes (${totalFrames} frames, ${(totalFrames / fps).toFixed(2)}s) -> ${outPropsPath}`,
  );
  return videoProps;
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}` || process.argv[1]?.endsWith("build-props.ts")) {
  const args = process.argv.slice(2);
  const projectRoot = resolve(process.cwd());
  const scenesIdx = args.indexOf("--scenes");
  const scenesPath =
    scenesIdx >= 0 && args[scenesIdx + 1]
      ? resolve(args[scenesIdx + 1])
      : join(projectRoot, "public", "scenes.json");
  runBuildProps({ projectRoot, scenesPath });
}
