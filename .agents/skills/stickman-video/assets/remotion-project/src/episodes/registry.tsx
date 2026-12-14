import React from "react";
import { CanyonRailDemoStage } from "./CanyonRailDemoStage";
import { FullWorldTourStage } from "./FullWorldTourStage";
import { JogetPreviewStage } from "./JogetPreviewStage";
import { SilidiUpgradeQaStage } from "./SilidiUpgradeQaStage";
import { TelegraphChaseV2Stage } from "./TelegraphChaseV2Stage";
import { TelegraphHeistStage } from "./TelegraphHeistStage";
import type { EpisodeStageProps } from "./types";

const EPISODE_STAGES: Record<string, React.FC<EpisodeStageProps>> = {
  canyon_rail_360_demo: CanyonRailDemoStage,
  full_world_tour_360: FullWorldTourStage,
  joget_silidi_preview: JogetPreviewStage,
  silidi_upgrade_qa_10s: SilidiUpgradeQaStage,
  telegraph_heist_360: TelegraphHeistStage,
  telegraph_heist_v2_360: TelegraphChaseV2Stage,
};

export function getEpisodeStageComponent(stageId?: string): React.FC<EpisodeStageProps> | null {
  if (!stageId) return null;
  return EPISODE_STAGES[stageId] ?? null;
}
