import { existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from "node:fs";
import { basename, join, resolve } from "node:path";

export const DEFAULT_MAX_KEEP_VERSIONS = 2;
export const MIN_VALID_VIDEO_BYTES = 100_000;

export function resolveWorkspaceOutputRoot(projectRoot: string): string {
  const envRoot = process.env.SILIDI_OUTPUT_ROOT?.trim();
  if (envRoot) {
    return resolve(envRoot);
  }
  // .agents/skills/stickman-video/assets/remotion-project -> 4 levels up is workspace root
  const candidateWorkspaceRoot = resolve(projectRoot, "..", "..", "..", "..");
  if (existsSync(join(candidateWorkspaceRoot, ".agents"))) {
    return join(candidateWorkspaceRoot, "output");
  }
  return join(projectRoot, "output");
}

export function sanitizeShortTitle(rawTitle: string, maxLen = 48): string {
  const stripped = (rawTitle || "")
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!stripped) return "Video";
  if (stripped.length <= maxLen) return stripped;
  const cut = stripped.slice(0, maxLen).replace(/\s+\S*$/, "").trim();
  return cut || stripped.slice(0, maxLen).trim();
}

export function deriveShortTitle(rawTitle: string, explicitShortTitle?: string): string {
  if (explicitShortTitle && explicitShortTitle.trim()) {
    return sanitizeShortTitle(explicitShortTitle);
  }
  // Split at common subtitle dividers (colon, em-dash, en-dash, pipe, " vs ") to keep names concise
  const head = (rawTitle || "")
    .split(/\s*(?::|—|–|\||(?:\s+vs\.?\s+))\s*/i)[0]
    ?.trim();
  return sanitizeShortTitle(head || rawTitle, 38);
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function versionRegex(shortTitle: string, suffix?: string): RegExp {
  const label = suffix ? `${shortTitle} ${suffix}`.trim() : shortTitle;
  return new RegExp(`^${escapeRegExp(label)} - Versi (\\d+)\\.mp4$`, "i");
}

export function listVersionedVideos(
  titleDir: string,
  shortTitle: string,
  suffix?: string,
): Array<{ version: number; filePath: string }> {
  if (!existsSync(titleDir)) return [];
  const pat = versionRegex(shortTitle, suffix);
  const found: Array<{ version: number; filePath: string }> = [];
  for (const name of readdirSync(titleDir)) {
    const m = pat.exec(name);
    if (m) {
      found.push({ version: Number.parseInt(m[1], 10), filePath: join(titleDir, name) });
    }
  }
  found.sort((a, b) => a.version - b.version);
  return found;
}

export function allocateNextVersionPath(options: {
  outputRoot: string;
  shortTitle: string;
  suffix?: string;
}): { titleDir: string; shortTitle: string; version: number; mp4Path: string } {
  const safeTitle = sanitizeShortTitle(options.shortTitle);
  const titleDir = join(options.outputRoot, safeTitle);
  mkdirSync(titleDir, { recursive: true });
  const existing = listVersionedVideos(titleDir, safeTitle, options.suffix);
  const version = existing.length > 0 ? existing[existing.length - 1].version + 1 : 1;
  const label = options.suffix ? `${safeTitle} ${options.suffix}`.trim() : safeTitle;
  return {
    titleDir,
    shortTitle: safeTitle,
    version,
    mp4Path: join(titleDir, `${label} - Versi ${version}.mp4`),
  };
}

function removeSidecars(mp4Path: string): void {
  const stem = mp4Path.replace(/\.mp4$/i, "");
  for (const ext of ["_meta.json", "_thumb.jpg", "_thumb.png", "_watch_grid.jpg"]) {
    const p = `${stem}${ext}`;
    if (existsSync(p)) {
      try {
        unlinkSync(p);
      } catch {
        // ignore sidecar cleanup errors
      }
    }
  }
}

export function pruneOldVideoVersions(options: {
  titleDir: string;
  shortTitle: string;
  newestMp4Path: string;
  maxKeep?: number;
  suffix?: string;
  minValidBytes?: number;
}): { kept: string[]; deleted: string[] } {
  const maxKeep = options.maxKeep ?? DEFAULT_MAX_KEEP_VERSIONS;
  const minBytes = options.minValidBytes ?? MIN_VALID_VIDEO_BYTES;
  const safeTitle = sanitizeShortTitle(options.shortTitle);

  // Safety guard: never delete older versions unless the newly rendered MP4 exists and is valid
  if (!existsSync(options.newestMp4Path) || statSync(options.newestMp4Path).size < minBytes) {
    return {
      kept: listVersionedVideos(options.titleDir, safeTitle, options.suffix).map((x) => x.filePath),
      deleted: [],
    };
  }

  const versions = listVersionedVideos(options.titleDir, safeTitle, options.suffix);
  if (maxKeep < 1 || versions.length <= maxKeep) {
    return { kept: versions.map((x) => x.filePath), deleted: [] };
  }

  const toDelete = versions.slice(0, versions.length - maxKeep);
  const deleted: string[] = [];
  for (const item of toDelete) {
    try {
      unlinkSync(item.filePath);
      removeSidecars(item.filePath);
      deleted.push(item.filePath);
      console.log(`[output] Auto-deleted old version: ${basename(item.filePath)}`);
    } catch (err) {
      console.warn(`[output] Failed to delete ${item.filePath}:`, err);
    }
  }

  const kept = listVersionedVideos(options.titleDir, safeTitle, options.suffix).map((x) => x.filePath);
  return { kept, deleted };
}

export function findLatestOutputVideos(outputRoot: string, shortTitle?: string): string[] {
  if (!existsSync(outputRoot)) return [];
  const results: Array<{ path: string; mtimeMs: number }> = [];

  const scanDir = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      const st = statSync(full);
      if (st.isDirectory()) {
        if (name.toLowerCase() !== "preview") {
          scanDir(full);
        }
      } else if (name.toLowerCase().endsWith(".mp4") && !name.includes("_preview")) {
        results.push({ path: full, mtimeMs: st.mtimeMs });
      }
    }
  };

  if (shortTitle) {
    const specificDir = join(outputRoot, sanitizeShortTitle(shortTitle));
    if (existsSync(specificDir)) {
      scanDir(specificDir);
    }
  }
  if (results.length === 0) {
    scanDir(outputRoot);
  }
  results.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return results.map((r) => r.path);
}
