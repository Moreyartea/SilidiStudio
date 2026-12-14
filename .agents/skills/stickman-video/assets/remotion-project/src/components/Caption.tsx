import React, { useMemo } from "react";
import { createTikTokStyleCaptions, type Caption as RemotionCaption } from "@remotion/captions";
import { loadFont } from "@remotion/google-fonts/Montserrat";
import { spring, useCurrentFrame, useVideoConfig } from "remotion";
import { getSkinConfig, type SkinConfig } from "../skins";
import type { SkinId, WordTimestamp } from "../types/scene";

const { fontFamily: montserratFont } = loadFont("normal", {
  weights: ["800", "900"],
  subsets: ["latin"],
});

interface CaptionOverlayProps {
  words: WordTimestamp[];
  mode: "karaoke" | "sentence" | "none";
  isPortrait: boolean;
  skin?: SkinId;
  bottomOffset?: string;
  maxWidthPx?: number;
  leftPct?: number;
  speakerAccentColor?: string;
  speakerBadge?: string;
  variantOverride?: "box" | "clean_outline";
  emphasisWords?: string[];
}

function chunkTokensByMaxWords<T extends { text: string; fromMs: number; toMs: number }>(
  pages: Array<{ text: string; startMs: number; durationMs: number; tokens: T[] }>,
  maxWords: number,
): Array<{ text: string; startMs: number; durationMs: number; tokens: T[] }> {
  if (maxWords <= 0) return pages;
  const out: Array<{ text: string; startMs: number; durationMs: number; tokens: T[] }> = [];
  for (const page of pages) {
    if (page.tokens.length <= maxWords) {
      out.push(page);
      continue;
    }
    const localChunks: T[][] = [];
    for (let i = 0; i < page.tokens.length; i += maxWords) {
      localChunks.push(page.tokens.slice(i, i + maxWords));
    }
    // Prevent lonely 1-word orphan on final chunk
    if (localChunks.length >= 2 && localChunks[localChunks.length - 1].length === 1) {
      const lastTok = localChunks.pop()![0];
      localChunks[localChunks.length - 1].push(lastTok);
    }
    for (const slice of localChunks) {
      const startMs = slice[0]?.fromMs ?? page.startMs;
      const endMs = slice[slice.length - 1]?.toMs ?? startMs + 250;
      out.push({
        text: slice.map((t) => t.text).join(""),
        startMs,
        durationMs: Math.max(80, endMs - startMs),
        tokens: slice,
      });
    }
  }
  return out;
}

