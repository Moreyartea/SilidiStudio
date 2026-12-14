import { z } from "zod";

export const AspectRatioSchema = z.enum(["16:9", "9:16", "both"]);
export type AspectRatio = z.infer<typeof AspectRatioSchema>;

export const LanguageSchema = z.enum(["id", "en"]);
export type Language = z.infer<typeof LanguageSchema>;

export const SkinIdSchema = z.enum(["lidi", "detektif", "brutal", "glass", "rick_3d", "vox_doc"]);
export type SkinId = z.infer<typeof SkinIdSchema>;

export const SkinNameSchema = z.enum([
  "lidi",
  "stick",
  "detektif",
  "noir",
  "brutal",
  "pop",
  "glass",
  "tech",
  "rick_3d",
  "rick",
  "vox_doc",
  "vox",
]);
export type SkinNameInput = z.infer<typeof SkinNameSchema>;

export const HatTypeSchema = z.enum([
  "none",
  "deerstalker",
  "writer_cap",
  "camera_lens",
  "visor_futuristic",
  "coder_headset",
  "magnet_helm",
  "architect_hardhat",
  "qa_cap",
  "conductor_cap",
  "top_hat",
  "bowler_hat",
  "peaked_cap",
  "fedora",
]);
export type HatType = z.infer<typeof HatTypeSchema>;

export const HandPropTypeSchema = z.enum(["none", "magnifying_glass", "auto"]);
export type HandPropType = z.infer<typeof HandPropTypeSchema>;

export const BackgroundTypeSchema = z.enum([
  "whiteboard",
  "outdoor_field",
  "classroom",
  "office",
  "lab",
  "stage",
  "bedroom_night",
  "night_sky",
  "doorway_hall",
  "archive_vault",
  "room_exit",
  "kitchen_entry",
  "bedroom_3am",
  "sleep_control_room",
  "mind_shadow",
  "music_studio_noir",
  "bathroom_idle",
  "server_room",
  "neural_space",
  "terminal_noir",
]);
export type BackgroundType = z.infer<typeof BackgroundTypeSchema>;

export const BackgroundCueSchema = z.object({
  atSec: z.number().min(0),
  background: BackgroundTypeSchema,
  doorOpenAtSec: z.number().min(0).optional(),
  moodStage: z.string().optional(),
});
export type BackgroundCue = z.infer<typeof BackgroundCueSchema>;

export const TransitionTypeSchema = z.enum([
  "none",
  "cut",
  "hard_cut",
  "fade",
  "pop",
  "slide_left",
  "slide_right",
  "whip_pan_left",
  "whip_pan_right",
  "zoom_in_cut",
  "zoom_out_cut",
  "flash_cut",
]);
export type TransitionType = z.infer<typeof TransitionTypeSchema>;

export const ShotTransitionSchema = z.enum(["cut", "smooth", "whip_pan", "zoom_burst"]);
export type ShotTransition = z.infer<typeof ShotTransitionSchema>;

export const ShotTypeSchema = z.enum([
  "wide",
  "medium",
  "closeup",
  "extreme_closeup",
  "insert_prop",
  "two_shot",
]);
export type ShotType = z.infer<typeof ShotTypeSchema>;

export const PovTypeSchema = z.enum([
  "eye_level",
  "low_angle",
  "high_angle",
  "pov_look_up",
  "over_shoulder_left",
  "over_shoulder_right",
]);
export type PovType = z.infer<typeof PovTypeSchema>;

export const CameraMovementSchema = z.enum([
  "static",
  "push_in",
  "pull_out",
  "pan_track",
  "tilt_up",
  "tilt_down",
  "dutch_tilt",
]);
export type CameraMovement = z.infer<typeof CameraMovementSchema>;

