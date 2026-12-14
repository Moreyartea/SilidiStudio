import type { DiscreteMouthShape } from "../components/MouthSync";
import type { BuiltScene } from "../types/scene";

export interface EpisodeStageProps {
  globalFrame: number;
  globalSec: number;
  totalFrames: number;
  fps: number;
  width: number;
  height: number;
  activeScene: BuiltScene;
  activeSceneIdx: number;
  localFrame: number;
  localSec: number;
  mouthOpen: number;
  /** P1 Upgrade: Voice-RMS quantized discrete 15Hz (2f) mouth sprite state */
  discreteMouth?: DiscreteMouthShape;
  voiceRms30Hz?: number[];
  sceneStarts: number[];
}