const CaptionToken: React.FC<{
  text: string;
  fromMs: number;
  toMs: number;
  currentMs: number;
  fps: number;
  mode: "karaoke" | "sentence" | "none";
  isPortrait: boolean;
  capCfg: SkinConfig["caption"];
  displayVariant: "box" | "clean_outline";
  speakerAccentColor?: string;
  emphasisSet: Set<string>;
  resScale: number;
}> = ({
  text,
  fromMs,
  toMs,
  currentMs,
  fps,
  mode,
  isPortrait,
  capCfg,
  displayVariant,
  speakerAccentColor,
  emphasisSet,
  resScale,
}) => {
  const isActive = mode === "karaoke" && currentMs >= fromMs && currentMs <= toMs;
  const isSpoken = mode === "karaoke" && currentMs > toMs;

  const activeFrame = isActive ? Math.max(0, Math.round(((currentMs - fromMs) / 1000) * fps)) : 0;
  const pop = isActive
    ? spring({
        frame: activeFrame,
        fps,
        config: { damping: 18, stiffness: 360, mass: 0.35 },
      })
    : 0;
  const cleanWord = text.trim();
  const bare = cleanWord.toLowerCase().replace(/[^a-z0-9-]/g, "");
  const isEmphasized = emphasisSet.has(bare);

  if (displayVariant === "clean_outline") {
    // Pass #6 V1 Forensic Upgrade: instant 1-2f micro-pop settle (1.045 -> 1.00, zero rubbery spring lag!)
    const fontSize = Math.round((isPortrait ? 66 : 54) * resScale);
    const strokePx = Math.max(3, Math.round((capCfg.strokeWidthPx ?? (isPortrait ? 8 : 7)) * resScale));
    const microPop = isActive ? (activeFrame === 0 ? 1.048 : activeFrame === 1 ? 1.02 : 1.0) : 1.0;
    const shadowY = Math.max(1, Math.round(3 * resScale));
    const shadowBlur = Math.max(4, Math.round(12 * resScale));
    const color = isActive
      ? isEmphasized
        ? "#facc15"
        : speakerAccentColor ?? capCfg.activeColor
      : isSpoken
        ? capCfg.spokenColor
        : capCfg.upcomingColor;

    return (
      <span
        style={{
          display: "inline-block",
          fontFamily: capCfg.fontFamily ?? montserratFont,
          fontSize,
          fontWeight: 900,
          letterSpacing: capCfg.letterSpacing ?? "-0.02em",
          textTransform: capCfg.textTransform ?? "none",
          color,
          margin: `0 ${Math.max(2, Math.round(4 * resScale))}px`,
          WebkitTextStroke: `${strokePx}px #140e1c`,
          paintOrder: "stroke fill",
          textShadow: `0 ${shadowY}px 0 #140e1c, 0 ${shadowY * 2}px ${shadowBlur}px rgba(10, 6, 18, 0.72)`,
          transform: `scale(${microPop.toFixed(3)})`,
        }}
      >
        {cleanWord}
      </span>
    );
  }

  const fontSize = isPortrait ? 44 : 42;
  const wordScale = isActive ? 1 + pop * 0.08 : 1;
  let activeBg = speakerAccentColor ?? capCfg.activeBg;
  let activeColor = speakerAccentColor ? "#0f172a" : capCfg.activeColor;
  let activeBorder = speakerAccentColor ? "2px solid #ffffff" : capCfg.activeBorder;
  let activeShadow = capCfg.activeTextShadow;
  let extraTransform = "";

  if (isActive && isEmphasized) {
    activeBg = "#dc2626";
    activeColor = "#fef08a";
    activeBorder = "2px solid #facc15";
    activeShadow = "0 0 18px rgba(239, 68, 68, 0.85)";
    extraTransform = ` scale(${(1 + pop * 0.15).toFixed(3)}) rotate(-1.5deg)`;
  }

  return (
    <span
      style={{
        display: "inline-block",
        fontFamily: capCfg.fontFamily ?? montserratFont,
        fontSize,
        fontWeight: 900,
        letterSpacing: capCfg.letterSpacing,
        textTransform: capCfg.textTransform,
        color: isActive ? activeColor : isSpoken ? capCfg.spokenColor : capCfg.upcomingColor,
        backgroundColor: isActive ? activeBg : "transparent",
        border: isActive && activeBorder ? activeBorder : "1px solid transparent",
        padding: isActive ? "2px 10px" : "2px 4px",
        margin: "0 4px",
        borderRadius: capCfg.activeRadius,
        transform: isActive && extraTransform ? extraTransform.trim() : `scale(${wordScale.toFixed(3)})`,
        textShadow: isActive ? activeShadow : capCfg.defaultTextShadow,
      }}
    >
      {cleanWord}
    </span>
  );
};