export const CameraShotSchema = z.object({
  startAt: z.number().min(0).default(0),
  startAtSec: z.number().min(0).optional(),
  anchorWord: z.string().min(1).optional(),
  anchorOccurrence: z.number().int().min(1).optional(),
  anchorOffsetSec: z.number().optional(),
  // eslint-disable-next-line @remotion/non-pure-animation
  transition: ShotTransitionSchema.default("smooth"),
  shotType: ShotTypeSchema.default("wide"),
  pov: PovTypeSchema.default("eye_level"),
  focusTarget: z.string().default("center"),
  movement: CameraMovementSchema.default("static"),
  handheld: z.union([z.boolean(), z.number().min(0).max(1)]).default(false),
  shakeOnSfx: z.boolean().default(false),
  dofBlur: z.boolean().default(false),
  zoom: z.number().min(0.7).max(3.0).optional(),
  pan_x: z.number().optional(),
  pan_y: z.number().optional(),
  fov: z.number().min(20).max(95).optional(),
  endFov: z.number().min(20).max(95).optional(),
  cameraMode: z
    .enum(["2d", "3d_orbit", "3d_dolly", "3d_truck", "3d_crane", "3d_path", "3d_spline"])
    .optional(),
  target3d: z.tuple([z.number(), z.number(), z.number()]).optional(),
  targetEnd3d: z.tuple([z.number(), z.number(), z.number()]).optional(),
  cameraPos3d: z.tuple([z.number(), z.number(), z.number()]).optional(),
  cameraEndPos3d: z.tuple([z.number(), z.number(), z.number()]).optional(),
  cameraWaypoints3d: z.array(z.tuple([z.number(), z.number(), z.number()])).min(2).optional(),
  targetWaypoints3d: z.array(z.tuple([z.number(), z.number(), z.number()])).min(2).optional(),
  fovWaypoints: z.array(z.number().min(20).max(95)).min(2).optional(),
  motionBlurStrength: z.number().min(0).max(1).optional(),
  easing: z.enum(["cubic_out", "spring", "linear"]).optional(),
});
export type CameraShot = z.infer<typeof CameraShotSchema>;

export const SfxEventSchema = z.object({
  name: z.string().min(1),
  at: z.number().min(0).default(0),
  atSec: z.number().min(0).optional(),
  anchorWord: z.string().min(1).optional(),
  anchorOccurrence: z.number().int().min(1).optional(),
  anchorOffsetSec: z.number().optional(),
  volume: z.number().min(0).max(1.5).default(0.32),
});
export type SfxEvent = z.infer<typeof SfxEventSchema>;

export const VfxTypeSchema = z.enum([
  "speed_lines",
  "impact_burst",
  "light_rays",
  "bokeh_particles",
  "confetti_burst",
  "energy_sparks",
  "film_grain_vignette",
  "shockwave_ring",
  "glitch_flash",
  "laser_sweep",
  "spotlight_focus",
]);
export type VfxType = z.infer<typeof VfxTypeSchema>;

export const VfxEventSchema = z.object({
  type: VfxTypeSchema,
  startAt: z.number().min(0).default(0),
  startAtSec: z.number().min(0).optional(),
  anchorWord: z.string().min(1).optional(),
  anchorOccurrence: z.number().int().min(1).optional(),
  anchorOffsetSec: z.number().optional(),
  duration: z.number().positive().default(0.5),
  durationSec: z.number().positive().optional(),
  color: z.string().optional(),
  intensity: z.number().min(0.1).max(2.0).default(1.0),
  x: z.number().min(0).max(1).optional(),
  y: z.number().min(0).max(1).optional(),
});
export type VfxEvent = z.infer<typeof VfxEventSchema>;

export const VisualCueSchema = z.object({
  id: z.string().optional(),
  visual: z.string().min(1),
  anchorWord: z.string().min(1).optional(),
  anchorOccurrence: z.number().int().min(1).optional(),
  anchorOffsetSec: z.number().optional(),
  at: z.number().min(0).default(0),
  duration: z.number().positive().optional(),
  label: z.string().optional(),
  highlight: z.string().optional(),
});
export type VisualCue = z.infer<typeof VisualCueSchema>;

export const BgmConfigSchema = z.object({
  track: z.string().default("bgm_curious_soft"),
  volume: z.number().min(0).max(0.3).default(0.08),
});
export type BgmConfig = z.infer<typeof BgmConfigSchema>;

