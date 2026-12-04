import React, { useMemo } from "react";
import { Audio } from "@remotion/media";
import { AbsoluteFill, OffthreadVideo, Sequence, staticFile, useVideoConfig } from "remotion";
import { CaptionOverlay } from "../components/Caption";
import { Continuous3DWorld } from "../components/three/Continuous3DWorld";
import { getSkinConfig } from "../skins";
import type { VideoProps } from "../types/scene";
import { AUDIO_OFFSET_FRAMES, SceneView } from "./Scene";

export const StickmanVideo: React.FC<VideoProps> = ({
  scenes,
  captionStyle,
  captionVariant,
  emphasisWords,
  engineMode = "scene_blocks",
  episodeStage,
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
                  bottomOffset={effVariant === "clean_outline" ? "19%" : "11%"}
                />
              </Sequence>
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
                    bottomOffset={effVariant === "clean_outline" ? "19%" : "11%"}
                  />
                </Sequence>
              </Sequence>
            );
          })}
        </>
      ) : (
        timeline.map(({ scene, from }) => (
          <Sequence
            key={scene.id}
            name={scene.id}
            from={from}
            durationInFrames={scene.durationInFrames}
          >
            <SceneView
              scene={scene}
              captionStyle={captionStyle}
              captionVariant={captionVariant}
              emphasisWords={emphasisWords}
              skin={skinCfg.id}
            />
          </Sequence>
        ))
      )}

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
