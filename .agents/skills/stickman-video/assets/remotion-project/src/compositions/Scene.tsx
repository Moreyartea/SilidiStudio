import React from "react";
import { Audio } from "@remotion/media";
import {
  AbsoluteFill,
  Easing,
  interpolate,
  Sequence,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { Background, getBackdropBaseColor } from "../components/Background";
import { CameraRig, useCameraRigState } from "../components/CameraRig";
import { CaptionOverlay } from "../components/Caption";
import { Case14HudOverlay } from "../components/Case14HudOverlay";
import { CinematicCanvas } from "../components/CinematicCanvas";
import { getMouthOpenness } from "../components/MouthSync";
import { PropsLayer } from "../components/PropsLayer";
import { Stickman, type StickmanExpression } from "../components/Stickman";
import { ThreeStage } from "../components/three/ThreeStage";
import { VfxLayer } from "../components/VfxLayer";
import { evaluateCharacterAtFrame } from "../lib/actions";
import { getSkinConfig } from "../skins";
import type { ActionName, BuiltScene, SkinId } from "../types/scene";

export const AUDIO_OFFSET_FRAMES = 1;

interface SceneViewProps {
  scene: BuiltScene;
  captionStyle: "karaoke" | "sentence" | "none";
  captionVariant?: "box" | "clean_outline";
  emphasisWords?: string[];
  skin?: SkinId;
}

function inferExpression(
  emotionTags: string[],
  actions: ActionName[],
): StickmanExpression {
  const tags = emotionTags.map((t) => t.toLowerCase());
  if (tags.includes("tired") || tags.includes("sleepy")) {
    return "tired";
  }
  if (actions.includes("shocked") || tags.includes("surprised") || tags.includes("panic")) {
    return "surprised";
  }
  if (actions.includes("think") || tags.includes("curious") || tags.includes("confused")) {
    return "thinking";
  }
  if (tags.includes("inspired") || tags.includes("idea")) {
    return "inspired";
  }
  if (
    actions.includes("laugh") ||
    actions.includes("wave") ||
    actions.includes("jump") ||
    tags.includes("excited") ||
    tags.includes("happy") ||
    tags.includes("laughs")
  ) {
    return "happy";
  }
  return "neutral";
}

export const SceneView: React.FC<SceneViewProps> = ({
  scene,
  captionStyle,
  captionVariant,
  emphasisWords,
  skin = "lidi",
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const isPortrait = height > width;
  const dur = Math.max(1, scene.durationInFrames);
  const skinCfg = getSkinConfig(skin);

  const timedSfx = [...(scene.sfxEvents ?? []), ...(scene.autoSfxEvents ?? [])];

  const rigState = useCameraRigState({
    durationInFrames: dur,
    shots: scene.cameraShots,
    legacyCamera: scene.camera,
    characters: scene.characters,
    propsList: scene.props,
    sfxPaths: scene.sfxPublicPaths,
    sfxEvents: timedSfx,
  });

  // Fast cinematic inter-scene transitions (5-7 frames)
  const transFrames = Math.min(6, Math.max(5, Math.floor(dur / 8)));
  let sceneOpacity = 1;
  let sceneShiftX = 0;
  let sceneTransScale = 1;
  let sceneMotionBlur = 0;
  let flashOverlayOpacity = 0;

  if (scene.transitionIn === "fade") {
    sceneOpacity = Math.min(
      sceneOpacity,
      interpolate(frame, [0, transFrames], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
    );
  } else if (scene.transitionIn === "pop") {
    const popProg = spring({
      frame,
      fps,
      config: { damping: 14, stiffness: 280, mass: 0.5 },
      durationInFrames: transFrames + 1,
    });
    sceneOpacity = Math.min(
      sceneOpacity,
      interpolate(frame, [0, Math.max(3, transFrames - 2)], [0, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      }),
    );
    sceneTransScale *= 0.94 + popProg * 0.06;
  } else if (scene.transitionIn === "slide_left" || scene.transitionIn === "whip_pan_left") {
    const dist = scene.transitionIn === "whip_pan_left" ? width * 0.42 : width * 0.24;
    sceneShiftX += interpolate(frame, [0, transFrames], [dist, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.out(Easing.cubic),
    });
    if (scene.transitionIn === "whip_pan_left" && frame < transFrames) {
      sceneMotionBlur = Math.max(sceneMotionBlur, interpolate(frame, [0, transFrames], [4.5, 0]));
    }
    sceneOpacity = Math.min(
      sceneOpacity,
      interpolate(frame, [0, Math.max(3, transFrames - 2)], [0.55, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      }),
    );
  } else if (scene.transitionIn === "slide_right" || scene.transitionIn === "whip_pan_right") {
    const dist = scene.transitionIn === "whip_pan_right" ? -width * 0.42 : -width * 0.24;
    sceneShiftX += interpolate(frame, [0, transFrames], [dist, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.out(Easing.cubic),
    });
    if (scene.transitionIn === "whip_pan_right" && frame < transFrames) {
      sceneMotionBlur = Math.max(sceneMotionBlur, interpolate(frame, [0, transFrames], [4.5, 0]));
    }
    sceneOpacity = Math.min(
      sceneOpacity,
      interpolate(frame, [0, Math.max(3, transFrames - 2)], [0.55, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      }),
    );
  } else if (scene.transitionIn === "zoom_in_cut") {
    sceneTransScale *= interpolate(frame, [0, transFrames], [1.26, 1.0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.out(Easing.cubic),
    });
    if (frame < transFrames) {
      sceneMotionBlur = Math.max(sceneMotionBlur, interpolate(frame, [0, transFrames], [3.5, 0]));
    }
    sceneOpacity = Math.min(
      sceneOpacity,
      interpolate(frame, [0, Math.max(3, transFrames - 2)], [0.25, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      }),
    );
  } else if (scene.transitionIn === "zoom_out_cut") {
    sceneTransScale *= interpolate(frame, [0, transFrames], [0.85, 1.0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.out(Easing.cubic),
    });
    if (frame < transFrames) {
      sceneMotionBlur = Math.max(sceneMotionBlur, interpolate(frame, [0, transFrames], [3.5, 0]));
    }
    sceneOpacity = Math.min(
      sceneOpacity,
      interpolate(frame, [0, Math.max(3, transFrames - 2)], [0.25, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      }),
    );
  } else if (scene.transitionIn === "flash_cut" && frame < transFrames) {
    flashOverlayOpacity = Math.max(
      flashOverlayOpacity,
      interpolate(frame, [0, transFrames], [0.85, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
    );
  }

  const exitStart = dur - transFrames;
  if (scene.transitionOut === "fade") {
    sceneOpacity = Math.min(
      sceneOpacity,
      interpolate(frame, [exitStart, dur], [1, 0], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      }),
    );
  } else if (scene.transitionOut === "whip_pan_left" && frame >= exitStart) {
    sceneShiftX += interpolate(frame, [exitStart, dur], [0, -width * 0.42], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.in(Easing.cubic),
    });
    sceneMotionBlur = Math.max(sceneMotionBlur, interpolate(frame, [exitStart, dur], [0, 4.5]));
  } else if (scene.transitionOut === "whip_pan_right" && frame >= exitStart) {
    sceneShiftX += interpolate(frame, [exitStart, dur], [0, width * 0.42], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.in(Easing.cubic),
    });
    sceneMotionBlur = Math.max(sceneMotionBlur, interpolate(frame, [exitStart, dur], [0, 4.5]));
  } else if (scene.transitionOut === "zoom_in_cut" && frame >= exitStart) {
    sceneTransScale *= interpolate(frame, [exitStart, dur], [1.0, 1.24], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.in(Easing.cubic),
    });
    sceneMotionBlur = Math.max(sceneMotionBlur, interpolate(frame, [exitStart, dur], [0, 3.0]));
  } else if (scene.transitionOut === "zoom_out_cut" && frame >= exitStart) {
    sceneTransScale *= interpolate(frame, [exitStart, dur], [1.0, 0.86], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.in(Easing.cubic),
    });
    sceneMotionBlur = Math.max(sceneMotionBlur, interpolate(frame, [exitStart, dur], [0, 3.0]));
  } else if (scene.transitionOut === "flash_cut" && frame >= exitStart) {
    flashOverlayOpacity = Math.max(
      flashOverlayOpacity,
      interpolate(frame, [exitStart, dur], [0, 0.85], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
    );
  }

  const audioSec = Math.max(0, (frame - AUDIO_OFFSET_FRAMES) / fps);
  const sceneSec = frame / Math.max(1, fps);
  const mouthOpen = getMouthOpenness(scene.words, audioSec);
  const floorY = isPortrait ? Math.round(height * 0.72) : Math.round(height * 0.76);
  const portraitScaleBoost = isPortrait ? 1.96 : 1.35;

  let activeBg = scene.background;
  let activeDoorOpenAtSec = scene.doorOpenAtSec;
  let activeMoodStage = scene.moodStage;
  if (scene.backgroundCues && scene.backgroundCues.length > 0) {
    const sortedBg = [...scene.backgroundCues].sort((a, b) => a.atSec - b.atSec);
    for (const bgCue of sortedBg) {
      if (sceneSec >= bgCue.atSec) {
        activeBg = bgCue.background;
        if (bgCue.doorOpenAtSec !== undefined) {
          activeDoorOpenAtSec = bgCue.doorOpenAtSec;
        }
        if (bgCue.moodStage !== undefined) {
          activeMoodStage = bgCue.moodStage;
        }
      }
    }
  }
  const backdropBase = getBackdropBaseColor(activeBg, skinCfg.id);

  const isOtsLeft = rigState.pov === "over_shoulder_left";
  const isOtsRight = rigState.pov === "over_shoulder_right";

  return (
    <AbsoluteFill style={{ backgroundColor: backdropBase, overflow: "hidden" }}>
      {/* Cinematic Scene Transition Layer */}
      <AbsoluteFill
        style={{
          opacity: sceneOpacity,
          transform: `translateX(${sceneShiftX.toFixed(1)}px) scale(${sceneTransScale.toFixed(4)})`,
          filter: sceneMotionBlur > 0.2 ? `blur(${sceneMotionBlur.toFixed(1)}px)` : undefined,
          overflow: "visible",
        }}
      >
        {scene.layoutStyle === "three_d" ? (
          <>
            <ThreeStage
              scene={scene}
              frame={frame}
              fps={fps}
              width={width}
              height={height}
              mouthOpen={mouthOpen}
              skin={skinCfg.id}
            />
            {scene.cinematicScene?.startsWith("case014_") && !scene.hideHud && (
              <Case14HudOverlay
                cinematicScene={scene.cinematicScene}
                speaker={scene.speaker}
                frame={frame}
                fps={fps}
                width={width}
                height={height}
                visualCues={scene.visualCues}
              />
            )}
          </>
        ) : (
          <CameraRig
          durationInFrames={dur}
          shots={scene.cameraShots}
          legacyCamera={scene.camera}
          characters={scene.characters}
          propsList={scene.props}
          sfxPaths={scene.sfxPublicPaths}
          sfxEvents={timedSfx}
          baseBackdropColor={backdropBase}
          precomputedState={rigState}
          farBg={<Background type={activeBg} width={width} height={height} layer="far_bg" skin={skinCfg.id} doorOpenAtSec={activeDoorOpenAtSec} moodStage={activeMoodStage} />}
          midBg={
            <>
              <Background type={activeBg} width={width} height={height} layer="mid_bg" skin={skinCfg.id} doorOpenAtSec={activeDoorOpenAtSec} moodStage={activeMoodStage} />
              <VfxLayer
                events={scene.vfx ?? []}
                sceneDurationInFrames={dur}
                width={width}
                height={height}
                isPortrait={isPortrait}
                layerFilter="ambient"
                skin={skinCfg.id}
              />
            </>
          }
          stageContent={
            <>
              <Background type={activeBg} width={width} height={height} layer="stage_floor" skin={skinCfg.id} doorOpenAtSec={activeDoorOpenAtSec} moodStage={activeMoodStage} />

              {scene.characters.map((char) => {
                const evaluated = evaluateCharacterAtFrame({
                  actions: char.actions,
                  actionCues: char.actionCues,
                  frameInScene: frame,
                  durationInFrames: dur,
                  fps,
                  targetPosition: char.position,
                  defaultFacing: char.facing,
                  startXOverride: char.startXOverride,
                });

                const isShoulderOwner =
                  scene.characters.length === 1 ||
                  (isOtsLeft && char.position.x < 0.45) ||
                  (isOtsRight && char.position.x > 0.55);
                const baseCharOpacity = isShoulderOwner ? Math.max(0, 1 - rigState.otsHideFactor) : 1;

                let doorDepthFade = 1;
                let portalClipPath: string | undefined;
                if (activeBg === "room_exit") {
                  portalClipPath = `inset(0px ${Math.round((1 - 0.78) * width)}px 0px 0px)`;
                  doorDepthFade = interpolate(evaluated.x, [0.71, 0.81], [1, 0], {
                    extrapolateLeft: "clamp",
                    extrapolateRight: "clamp",
                  });
                } else if (activeBg === "kitchen_entry") {
                  portalClipPath = `inset(0px 0px 0px ${Math.round(0.11 * width)}px)`;
                  doorDepthFade = interpolate(evaluated.x, [0.07, 0.16], [0, 1], {
                    extrapolateLeft: "clamp",
                    extrapolateRight: "clamp",
                  });
                }

                const charOpacity =
                  baseCharOpacity * Math.max(0, 1 - rigState.cardFocusHideFactor) * doorDepthFade;

                if (charOpacity <= 0.01) {
                  return null;
                }

                const isSpeaking =
                  scene.speaker === char.id ||
                  (scene.speaker === "narrator" && (scene.characters.length === 1 || char.id === "lidi"));
                const charY =
                  Math.abs(evaluated.y - 0.72) < 0.015
                    ? floorY
                    : Math.round(evaluated.y * height);

                const isInBedTucked =
                  activeBg === "bedroom_3am" &&
                  (evaluated.activeAction === "lying_sleep" ||
                    evaluated.activeAction === "lying_awake" ||
                    evaluated.activeAction === "wake_startle" ||
                    evaluated.activeAction === "sit_in_bed" ||
                    evaluated.activeAction === "check_phone");
                const isPhoneGlareMood = activeMoodStage === "phone_glare";

                return (
                  <div
                    key={char.id}
                    style={{
                      position: "absolute",
                      inset: 0,
                      clipPath: portalClipPath,
                      pointerEvents: "none",
                    }}
                  >
                    <div
                      style={{
                        position: "absolute",
                        left: evaluated.x * width,
                        top: charY,
                        opacity: charOpacity,
                        pointerEvents: "none",
                      }}
                    >
                      <Stickman
                        pose={evaluated.pose}
                        facing={evaluated.facing}
                        scale={char.scale * portraitScaleBoost}
                        color={char.color}
                        outfitColor={char.outfit_color}
                        accessory={char.accessory}
                        hat={evaluated.hat ?? char.hat}
                        handProp={char.hand_prop}
                        activeAction={evaluated.activeAction}
                        skin={skinCfg.id}
                        mouthOpen={isSpeaking ? mouthOpen : 0}
                        expression={evaluated.expression ?? inferExpression(scene.emotionTags, char.actions)}
                        emotionTags={scene.emotionTags}
                        label={char.label}
                        showLabel={char.show_label}
                      />
                    </div>
                    {isInBedTucked && (
                      <svg
                        width={width}
                        height={height}
                        viewBox={`0 0 ${width} ${height}`}
                        style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
                      >
                        <rect
                          x={width * 0.255}
                          y={floorY - 98}
                          width={width * 0.275}
                          height={62}
                          rx={12}
                          fill={isPhoneGlareMood ? "#0ea5e9" : "#4338ca"}
                          stroke={skinCfg.background.furnitureOutlineColor ?? "#0f172a"}
                          strokeWidth={4 * (skinCfg.background.furnitureOutlineWidthScale ?? 1)}
                        />
                        <rect
                          x={width * 0.255}
                          y={floorY - 98}
                          width={width * 0.275}
                          height={16}
                          rx={8}
                          fill={isPhoneGlareMood ? "#bae6fd" : "#a5b4fc"}
                        />
                      </svg>
                    )}
                  </div>
                );
              })}

              {scene.layoutStyle === "cinematic_full" && scene.cinematicScene ? (
                <div style={{ position: "absolute", inset: 0, opacity: rigState.canvasOpacity, pointerEvents: "none" }}>
                  <CinematicCanvas
                    sceneKey={scene.cinematicScene}
                    width={width}
                    height={height}
                    sceneSec={sceneSec}
                    moodStage={activeMoodStage}
                    visualCues={scene.visualCues}
                  />
                </div>
              ) : (
                <PropsLayer
                  propsList={scene.props}
                  width={width}
                  height={height}
                  cardOpacity={rigState.cardOpacity}
                  stagePropOpacity={rigState.stagePropOpacity}
                  skin={skinCfg.id}
                  sceneSec={sceneSec}
                />
              )}
            </>
          }
          foregroundExtra={
            <Background type={activeBg} width={width} height={height} layer="foreground" skin={skinCfg.id} doorOpenAtSec={activeDoorOpenAtSec} moodStage={activeMoodStage} />
          }
          />
        )}

        {flashOverlayOpacity > 0.01 && (
          <AbsoluteFill
            style={{
              backgroundColor: skinCfg.vfx.flashColor,
              opacity: flashOverlayOpacity,
              pointerEvents: "none",
            }}
          />
        )}
      </AbsoluteFill>

      {/* Modular Deterministic Accent VFX Overlay (2D only — disabled on 3D stages so flat rings/lines never break 3D depth) */}
      {scene.layoutStyle !== "three_d" && (
        <VfxLayer
          events={scene.vfx ?? []}
          sceneDurationInFrames={dur}
          width={width}
          height={height}
          isPortrait={isPortrait}
          layerFilter="overlay"
          skin={skinCfg.id}
        />
      )}

      {/* Fixed Camera Lens Radial Vignette */}
      {skinCfg.vfx.vignetteGradient !== "none" && (
        <AbsoluteFill
          style={{
            background: skinCfg.vfx.vignetteGradient,
            pointerEvents: "none",
          }}
        />
      )}

      {/* Narration audio (~-17.5 LUFS mix level to preserve headroom for S1 SFX hits before loudnorm) */}
      {scene.audioPublicPath ? (
        <Sequence from={AUDIO_OFFSET_FRAMES}>
          <Audio src={staticFile(scene.audioPublicPath)} volume={0.68} />
        </Sequence>
      ) : null}

      {/* Legacy SFX on scene start */}
      {scene.sfxPublicPaths.map((sfxPath, idx) => (
        <Audio key={`${sfxPath}-${idx}`} src={staticFile(sfxPath)} volume={0.32} />
      ))}

      {/* Beat-timed SFX Events + Auto-Transition SFX */}
      {timedSfx.map((ev, idx) => {
        const triggerFrame =
          ev.atSec !== undefined
            ? Math.min(dur - 2, Math.max(0, Math.round(ev.atSec * fps)))
            : ev.at > 1.0
              ? Math.min(dur - 2, Math.max(0, Math.round(ev.at * fps)))
              : Math.min(dur - 2, Math.max(0, Math.round(ev.at * dur)));
        return (
          <Sequence key={`sfx-ev-${ev.name}-${idx}`} from={triggerFrame}>
            <Audio src={staticFile(ev.publicPath)} volume={ev.volume} />
          </Sequence>
        );
      })}

      {/* Synchronized captions: ALWAYS outside CameraRig & VFX (0x transform, top layer) */}
      <Sequence from={AUDIO_OFFSET_FRAMES}>
        <CaptionOverlay
          words={scene.words}
          mode={captionStyle}
          isPortrait={isPortrait}
          skin={skinCfg.id}
          variantOverride={captionVariant}
          emphasisWords={emphasisWords}
          bottomOffset={
            (captionVariant ?? skinCfg.caption.displayVariant) === "clean_outline"
              ? "19%"
              : scene.layoutStyle === "cinematic_full" || scene.layoutStyle === "three_d"
                ? "11%"
                : undefined
          }
          speakerAccentColor={
            scene.speaker === "raka"
              ? "#63B3ED"
              : scene.speaker === "darman"
                ? "#68D391"
                : scene.speaker === "kael"
                  ? "#F5C451"
                  : undefined
          }
        />
      </Sequence>
    </AbsoluteFill>
  );
};