export const PropTypeSchema = z.enum([
  "lightbulb",
  "question_mark",
  "exclamation",
  "sun",
  "laptop",
  "board",
  "arrow_right",
  "sleepy_badge",
  "brain_detox",
  "memory_board",
  "battery_charge",
  "sparkle_burst",
  "doorway_effect",
  "experiment_stats",
  "doorway_mission",
  "brain_archive",
  "case_closed_tip",
  "kitchen_mug",
  "door_threshold",
  "case_folder",
  "clipboard_lab",
  "megaphone_tip",
  "closed_stamp",
  "clock_3am_case",
  "sleep_cycle_wave",
  "hormone_seesaw",
  "brain_bias_3am",
  "phone_glare_trap",
  "case_002_closed",
  "digital_clock_3am",
  "wave_meter",
  "cortisol_switch",
  "overthink_cloud",
  "phone_glare",
  "reading_lamp",
  "earworm_vinyl_case",
  "yawn_contagion_case",
]);
export type PropType = z.infer<typeof PropTypeSchema>;

export const ActionNameSchema = z.enum([
  "idle",
  "walk",
  "walk_in_from_left",
  "walk_in_from_right",
  "stop",
  "point",
  "wave",
  "think",
  "sit",
  "shocked",
  "laugh",
  "shrug",
  "jump",
  "look_up",
  "wake_startle",
  "lying_sleep",
  "lying_awake",
  "sit_in_bed",
  "check_phone",
  "read_book",
  "cover_ears",
  "chew_gum",
  "yawn",
  "suppress_yawn",
  "pour_can",
  "peep_curtain",
  "crouch_hide",
  "scribble_notebook",
  "facepalm",
  "lift_lid",
  "stir_trowel",
]);
export type ActionName = z.infer<typeof ActionNameSchema>;

export const CharacterExpressionSchema = z.enum([
  "neutral",
  "happy",
  "surprised",
  "thinking",
  "tired",
  "inspired",
]);
export type CharacterExpression = z.infer<typeof CharacterExpressionSchema>;

export const ActionCueSchema = z.object({
  atSec: z.number().min(0),
  action: ActionNameSchema,
  fromX: z.number().min(-0.3).max(1.3).optional(),
  x: z.number().min(-0.3).max(1.3).optional(),
  fromY: z.number().min(0.2).max(1.0).optional(),
  y: z.number().min(0.2).max(1.0).optional(),
  facing: z.enum(["left", "right"]).optional(),
  expression: CharacterExpressionSchema.optional(),
  hat: HatTypeSchema.optional(),
});
export type ActionCue = z.infer<typeof ActionCueSchema>;

export const AccessoryTypeSchema = z.enum(["none", "shirt", "vest", "tie", "headband"]);
export type AccessoryType = z.infer<typeof AccessoryTypeSchema>;

export const HandPropItemSchema = z.enum([
  "none",
  "magnifying_glass",
  "crowbar",
  "cane",
  "money_bag",
  "newspaper",
  "teacup",
  "sign",
  "watering_can",
  "notebook",
  "trowel",
]);
export type HandPropItem = z.infer<typeof HandPropItemSchema>;

export const MouthStyleSchema = z.enum(["auto", "smile", "grit", "shocked", "frown", "smug"]);
export type MouthStyle = z.infer<typeof MouthStyleSchema>;

