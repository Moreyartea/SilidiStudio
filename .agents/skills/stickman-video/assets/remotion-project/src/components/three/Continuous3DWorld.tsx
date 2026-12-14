import React, { useEffect, useState } from "react";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import { continueRender, delayRender, useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import { getDiscreteMouthState, getMouthOpenness } from "../MouthSync";
import { getEpisodeStageComponent } from "../../episodes/registry";
import type { BuiltScene } from "../../types/scene";

const AUDIO_OFFSET_FRAMES = 1;

/**
 * Blocks Remotion's initial screenshot on fresh WebGL tabs until shaders compile and 2 RAF ticks flush,
 * eliminating #0f172a blank warmup blinks on frame 0 or chunked renders.
 */
const ThreeReadinessBarrier: React.FC = () => {
  const { gl, scene, camera, advance } = useThree();
  const [handle] = useState(() => delayRender("Continuous3DWorld WebGL warmup"));

  useEffect(() => {
    let cancelled = false;
    let raf1 = 0;
    let raf2 = 0;
    let t0 = 0;
    try {
      gl.compile(scene, camera);
    } catch {
      // Ignore compile warnings on drivers that defer lazy materials
    }
    // Wait briefly so async GLB assets finish mounting into scene before warmup advance() ticks
    t0 = window.setTimeout(() => {
      if (cancelled) return;
      raf1 = requestAnimationFrame((ts1) => {
        if (cancelled) return;
        advance(ts1);
        raf2 = requestAnimationFrame((ts2) => {
          if (cancelled) return;
          advance(ts2);
          continueRender(handle);
        });
      });
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(t0);
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      continueRender(handle);
    };
  }, [advance, camera, gl, handle, scene]);

  return null;
};

interface Continuous3DWorldProps {
  episodeStage: string;
  scenes: BuiltScene[];
  sceneStarts: number[];
  totalFrames: number;
}

/**
 * Persistent single-WebGL-context ThreeCanvas spanning an entire Continuous 3D episode.
 * Eliminates cross-scene ThreeCanvas teardown, shares GLB/texture caches, and enables true
 * 360-degree continuous camera fly-throughs synchronized with narration & captions.
 */
export const Continuous3DWorld: React.FC<Continuous3DWorldProps> = ({
  episodeStage,
  scenes,
  sceneStarts,
  totalFrames,
}) => {
  const globalFrame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const StageComp = getEpisodeStageComponent(episodeStage);

  let activeSceneIdx = 0;
  for (let i = 0; i < sceneStarts.length; i++) {
    if (globalFrame >= sceneStarts[i]) {
      activeSceneIdx = i;
    }
  }
  const activeScene = scenes[activeSceneIdx] ?? scenes[0];
  const sceneFrom = sceneStarts[activeSceneIdx] ?? 0;
  const localFrame = Math.max(0, globalFrame - sceneFrom);
  const localSec = localFrame / Math.max(1, fps);
  const audioSec = Math.max(0, (localFrame - AUDIO_OFFSET_FRAMES) / Math.max(1, fps));
  const mouthOpen = activeScene ? getMouthOpenness(activeScene.words, audioSec) : 0;
  const discreteMouth = activeScene
    ? getDiscreteMouthState({
        words: activeScene.words,
        voiceRms30Hz: activeScene.voiceRms30Hz,
        frame: localFrame,
        fps,
        audioOffsetFrames: AUDIO_OFFSET_FRAMES,
      }).shape
    : "closed";

  if (!StageComp || !activeScene) {
    return null;
  }

  return (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      <ThreeCanvas
        width={width}
        height={height}
        shadows
        dpr={[1, 2]}
        gl={{
          antialias: true,
          preserveDrawingBuffer: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.06,
        }}
      >
        <StageComp
          globalFrame={globalFrame}
          globalSec={globalFrame / Math.max(1, fps)}
          totalFrames={totalFrames}
          fps={fps}
          width={width}
          height={height}
          activeScene={activeScene}
          activeSceneIdx={activeSceneIdx}
          localFrame={localFrame}
          localSec={localSec}
          mouthOpen={mouthOpen}
          discreteMouth={discreteMouth}
          voiceRms30Hz={activeScene.voiceRms30Hz}
          sceneStarts={sceneStarts}
        />
        <ThreeReadinessBarrier />
      </ThreeCanvas>
    </div>
  );
};