export const CaptionOverlay: React.FC<CaptionOverlayProps> = ({
  words,
  mode,
  isPortrait,
  skin = "lidi",
  bottomOffset,
  maxWidthPx,
  leftPct,
  speakerAccentColor,
  speakerBadge,
  variantOverride,
  emphasisWords = [],
}) => {
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();
  const resScale = isPortrait ? Math.max(0.4, width / 1080) : Math.max(0.4, width / 1920);
  const currentMs = (frame / fps) * 1000;
  const capCfg = getSkinConfig(skin).caption;
  const displayVariant = variantOverride ?? capCfg.displayVariant ?? "box";
  const maxWordsPerPage =
    displayVariant === "clean_outline" ? capCfg.maxWordsPerPage ?? 2 : capCfg.maxWordsPerPage ?? 0;

  const emphasisSet = useMemo(
    () => new Set(emphasisWords.map((w) => w.trim().toLowerCase().replace(/[^a-z0-9-]/g, ""))),
    [emphasisWords],
  );

  const pages = useMemo(() => {
    if (mode === "none" || words.length === 0) {
      return [];
    }

    const remotionCaptions: RemotionCaption[] = words.map((w, idx) => ({
      text: idx === 0 ? w.word : ` ${w.word}`,
      startMs: w.startMs,
      endMs: w.endMs,
      timestampMs: Math.round((w.startMs + w.endMs) / 2),
      confidence: 1,
    }));

    const { pages: grouped } = createTikTokStyleCaptions({
      captions: remotionCaptions,
      combineTokensWithinMilliseconds:
        mode === "sentence" ? 3200 : displayVariant === "clean_outline" ? 320 : 1200,
    });
    return mode === "sentence" ? grouped : chunkTokensByMaxWords(grouped, maxWordsPerPage);
  }, [words, mode, displayVariant, maxWordsPerPage]);

  if (mode === "none" || pages.length === 0) {
    return null;
  }

  const activePage = pages.find((page, index) => {
    const nextPage = pages[index + 1];
    const pageEnd = nextPage ? nextPage.startMs : page.startMs + page.durationMs + 300;
    return currentMs >= page.startMs && currentMs < pageEnd;
  });

  if (!activePage) {
    return null;
  }

  return (
    <div
      style={{
        position: "absolute",
        left: leftPct !== undefined ? `${leftPct}%` : "50%",
        // 4/4 Pixel-Locked RULE.md #11: bottom 27.7% (Y_center ≈ 70.5%, safe above Shorts UI & below faces)
        bottom: isPortrait ? (bottomOffset ?? (displayVariant === "clean_outline" ? "27.7%" : "20%")) : 54,
        transform: "translateX(-50%)",
        width: maxWidthPx ? `${maxWidthPx}px` : (isPortrait ? "92%" : "80%"),
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: isPortrait ? 8 : 6,
        pointerEvents: "none",
      }}
    >
      {speakerBadge ? (
        <div
          style={{
            fontFamily: capCfg.fontFamily ?? montserratFont,
            fontSize: isPortrait ? 20 : 18,
            fontWeight: 900,
            letterSpacing: "0.14em",
            textTransform: "uppercase",
            color: speakerAccentColor ?? "#f8fafc",
            backgroundColor: "rgba(9, 13, 22, 0.82)",
            border: `2px solid ${speakerAccentColor ?? "rgba(248,250,252,0.45)"}`,
            borderRadius: 999,
            padding: "4px 16px",
            boxShadow: "0 4px 14px rgba(0,0,0,0.65)",
          }}
        >
          {speakerBadge}
        </div>
      ) : null}
      <div
        style={
          displayVariant === "clean_outline"
            ? {
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "center",
                alignItems: "center",
                gap: isPortrait ? "6px 18px" : "6px 14px",
                padding: "4px 12px",
                textAlign: "center",
                lineHeight: 1.18,
                maxWidth: "100%",
              }
            : {
                backgroundColor: capCfg.containerBg,
                backdropFilter: capCfg.backdropBlurPx > 0 ? `blur(${capCfg.backdropBlurPx}px)` : undefined,
                border: speakerAccentColor ? `2.5px solid ${speakerAccentColor}` : capCfg.containerBorder,
                padding: isPortrait ? "14px 24px" : "14px 28px",
                borderRadius: capCfg.containerRadius,
                boxShadow: capCfg.containerShadow,
                textAlign: "center",
                lineHeight: isPortrait ? 1.32 : 1.38,
                maxWidth: "100%",
                fontSize: isPortrait ? 44 : 42,
              }
        }
      >
        {activePage.tokens.map((token, idx) => (
          <CaptionToken
            key={`${token.fromMs}-${idx}`}
            text={token.text}
            fromMs={token.fromMs}
            toMs={token.toMs}
            currentMs={currentMs}
            fps={fps}
            mode={mode}
            isPortrait={isPortrait}
            capCfg={capCfg}
            displayVariant={displayVariant}
            speakerAccentColor={speakerAccentColor}
            emphasisSet={emphasisSet}
            resScale={resScale}
          />
        ))}
      </div>
    </div>
  );
};