export const CharacterConfigSchema = z.object({
  id: z.string().min(1),
  label: z.string().optional(),
  show_label: z.boolean().default(false),
  actions: z.array(ActionNameSchema).min(1).default(["idle"]),
  actionCues: z.array(ActionCueSchema).optional(),
  position: z.object({
    x: z.number().min(-0.3).max(1.3),
    y: z.number().min(0.2).max(1.0),
  }),
  facing: z.enum(["left", "right"]).default("right"),
  scale: z.number().min(0.4).max(2.5).default(1.0),
  color: z.string().default("#111827"),
  outfit_color: z.string().default("#2563eb"),
  accessory: AccessoryTypeSchema.default("shirt"),
  hat: HatTypeSchema.optional(),
  hand_prop: HandPropTypeSchema.optional(),
  hand_prop_item: HandPropItemSchema.optional(),
  hand_prop_label: z.string().optional(),
  glasses: z.boolean().optional(),
  trench_coat: z.boolean().optional(),
  toon_outline: z.boolean().optional(),
  outline_color: z.string().optional(),
  hair_style: z.enum(["none", "side_part", "spiky", "bob"]).optional(),
  hair_color: z.string().optional(),
  mustache: z.enum(["none", "handlebar", "walrus"]).optional(),
  neckwear: z.enum(["none", "bandana", "bowtie", "tie"]).optional(),
  neckwear_color: z.string().optional(),
  pocket_watch: z.boolean().optional(),
  vest_buttons: z.boolean().optional(),
  face_tint: z.string().optional(),
  anger_steam: z.boolean().optional(),
  sweat_drops: z.boolean().optional(),
  mouth_style: MouthStyleSchema.optional(),
  wink: z.boolean().optional(),
  eye_look: z.tuple([z.number(), z.number()]).optional(),
  pos3d: z.tuple([z.number(), z.number(), z.number()]).optional(),
  yaw3d: z.number().optional(),
});
export type CharacterConfig = z.infer<typeof CharacterConfigSchema>;

export const PropCueSchema = z.object({
  atSec: z.number().min(0),
  badge: z.string().optional(),
  label: z.string().optional(),
  subtitle: z.string().optional(),
  stage: z.string().optional(),
});
export type PropCue = z.infer<typeof PropCueSchema>;

export const ScenePropSchema = z.object({
  type: PropTypeSchema,
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  scale: z.number().min(0.3).max(3).default(1.0),
  label: z.string().optional(),
  subtitle: z.string().optional(),
  badge: z.string().optional(),
  accent_color: z.string().optional(),
  variant: z.enum(["card", "prop"]).optional(),
  cues: z.array(PropCueSchema).optional(),
  enterAtSec: z.number().min(0).optional(),
  exitAtSec: z.number().min(0).optional(),
});
export type SceneProp = z.infer<typeof ScenePropSchema>;

export const CameraSchema = z.object({
  zoom: z.number().min(0.7).max(1.8).default(1.0),
  pan_x: z.number().default(0),
  pan_y: z.number().default(0),
  move: z
    .enum(["none", "push_in", "pull_out", "pan_left", "pan_right"])
    .default("none"),
});
export type CameraConfig = z.infer<typeof CameraSchema>;

export const Particle3DEmitterSchema = z.object({
  type: z.enum(["smoke_plume", "anger_steam", "fireball_explosion", "dust_tumble", "sparks"]),
  position: z.tuple([z.number(), z.number(), z.number()]),
  startAt: z.number().min(0).default(0),
  startAtSec: z.number().min(0).optional(),
  durationSec: z.number().positive().optional(),
  anchorWord: z.string().min(1).optional(),
  anchorOccurrence: z.number().int().min(1).optional(),
  anchorOffsetSec: z.number().optional(),
  scale: z.number().min(0.1).max(6).default(1),
  color: z.string().optional(),
  count: z.number().int().min(4).max(160).optional(),
  wind: z.tuple([z.number(), z.number(), z.number()]).optional(),
});
export type Particle3DEmitter = z.infer<typeof Particle3DEmitterSchema>;

export const GlbPropSchema = z.object({
  path: z.string().min(1),
  position: z.tuple([z.number(), z.number(), z.number()]).default([0, 0, 0]),
  rotation: z.tuple([z.number(), z.number(), z.number()]).default([0, 0, 0]),
  scale: z.number().positive().default(1),
  normalizeHeight: z.number().positive().optional(),
  anchorBottom: z.boolean().default(true),
  toonOutline: z.boolean().default(false),
  outlineColor: z.string().default("#0f172a"),
  outlineThickness: z.number().min(1.005).max(1.12).default(1.03),
});
export type GlbProp = z.infer<typeof GlbPropSchema>;

export const PostFxConfigSchema = z.object({
  bloom: z.boolean().default(true),
  bloomIntensity: z.number().min(0).max(2.5).default(0.45),
  bloomThreshold: z.number().min(0.2).max(2.0).default(0.85),
  vignette: z.boolean().default(false),
  motionBlur: z.boolean().default(true),
});
export type PostFxConfig = z.infer<typeof PostFxConfigSchema>;

