import React, { useMemo } from "react";
import { Audio } from "@remotion/media";
import { AbsoluteFill, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { CaptionOverlay } from "../components/Caption";
import { Continuous3DWorld } from "../components/three/Continuous3DWorld";
import { getSkinConfig } from "../skins";
import type { VideoProps } from "../types/scene";
import { AUDIO_OFFSET_FRAMES, SceneView } from "./Scene";

const TitleCardOverlay: React.FC<{ text: string; subtitle?: string; durationFrames: number; topPct?: number }> = ({
  text,
  subtitle,
  durationFrames,
  topPct = 10,
}) => {
  const frame = useCurrentFrame();
  const op = interpolate(
    frame,
    [0, 10, Math.max(12, durationFrames - 12), durationFrames],
    [0, 1, 1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );
  return (
    <div
      style={{
        position: "absolute",
        top: `${topPct}%`,
        left: "50%",
        transform: "translateX(-50%)",
        width: "88%",
        textAlign: "center",
        opacity: op,
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          fontSize: 42,
          fontWeight: 900,
          letterSpacing: "0.18em",
          color: "#f8fafc",
          textShadow: "0 4px 20px rgba(0,0,0,0.95), 0 0 28px rgba(56,189,248,0.35)",
        }}
      >
        {text}
      </div>
      {subtitle ? (
        <div
          style={{
            marginTop: 8,
            fontSize: 20,
            fontWeight: 700,
            letterSpacing: "0.26em",
            color: "#94a3b8",
            textShadow: "0 2px 10px rgba(0,0,0,0.95)",
          }}
        >
          {subtitle}
        </div>
      ) : null}
    </div>
  );
};

const EndStampOverlay: React.FC<{ text: string; durationFrames: number }> = ({ text, durationFrames }) => {
  const frame = useCurrentFrame();
  const op = interpolate(frame, [0, 10, Math.max(12, durationFrames - 4), durationFrames], [0, 1, 1, 0.92], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return (
    <div
      style={{
        position: "absolute",
        top: "44%",
        left: "50%",
        transform: "translate(-50%, -50%)",
        opacity: op,
        textAlign: "center",
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          fontSize: 54,
          fontWeight: 900,
          letterSpacing: "0.22em",
          color: "#fbbf24",
          textShadow: "0 0 28px rgba(251,191,36,0.45), 0 4px 12px rgba(0,0,0,0.95)",
        }}
      >
        {text}
      </div>
    </div>
  );
};

const ShortDissolveEnvelope: React.FC<{
  fadeInFrames?: number;
  children: React.ReactNode;
}> = ({ fadeInFrames = 0, children }) => {
  const f = useCurrentFrame();
  if (fadeInFrames <= 0) return <>{children}</>;
  const op = interpolate(f, [0, fadeInFrames], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return <AbsoluteFill style={{ opacity: op }}>{children}</AbsoluteFill>;
};

const MotivatedBlackDipOverlay: React.FC<{
  durationFrames: number;
  dipInFrames?: number;
  dipOutFrames?: number;
  flickerOutFrames?: number;
}> = ({ durationFrames, dipInFrames = 0, dipOutFrames = 0, flickerOutFrames = 0 }) => {
  const f = useCurrentFrame();
  let blackOpacity = 0;
  if (dipInFrames > 0 && f < dipInFrames) {
    blackOpacity = Math.max(
      blackOpacity,
      interpolate(f, [0, dipInFrames], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
    );
  }
  if (dipOutFrames > 0 && f >= durationFrames - dipOutFrames) {
    blackOpacity = Math.max(
      blackOpacity,
      interpolate(f, [durationFrames - dipOutFrames, durationFrames - 1], [0, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      }),
    );
  }
  if (flickerOutFrames > 0 && f >= durationFrames - flickerOutFrames) {
    const rem = durationFrames - f;
    blackOpacity = Math.max(blackOpacity, rem % 2 === 0 ? 0.92 : 0.12);
  }
  if (blackOpacity <= 0.005) return null;
  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#000000",
        opacity: blackOpacity,
        pointerEvents: "none",
      }}
    />
  );
};

export const StickmanVideo: React.FC<VideoProps> = ({
  scenes,
  captionStyle,
  captionVariant,
  captionBottomPct,
  captionMaxWidthPx,
  captionLeftPct,
  emphasisWords,
  engineMode = "scene_blocks",
  episodeStage,
  cinematicVignette,
  bgm,
  fps,
  totalFrames,
  skin,
}) => {
  const { width, height } = useVideoConfig();
  const isPortrait = height > width;
  const safeFps = Math.max(1, fps || 30);
  const fadeInFrames = Math.max(1, Math.round(safeFps * 0.7));
  const fadeOutFrames = Math.max(1, Math.round(safeFps * 1.0));
  const safeTotal = Math.max(1, totalFrames || scenes.reduce((acc, s) => acc + s.durationInFrames, 0));
  const skinCfg = getSkinConfig(skin);
  const rootBg = skinCfg.background.palettes[scenes[0]?.background ?? "office"].top;
  const isContinuous3d = engineMode === "continuous_3d" && Boolean(episodeStage);
  const isBlenderShots = engineMode === "blender_shots";

  const timeline = useMemo(() => {
    let cursor = 0;
    return scenes.map((scene) => {
      const from = cursor;
      const to = cursor + scene.durationInFrames;
      cursor = to;
      const s1Hits = [...(scene.sfxEvents ?? []), ...(scene.autoSfxEvents ?? [])]
        .filter((ev) => ev.volume >= 0.68)
        .map((ev) => {
          const triggerLocal =
            ev.atSec !== undefined
              ? Math.min(scene.durationInFrames - 2, Math.max(0, Math.round(ev.atSec * safeFps)))
              : ev.at > 1.0
                ? Math.min(scene.durationInFrames - 2, Math.max(0, Math.round(ev.at * safeFps)))
                : Math.min(scene.durationInFrames - 2, Math.max(0, Math.round(ev.at * scene.durationInFrames)));
          return from + triggerLocal;
        });
      return { scene, from, to, s1Hits };
    });
  }, [scenes, safeFps]);

  const sceneStarts = useMemo(() => timeline.map((t) => t.from), [timeline]);

  const computeDuckAtFrame = (globalFrame: number): number => {
    const entry = timeline.find((item) => globalFrame >= item.from && globalFrame < item.to);
    if (!entry) return 1.0;

    for (const hitFrame of entry.s1Hits) {
      if (globalFrame >= hitFrame - 3 && globalFrame <= hitFrame + Math.round(safeFps * 1.05)) {
        return 0.22;
      }
    }

    const localFrame = globalFrame - entry.from;
    const audioSec = (localFrame - AUDIO_OFFSET_FRAMES) / safeFps;
    if (entry.scene.words.length > 0) {
      const speaking = entry.scene.words.some(
        (w) => audioSec >= w.startSec - 0.12 && audioSec <= w.endSec + 0.18,
      );
      return speaking ? 0.46 : 1.0;
    }

    return localFrame >= AUDIO_OFFSET_FRAMES && localFrame <= entry.scene.durationInFrames - Math.round(safeFps * 0.35)
      ? 0.46
      : 1.0;
  };

  const computeSfxSpeechDuck = (scene: VideoProps["scenes"][number], sceneLocalFrame: number): number => {
    if (scene.words.length === 0) return 1.0;
    const sampleDuck = (lf: number) => {
      const audioSec = (lf - AUDIO_OFFSET_FRAMES) / safeFps;
      const speaking = scene.words.some(
        (w) => audioSec >= w.startSec - 0.08 && audioSec <= w.endSec + 0.12,
      );
      return speaking ? 0.52 : 1.0;
    };
    return (sampleDuck(sceneLocalFrame - 3) + sampleDuck(sceneLocalFrame) * 2 + sampleDuck(sceneLocalFrame + 3)) / 4;
  };

  return (
    <AbsoluteFill style={{ backgroundColor: rootBg }}>
      {isBlenderShots ? (
        timeline.map(({ scene, from }) => {
          const dur = Math.max(1, scene.durationInFrames);
          const timedSfx = [...(scene.sfxEvents ?? []), ...(scene.autoSfxEvents ?? [])];
          const effVariant = captionVariant ?? skinCfg.caption.displayVariant;
          return (
            <Sequence key={scene.id} name={scene.id} from={from} durationInFrames={dur}>
              {scene.shotClips && scene.shotClips.length > 0 ? (
                (() => {
                  let clipCursor = 0;
                  return scene.shotClips.map((clip, cIdx) => {
                    const clipFrom = clipCursor;
                    clipCursor += clip.durationInFrames;
                    return (
                      <Sequence
                        key={`${scene.id}-clip-${cIdx}`}
                        from={clipFrom}
                        durationInFrames={clip.durationInFrames}
                      >
                        <OffthreadVideo
                          src={staticFile(clip.publicPath)}
                          style={{ width: "100%", height: "100%", objectFit: "cover" }}
                          muted
                        />
                      </Sequence>
                    );
                  });
                })()
              ) : scene.shotVideoPath ? (
                <OffthreadVideo
                  src={staticFile(scene.shotVideoPath)}
                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  muted
                />
              ) : null}
              <MotivatedBlackDipOverlay
                durationFrames={dur}
                dipInFrames={scene.dipInFrames}
                dipOutFrames={scene.dipOutFrames}
                flickerOutFrames={scene.flickerOutFrames}
              />
              {scene.audioPublicPath ? (
                <Sequence from={AUDIO_OFFSET_FRAMES}>
                  <Audio src={staticFile(scene.audioPublicPath)} volume={0.92} />
                </Sequence>
              ) : null}
              {scene.sfxPublicPaths.map((sfxPath, idx) => (
                <Audio key={`${sfxPath}-${idx}`} src={staticFile(sfxPath)} volume={0.28} />
              ))}
              {timedSfx.map((ev, idx) => {
                const triggerFrame =
                  ev.atSec !== undefined
                    ? Math.min(dur - 2, Math.max(0, Math.round(ev.atSec * safeFps)))
                    : ev.at > 1.0
                      ? Math.min(dur - 2, Math.max(0, Math.round(ev.at * safeFps)))
                      : Math.min(dur - 2, Math.max(0, Math.round(ev.at * dur)));
                return (
                  <Sequence key={`sfx-ev-${ev.name}-${idx}`} from={triggerFrame}>
                    <Audio
                      src={staticFile(ev.publicPath)}
                      volume={(f) => ev.volume * computeSfxSpeechDuck(scene, triggerFrame + f)}
                    />
                  </Sequence>
                );
              })}
              {scene.titleCard ? (
                <Sequence
                  from={Math.max(0, Math.round(scene.titleCard.startSec * safeFps))}
                  durationInFrames={Math.max(10, Math.round((scene.titleCard.endSec - scene.titleCard.startSec) * safeFps))}
                >
                  <TitleCardOverlay
                    text={scene.titleCard.text}
                    subtitle={scene.titleCard.subtitle}
                    durationFrames={Math.max(10, Math.round((scene.titleCard.endSec - scene.titleCard.startSec) * safeFps))}
                    topPct={scene.titleCard.topPct}
                  />
                </Sequence>
              ) : null}
              {scene.endStamp ? (
                <Sequence
                  from={Math.max(0, Math.round(scene.endStamp.startSec * safeFps))}
                  durationInFrames={Math.max(10, Math.round((scene.endStamp.endSec - scene.endStamp.startSec) * safeFps))}
                >
                  <EndStampOverlay
                    text={scene.endStamp.text}
                    durationFrames={Math.max(10, Math.round((scene.endStamp.endSec - scene.endStamp.startSec) * safeFps))}
                  />
                </Sequence>
              ) : null}
              {scene.captionSegments && scene.captionSegments.length > 0 ? (
                scene.captionSegments.map((seg, sIdx) => {
                  const segStartF = AUDIO_OFFSET_FRAMES + Math.max(0, Math.round(seg.startSec * safeFps));
                  const segDurF = Math.max(8, Math.round((seg.endSec - seg.startSec) * safeFps) + Math.round(safeFps * 0.35));
                  const relWords = seg.words.map((w) => ({
                    ...w,
                    startSec: Math.max(0, w.startSec - seg.startSec),
                    endSec: Math.max(0, w.endSec - seg.startSec),
                    startMs: Math.max(0, Math.round((w.startSec - seg.startSec) * 1000)),
                    endMs: Math.max(0, Math.round((w.endSec - seg.startSec) * 1000)),
                  }));
                  return (
                    <Sequence key={`${scene.id}-cap-${sIdx}`} from={segStartF} durationInFrames={segDurF}>
                      <CaptionOverlay
                        words={relWords}
                        mode={captionStyle}
                        isPortrait={isPortrait}
                        skin={skinCfg.id}
                        variantOverride={captionVariant}
                        emphasisWords={emphasisWords}
                        speakerAccentColor={seg.accentColor}
                        speakerBadge={seg.badge}
                        bottomOffset={captionBottomPct !== undefined ? `${captionBottomPct}%` : effVariant === "clean_outline" ? "27.7%" : "10%"}
                        maxWidthPx={captionMaxWidthPx}
                        leftPct={captionLeftPct}
                      />
                    </Sequence>
                  );
                })
              ) : (
                <Sequence from={AUDIO_OFFSET_FRAMES}>
                  <CaptionOverlay
                    words={scene.words}
                    mode={captionStyle}
                    isPortrait={isPortrait}
                    skin={skinCfg.id}
                    variantOverride={captionVariant}
                    emphasisWords={emphasisWords}
                    bottomOffset={captionBottomPct !== undefined ? `${captionBottomPct}%` : effVariant === "clean_outline" ? "27.7%" : "11%"}
                    maxWidthPx={captionMaxWidthPx}
                    leftPct={captionLeftPct}
                  />
                </Sequence>
              )}
            </Sequence>
          );
        })
      ) : isContinuous3d && episodeStage ? (
        <>
          <Continuous3DWorld
            episodeStage={episodeStage}
            scenes={scenes}
            sceneStarts={sceneStarts}
            totalFrames={safeTotal}
          />
          {timeline.map(({ scene, from }) => {
            const dur = Math.max(1, scene.durationInFrames);
            const timedSfx = [...(scene.sfxEvents ?? []), ...(scene.autoSfxEvents ?? [])];
            const effVariant = captionVariant ?? skinCfg.caption.displayVariant;
            return (
              <Sequence key={scene.id} name={scene.id} from={from} durationInFrames={dur}>
                {scene.audioPublicPath ? (
                  <Sequence from={AUDIO_OFFSET_FRAMES}>
                    <Audio src={staticFile(scene.audioPublicPath)} volume={0.92} />
                  </Sequence>
                ) : null}
                {scene.sfxPublicPaths.map((sfxPath, idx) => (
                  <Audio key={`${sfxPath}-${idx}`} src={staticFile(sfxPath)} volume={0.28} />
                ))}
                {timedSfx.map((ev, idx) => {
                  const triggerFrame =
                    ev.atSec !== undefined
                      ? Math.min(dur - 2, Math.max(0, Math.round(ev.atSec * safeFps)))
                      : ev.at > 1.0
                        ? Math.min(dur - 2, Math.max(0, Math.round(ev.at * safeFps)))
                        : Math.min(dur - 2, Math.max(0, Math.round(ev.at * dur)));
                  return (
                    <Sequence key={`sfx-ev-${ev.name}-${idx}`} from={triggerFrame}>
                      <Audio
                        src={staticFile(ev.publicPath)}
                        volume={(f) => ev.volume * computeSfxSpeechDuck(scene, triggerFrame + f)}
                      />
                    </Sequence>
                  );
                })}
                <Sequence from={AUDIO_OFFSET_FRAMES}>
                  <CaptionOverlay
                    words={scene.words}
                    mode={captionStyle}
                    isPortrait={isPortrait}
                    skin={skinCfg.id}
                    variantOverride={captionVariant}
                    emphasisWords={emphasisWords}
                    bottomOffset={captionBottomPct !== undefined ? `${captionBottomPct}%` : effVariant === "clean_outline" ? "27.7%" : "11%"}
                    maxWidthPx={captionMaxWidthPx}
                    leftPct={captionLeftPct}
                  />
                </Sequence>
              </Sequence>
            );
          })}
        </>
      ) : (
        timeline.map(({ scene, from }, idx) => {
          const dissolveIn =
            idx > 0 && scene.transitionIn === "fade"
              ? Math.max(4, Math.min(10, scene.dissolveFrames ?? 7))
              : 0;
          const overlapStart = Math.max(0, from - dissolveIn);
          return (
            <Sequence
              key={scene.id}
              name={scene.id}
              from={overlapStart}
              durationInFrames={scene.durationInFrames + dissolveIn}
            >
              <ShortDissolveEnvelope fadeInFrames={dissolveIn}>
                <SceneView
                  scene={scene}
                  captionStyle={captionStyle}
                  captionVariant={captionVariant}
                  emphasisWords={emphasisWords}
                  skin={skinCfg.id}
                />
              </ShortDissolveEnvelope>
            </Sequence>
          );
        })
      )}

      {cinematicVignette ? (
        <AbsoluteFill
          style={{
            pointerEvents: "none",
            background: "radial-gradient(ellipse at center, transparent 58%, rgba(0,0,0,0.34) 100%)",
          }}
        />
      ) : null}

      {/* Soft procedural background music across entire video with fade-in/out & speech/S1 auto-ducking */}
      {bgm ? (
        <Audio
          src={staticFile(bgm.publicPath)}
          loop
          volume={(f) => {
            const fadeIn = Math.min(1, f / fadeInFrames);
            const fadeOut = Math.min(1, Math.max(0, safeTotal - f) / fadeOutFrames);
            const d0 = computeDuckAtFrame(f);
            const dPrev = computeDuckAtFrame(Math.max(0, f - 4));
            const dNext = computeDuckAtFrame(Math.min(safeTotal - 1, f + 4));
            const duck = (dPrev + d0 * 2 + dNext) / 4;
            return bgm.volume * fadeIn * fadeOut * duck;
          }}
        />
      ) : null}
    </AbsoluteFill>
  );
};
