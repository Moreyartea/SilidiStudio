import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { slugifyTitle } from "../lib/text-utils";
import { ScenesFileSchema, type VideoProps } from "../types/scene";
import { runBuildProps } from "./build-props";
import {
  allocateNextVersionPath,
  DEFAULT_MAX_KEEP_VERSIONS,
  deriveShortTitle,
  pruneOldVideoVersions,
  resolveWorkspaceOutputRoot,
} from "./output-manager";

function runRemotionCmd(projectRoot: string, remotionArgs: string[]) {
  const remotionCli = join(projectRoot, "node_modules", "@remotion", "cli", "remotion-cli.js");
  const res = spawnSync(process.execPath, [remotionCli, ...remotionArgs], {
    cwd: projectRoot,
    stdio: "inherit",
  });
  if (res.status !== 0) {
    throw new Error(`remotion ${remotionArgs[0]} failed with exit code ${res.status}`);
  }
}

function findBundledHeadlessShellWin(projectRoot: string): string | null {
  const base = join(projectRoot, "node_modules", ".remotion", "chrome-headless-shell");
  if (!existsSync(base)) return null;
  for (const ver of readdirSync(base)) {
    const candidate = join(base, ver, "win64", "chrome-headless-shell-win64", "chrome-headless-shell.exe");
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

function findSystemBrowserWin(): string | null {
  const sysDrive = process.env.SystemDrive || "C:";
  const progFiles = process.env.ProgramFiles || join(sysDrive, "Program Files");
  const progFilesX86 = process.env["ProgramFiles(x86)"] || join(sysDrive, "Program Files (x86)");
  const candidates = [
    process.env.REMOTION_BROWSER_EXECUTABLE,
    join(progFiles, "Google", "Chrome", "Application", "chrome.exe"),
    join(progFilesX86, "Google", "Chrome", "Application", "chrome.exe"),
    process.env.LOCALAPPDATA
      ? join(process.env.LOCALAPPDATA, "Google", "Chrome", "Application", "chrome.exe")
      : undefined,
    join(progFilesX86, "Microsoft", "Edge", "Application", "msedge.exe"),
    join(progFiles, "Microsoft", "Edge", "Application", "msedge.exe"),
  ];
  for (const p of candidates) {
    if (p && existsSync(p)) return p;
  }
  return null;
}

/**
 * On Windows, deeply nested skill paths can push Remotion's bundled
 * chrome-headless-shell.exe past the 260-char MAX_PATH limit of libuv spawn,
 * and headless-shell 8.3 short paths can trigger Chromium GPU process errors.
 * Use system Chrome/Edge when the project path would trigger MAX_PATH, or
 * fall back to 8.3 short path + swangle if no system browser is found.
 */
function resolveWindowsBrowserFlag(projectRoot: string, hasThreeD = false): string[] {
  if (process.env.REMOTION_BROWSER_EXECUTABLE && existsSync(process.env.REMOTION_BROWSER_EXECUTABLE)) {
    const flags = [`--browser-executable=${process.env.REMOTION_BROWSER_EXECUTABLE}`];
    if (process.env.REMOTION_GL) {
      flags.push(`--gl=${process.env.REMOTION_GL}`);
    } else if (hasThreeD) {
      flags.push("--gl=angle");
    }
    return flags;
  }
  if (process.platform !== "win32") {
    if (process.env.REMOTION_GL) return [`--gl=${process.env.REMOTION_GL}`];
    return hasThreeD ? ["--gl=angle"] : [];
  }

  let exe = findBundledHeadlessShellWin(projectRoot);
  const likelyExceedsMaxPath = exe ? exe.length >= 245 : projectRoot.length >= 100;

  if (likelyExceedsMaxPath) {
    const sysBrowser = findSystemBrowserWin();
    if (sysBrowser) {
      const flags = [`--browser-executable=${sysBrowser}`];
      if (process.env.REMOTION_GL) {
        flags.push(`--gl=${process.env.REMOTION_GL}`);
      } else if (hasThreeD) {
        flags.push("--gl=angle");
      }
      return flags;
    }
  }

  const glFlag = `--gl=${process.env.REMOTION_GL || "swangle"}`;
  if (!exe) {
    runRemotionCmd(projectRoot, ["browser", "ensure"]);
    exe = findBundledHeadlessShellWin(projectRoot);
  }
  if (!exe || exe.length < 245) {
    return process.env.REMOTION_GL ? [glFlag] : [];
  }

  try {
    const shortOut = execFileSync("cmd.exe", ["/c", `for %I in ("${exe}") do @echo %~sI`], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    if (shortOut && shortOut.length < 245 && existsSync(shortOut)) {
      return [glFlag, `--browser-executable=${shortOut}`];
    }
  } catch {
    // fallback to \\?\ extended path prefix
  }
  return [glFlag, `--browser-executable=\\\\?\\${exe}`];
}

function renderThumbnailAsset(options: {
  projectRoot: string;
  bundleDir: string;
  propsPath: string;
  videoProps: VideoProps;
  compositionId: string;
  outFile?: string;
  targetThumbPath: string;
  browserFlags: string[];
}): string {
  const {
    projectRoot,
    bundleDir,
    propsPath,
    videoProps,
    compositionId,
    outFile,
    targetThumbPath,
    browserFlags,
  } = options;
  const wantsJpg = targetThumbPath.toLowerCase().endsWith(".jpg") || targetThumbPath.toLowerCase().endsWith(".jpeg");
  const tmpPngPath = wantsJpg ? targetThumbPath.replace(/\.jpe?g$/i, ".__tmp_thumb.png") : targetThumbPath;
  const useCustomPoster = Boolean(videoProps.thumbnail) && compositionId === "StickmanVideoPortrait";
  const thumbFrame = Math.min(Math.max(15, Math.floor(videoProps.totalFrames * 0.2)), videoProps.totalFrames - 1);

  try {
    const stillArgs = useCustomPoster
      ? ["still", bundleDir, "StickmanThumbnailPortrait", tmpPngPath, `--props=${propsPath}`, ...browserFlags]
      : ["still", bundleDir, compositionId, tmpPngPath, `--frame=${thumbFrame}`, `--props=${propsPath}`, ...browserFlags];
    runRemotionCmd(projectRoot, stillArgs);
  } catch {
    if (!outFile || !existsSync(outFile)) {
      throw new Error(`Thumbnail render failed for ${compositionId}`);
    }
    execFileSync(
      "ffmpeg",
      ["-y", "-hide_banner", "-loglevel", "error", "-i", outFile, "-vf", "select=eq(n\\,15)", "-vframes", "1", tmpPngPath],
      { stdio: "inherit" },
    );
  }

  if (wantsJpg) {
    execFileSync(
      "ffmpeg",
      ["-y", "-hide_banner", "-loglevel", "error", "-i", tmpPngPath, "-q:v", "2", targetThumbPath],
      { stdio: "inherit" },
    );
    if (existsSync(tmpPngPath)) {
      unlinkSync(tmpPngPath);
    }
  }
  return targetThumbPath;
}

export function runRenderCli(options: {
  projectRoot: string;
  scenesPath: string;
  mode: "preview" | "final" | "thumbnail";
  aspectOverride?: "16:9" | "9:16" | "both";
  thumbOut?: string;
  shortTitleOverride?: string;
  maxKeepVersions?: number;
}): string[] {
  const scenesRaw = JSON.parse(readFileSync(options.scenesPath, "utf8"));
  const scenesFile = ScenesFileSchema.parse(scenesRaw);
  const propsPath = join(options.projectRoot, "src", "generated", "video-props.json");
  const videoProps =
    options.mode === "thumbnail"
      ? runBuildProps({ projectRoot: options.projectRoot, scenesPath: options.scenesPath })
      : (JSON.parse(readFileSync(propsPath, "utf8")) as VideoProps);

  const workspaceOutputRoot = resolveWorkspaceOutputRoot(options.projectRoot);
  const shortTitle = deriveShortTitle(
    scenesFile.meta.title,
    options.shortTitleOverride ?? scenesFile.meta.short_title,
  );
  const maxKeep = options.maxKeepVersions ?? DEFAULT_MAX_KEEP_VERSIONS;
  const finalDir = join(workspaceOutputRoot, shortTitle);
  mkdirSync(finalDir, { recursive: true });

  const slug = slugifyTitle(scenesFile.meta.title);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const requestedAspect = options.aspectOverride ?? scenesFile.meta.aspect_ratio;
  const hasThreeD =
    scenesFile.meta.engine_mode === "continuous_3d" ||
    scenesFile.scenes.some((s) => s.layoutStyle === "three_d");
  const browserFlags = resolveWindowsBrowserFlag(options.projectRoot, hasThreeD);
  const bundleDir = join(options.projectRoot, "dist");
  console.log(`[render] Bundling Remotion project -> ${bundleDir}`);
  runRemotionCmd(options.projectRoot, ["bundle", "src/index.ts", `--out-dir=${bundleDir}`]);

  if (options.mode === "thumbnail") {
    const ext = videoProps.thumbnail?.outputFormat === "png" ? "png" : "jpg";
    const targetThumbPath = options.thumbOut
      ? resolve(options.thumbOut)
      : join(finalDir, `${slug}_9x16_${stamp}_thumb.${ext}`);
    const outThumb = renderThumbnailAsset({
      projectRoot: options.projectRoot,
      bundleDir,
      propsPath,
      videoProps,
      compositionId: "StickmanVideoPortrait",
      targetThumbPath,
      browserFlags,
    });
    return [outThumb];
  }

  const targets: Array<{ id: string; tag: string }> = [];

  if (options.mode === "preview") {
    const id = requestedAspect === "9:16" ? "StickmanVideoPortrait" : "StickmanVideo";
    targets.push({ id, tag: requestedAspect === "9:16" ? "9x16_preview" : "16x9_preview" });
  } else {
    if (requestedAspect === "16:9" || requestedAspect === "both") {
      targets.push({ id: "StickmanVideo", tag: "16x9" });
    }
    if (requestedAspect === "9:16" || requestedAspect === "both") {
      targets.push({ id: "StickmanVideoPortrait", tag: "9x16" });
    }
  }

  const concurrency = process.env.REMOTION_CONCURRENCY || (hasThreeD ? "1" : "2");

  const outputs: string[] = [];
  const multipleFinalTargets = options.mode === "final" && targets.length > 1;
  for (const target of targets) {
    const suffix = multipleFinalTargets ? `(${target.tag})` : undefined;
    const alloc =
      options.mode === "final"
        ? allocateNextVersionPath({ outputRoot: workspaceOutputRoot, shortTitle, suffix })
        : null;
    const previewDir = join(workspaceOutputRoot, "_preview", shortTitle);
    if (options.mode === "preview") {
      mkdirSync(previewDir, { recursive: true });
    }
    const outFile = alloc
      ? alloc.mp4Path
      : join(previewDir, `${shortTitle} - Preview_${target.tag}_${stamp}.mp4`);
    const renderArgs = [
      "render",
      bundleDir,
      target.id,
      outFile,
      `--props=${propsPath}`,
      `--concurrency=${concurrency}`,
      "--overwrite",
      ...browserFlags,
    ];
    if (options.mode === "preview") {
      renderArgs.push("--scale=0.5");
    }
    console.log(`[render] Rendering ${target.id} -> ${outFile}`);
    runRemotionCmd(options.projectRoot, renderArgs);
    outputs.push(outFile);

    if (options.mode === "final" && alloc) {
      const thumbExt =
        target.id === "StickmanVideoPortrait" && videoProps.thumbnail
          ? videoProps.thumbnail.outputFormat === "png"
            ? "png"
            : "jpg"
          : "png";
      const thumbPath = renderThumbnailAsset({
        projectRoot: options.projectRoot,
        bundleDir,
        propsPath,
        videoProps,
        compositionId: target.id,
        outFile,
        targetThumbPath: outFile.replace(/\.mp4$/, `_thumb.${thumbExt}`),
        browserFlags,
      });

      const metaOut = outFile.replace(/\.mp4$/, "_meta.json");
      const relVideoPath = relative(options.projectRoot, outFile).replace(/\\/g, "/");
      const relThumbPath = relative(options.projectRoot, thumbPath).replace(/\\/g, "/");
      writeFileSync(
        metaOut,
        JSON.stringify(
          {
            title: scenesFile.meta.title,
            shortTitle: alloc.shortTitle,
            version: alloc.version,
            language: scenesFile.meta.language,
            aspect: target.tag,
            durationSec: Number((videoProps.totalFrames / videoProps.fps).toFixed(2)),
            fps: videoProps.fps,
            videoPath: relVideoPath,
            thumbnailPath: relThumbPath,
            createdAt: new Date().toISOString(),
          },
          null,
          2,
        ),
        "utf8",
      );

      // Rolling retention: automatically delete oldest versions after new render succeeds
      const pruned = pruneOldVideoVersions({
        titleDir: alloc.titleDir,
        shortTitle: alloc.shortTitle,
        newestMp4Path: outFile,
        maxKeep,
        suffix,
      });
      console.log(
        `[render] Saved "${alloc.shortTitle} - Versi ${alloc.version}.mp4" (kept=${pruned.kept.length}, deleted=${pruned.deleted.length})`,
      );
    }
  }

  return outputs;
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}` || process.argv[1]?.endsWith("render-cli.ts")) {
  const args = process.argv.slice(2);
  const projectRoot = resolve(process.cwd());
  const mode: "preview" | "final" | "thumbnail" = args.includes("--thumb-only")
    ? "thumbnail"
    : args.includes("--preview")
      ? "preview"
      : "final";
  const scenesIdx = args.indexOf("--scenes");
  const aspectIdx = args.indexOf("--aspect");
  const thumbOutIdx = args.indexOf("--thumb-out");
  const titleIdx = args.indexOf("--title");
  const maxKeepIdx = args.indexOf("--max-keep");
  const scenesPath =
    scenesIdx >= 0 && args[scenesIdx + 1]
      ? resolve(args[scenesIdx + 1])
      : join(projectRoot, "public", "scenes.json");
  const aspectRaw = aspectIdx >= 0 ? args[aspectIdx + 1] : undefined;
  const aspectOverride =
    aspectRaw === "16:9" || aspectRaw === "9:16" || aspectRaw === "both" ? aspectRaw : undefined;
  const thumbOut = thumbOutIdx >= 0 && args[thumbOutIdx + 1] ? resolve(args[thumbOutIdx + 1]) : undefined;
  const shortTitleOverride = titleIdx >= 0 && args[titleIdx + 1] ? args[titleIdx + 1] : undefined;
  const maxKeepRaw = maxKeepIdx >= 0 && args[maxKeepIdx + 1] ? Number.parseInt(args[maxKeepIdx + 1], 10) : NaN;
  const maxKeepVersions = Number.isFinite(maxKeepRaw) && maxKeepRaw >= 1 ? maxKeepRaw : DEFAULT_MAX_KEEP_VERSIONS;

  const files = runRenderCli({
    projectRoot,
    scenesPath,
    mode,
    aspectOverride,
    thumbOut,
    shortTitleOverride,
    maxKeepVersions,
  });
  console.log("[render] Completed:", files.join(", "));
}