export const SceneInputSchema = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]+$/, "Scene id must be alphanumeric/dash/underscore"),
  speaker: z.string().min(1).default("narrator"),
  tts_style: z.string().optional(),
  text: z.string().min(1),
  emotion_tags: z.array(z.string()).default([]),
  duration_hint_sec: z.number().positive().optional(),
  pad_sec: z.number().min(0).max(2.0).optional(),
  hide_hud: z.boolean().optional(),
  camera: CameraSchema.default({ zoom: 1.0, pan_x: 0, pan_y: 0, move: "none" }),
  cameraShots: z.array(CameraShotSchema).optional(),
  characters: z.array(CharacterConfigSchema).default([]),
  props: z.array(ScenePropSchema).default([]),
  background: BackgroundTypeSchema.default("whiteboard"),
  sfx: z.array(z.string()).default([]),
  sfxEvents: z.array(SfxEventSchema).default([]),
  vfx: z.array(VfxEventSchema).default([]),
  visualCues: z.array(VisualCueSchema).default([]),
  particles_3d: z.array(Particle3DEmitterSchema).optional(),
  glb_props: z.array(GlbPropSchema).optional(),
  post_fx: PostFxConfigSchema.optional(),
  transition_in: TransitionTypeSchema.default("pop"),
  transition_out: TransitionTypeSchema.default("cut"),
  doorOpenAtSec: z.number().min(0).optional(),
  moodStage: z.string().optional(),
  backgroundCues: z.array(BackgroundCueSchema).optional(),
  layoutStyle: z.enum(["classic", "cinematic_full", "three_d"]).default("classic"),
  cinematicScene: z.string().optional(),
  shotVideoPath: z.string().optional(),
  shotClips: z.array(z.object({ publicPath: z.string(), durationInFrames: z.number().int().positive() })).optional(),
});
export type SceneInput = z.infer<typeof SceneInputSchema>;

export const ThumbnailConfigSchema = z.object({
  kicker: z.string().optional(),
  headline: z.string().min(1),
  highlightText: z.string().optional(),
  subBadge: z.string().optional(),
  stampText: z.string().optional(),
  expression: CharacterExpressionSchema.default("surprised"),
  action: ActionNameSchema.default("shocked"),
  prop: PropTypeSchema.optional(),
  propStage: z.string().optional(),
  accentColor: z.string().optional(),
  outputFormat: z.enum(["jpg", "png"]).default("jpg"),
});
export type ThumbnailConfig = z.infer<typeof ThumbnailConfigSchema>;

export const MetaSchema = z.object({
  title: z.string().min(1),
  short_title: z.string().min(1).optional(),
  language: LanguageSchema,
  aspect_ratio: AspectRatioSchema.default("16:9"),
  target_duration_sec: z.number().positive().default(75),
  fps: z.number().int().min(15).max(60).default(30),
  visual_style: z.enum(["whiteboard", "modern_explainer"]).default("modern_explainer"),
  skin: SkinNameSchema.default("lidi"),
  narrator_voice_id: z.string().optional(),
  character_voices: z.record(z.string(), z.string()).default({}),
  tts_style: z.string().optional(),
  tts_rate: z.string().optional(),
  tts_pitch: z.string().optional(),
  caption_style: z.enum(["karaoke", "sentence", "none"]).default("karaoke"),
  caption_variant: z.enum(["box", "clean_outline"]).optional(),
  emphasis_words: z.array(z.string()).optional(),
  scene_pad_sec: z.number().min(0).max(2.0).optional(),
  engine_mode: z.enum(["scene_blocks", "continuous_3d", "blender_shots"]).default("scene_blocks"),
  episode_stage: z.string().optional(),
  audio_tempo: z.number().min(0.75).max(1.5).optional(),
  bgm: BgmConfigSchema.optional(),
  thumbnail: ThumbnailConfigSchema.optional(),
});
export type SceneMeta = z.infer<typeof MetaSchema>;

export const ScenesFileSchema = z
  .object({
    version: z.literal(1),
    meta: MetaSchema,
    scenes: z.array(SceneInputSchema).min(1),
  })
  .superRefine((data, ctx) => {
    const seen = new Set<string>();
    for (let i = 0; i < data.scenes.length; i++) {
      const id = data.scenes[i].id;
      if (seen.has(id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate scene id: ${id}`,
          path: ["scenes", i, "id"],
        });
      }
      seen.add(id);
    }
  });
export type ScenesFile = z.infer<typeof ScenesFileSchema>;

export const WordTimestampSchema = z.object({
  word: z.string(),
  startSec: z.number().nonnegative(),
  endSec: z.number().nonnegative(),
  startMs: z.number().nonnegative(),
  endMs: z.number().nonnegative(),
});
export type WordTimestamp = z.infer<typeof WordTimestampSchema>;

export type BuiltCharacter = CharacterConfig & {
  startXOverride?: number;
};

export type BuiltSfxEvent = {
  name: string;
  publicPath: string;
  at: number;
  atSec?: number;
  volume: number;
};

export type BuiltVisualCue = {
  id?: string;
  visual: string;
  startSec: number;
  endSec?: number;
  label?: string;
  highlight?: string;
};

export type BuiltCaptionSegment = {
  speaker: string;
  badge?: string;
  accentColor?: string;
  startSec: number;
  endSec: number;
  words: WordTimestamp[];
};

export type BuiltScene = {
  id: string;
  speaker: string;
  text: string;
  cleanText: string;
  emotionTags: string[];
  durationSec: number;
  durationInFrames: number;
  audioPublicPath: string | null;
  sfxPublicPaths: string[];
  sfxEvents: BuiltSfxEvent[];
  autoSfxEvents: BuiltSfxEvent[];
  vfx: VfxEvent[];
  visualCues: BuiltVisualCue[];
  words: WordTimestamp[];
  camera: CameraConfig;
  cameraShots?: CameraShot[];
  characters: BuiltCharacter[];
  props: SceneProp[];
  background: BackgroundType;
  transitionIn: TransitionType;
  transitionOut: TransitionType;
  doorOpenAtSec?: number;
  moodStage?: string;
  backgroundCues?: BackgroundCue[];
  layoutStyle?: "classic" | "cinematic_full" | "three_d";
  cinematicScene?: string;
  shotVideoPath?: string;
  shotClips?: { publicPath: string; durationInFrames: number }[];
  hideHud?: boolean;
  captionSegments?: BuiltCaptionSegment[];
  titleCard?: {
    text: string;
    subtitle?: string;
    startSec: number;
    endSec: number;
    topPct?: number;
  };
  endStamp?: {
    text: string;
    startSec: number;
    endSec: number;
  };
  particles3d?: Particle3DEmitter[];
  glbProps?: GlbProp[];
  postFx?: PostFxConfig;
  /** P1 Upgrade: 30 Hz normalized Voice-RMS envelope (0..1) for discrete 1-3f mouth lip-sync */
  voiceRms30Hz?: number[];
  /** P1 Upgrade: optional short cross-dissolve duration in frames (5-9f, default 7f) */
  dissolveFrames?: number;
  /** Universal motivated transition overlays (dip-to-black / electrical flicker) for blender_shots */
  dipInFrames?: number;
  dipOutFrames?: number;
  flickerOutFrames?: number;
};

export type VideoProps = {
  title: string;
  language: Language;
  aspectRatio: "16:9" | "9:16";
  fps: number;
  totalFrames: number;
  skin?: SkinId;
  captionStyle: "karaoke" | "sentence" | "none";
  captionVariant?: "box" | "clean_outline";
  captionBottomPct?: number;
  captionMaxWidthPx?: number;
  captionLeftPct?: number;
  emphasisWords?: string[];
  engineMode?: "scene_blocks" | "continuous_3d" | "blender_shots";
  episodeStage?: string;
  cinematicVignette?: boolean;
  bgm?: {
    publicPath: string;
    volume: number;
  } | null;
  thumbnail?: ThumbnailConfig;
  scenes: BuiltScene[];
};
