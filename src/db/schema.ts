import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
} from "drizzle-orm/pg-core";
import type { VideoScenario } from "@/lib/concept-library";
import type {
  AsmrPreset,
  AudioBeatMap,
  AutoEditSavedConfig,
  DeliveryMode,
  KocMakeupPreset,
  MarketplacePlatform,
  PoseAssetType,
  PoseCameraAngle,
  PoseCategory,
  PoseOutfitTag,
  ProductAnalysis,
  ProductCategory,
  SceneAsset,
  ScenePoseControl,
  StylingAccessoryItem,
  TryOnQaReport,
  VideoBriefScene,
  VideoFormat,
} from "@/types/agent";

export interface TryOnHistoryItem {
  imageUrl: string;
  qaScore?: number | null;
  createdAt: string;
}

export interface KocBackgroundItem {
  id: string;
  name: string;
  imageUrl: string;
}

export const kocProfiles = pgTable("koc_profiles", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().default("KOC Chính"),
  fullBodyImageUrl: text("full_body_image_url").notNull(),
  faceImageUrl: text("face_image_url").notNull(),
  extraImageUrls: jsonb("extra_image_urls").$type<string[]>().notNull().default([]),
  homeBackgrounds: jsonb("home_backgrounds")
    .$type<KocBackgroundItem[]>()
    .notNull()
    .default([]),
  heightCm: integer("height_cm").notNull().default(167),
  weightKg: integer("weight_kg").notNull().default(48),
  makeupPresets: jsonb("makeup_presets")
    .$type<KocMakeupPreset[]>()
    .notNull()
    .default([]),
  defaultNailPresetId: text("default_nail_preset_id"),
  characterDna: text("character_dna").notNull(),
  styleNotes: text("style_notes"),
  voiceStyle: text("voice_style"),
  defaultTtsVoice: text("default_tts_voice").notNull().default("vi-VN-HoaiMyNeural"),
  defaultTtsRate: text("default_tts_rate").notNull().default("+5%"),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const products = pgTable("products", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  category: text("category").$type<ProductCategory>().notNull().default("clothing"),
  price: text("price"),
  sourceUrl: text("source_url"),
  platform: text("platform")
    .$type<MarketplacePlatform>()
    .notNull()
    .default("tiktok_shop"),
  sourceSpecText: text("source_spec_text"),
  specImageUrls: jsonb("spec_image_urls").$type<string[]>().notNull().default([]),
  selectedColor: text("selected_color"),
  stylingItems: jsonb("styling_items")
    .$type<StylingAccessoryItem[]>()
    .notNull()
    .default([]),
  notes: text("notes"),
  imageUrls: jsonb("image_urls").$type<string[]>().notNull().default([]),
  analysis: jsonb("analysis").$type<ProductAnalysis | null>(),
  specApproved: boolean("spec_approved").notNull().default(false),
  campaignCompleted: boolean("campaign_completed").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const videoBriefs = pgTable("video_briefs", {
  id: serial("id").primaryKey(),
  productId: integer("product_id")
    .notNull()
    .references(() => products.id, { onDelete: "cascade" }),
  format: text("format").$type<VideoFormat>().notNull().default("fashion_try_on"),
  scenario: text("scenario").$type<VideoScenario>().notNull().default("koc_home"),
  playbookId: text("playbook_id"),
  sceneCount: integer("scene_count"),
  customNotes: text("custom_notes"),
  backgroundImageUrl: text("background_image_url"),
  backgroundLabel: text("background_label"),
  makeupPresetId: text("makeup_preset_id"),
  hairPresetId: text("hair_preset_id"),
  aestheticStyle: text("aesthetic_style").notNull(),
  targetAudience: text("target_audience").notNull(),
  conceptSummary: text("concept_summary").notNull(),
  hook3s: text("hook_3s").notNull(),
  cta: text("cta").notNull(),
  voiceoverScript: text("voiceover_script"),
  deliveryMode: text("delivery_mode")
    .$type<DeliveryMode>()
    .notNull()
    .default("voiceover_broll"),
  asmrPreset: text("asmr_preset")
    .$type<AsmrPreset>()
    .notNull()
    .default("none"),
  bgmTrackUrl: text("bgm_track_url"),
  audioBeatMap: jsonb("audio_beat_map").$type<AudioBeatMap | null>(),
  status: text("status").$type<"draft" | "approved">().notNull().default("draft"),
  totalDurationSec: integer("total_duration_sec").notNull().default(20),
  scenes: jsonb("scenes").$type<VideoBriefScene[]>().notNull().default([]),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const videoAssets = pgTable("video_assets", {
  id: serial("id").primaryKey(),
  briefId: integer("brief_id")
    .notNull()
    .unique()
    .references(() => videoBriefs.id, { onDelete: "cascade" }),
  masterTryOnImageUrl: text("master_try_on_image_url"),
  masterPoseConfig: jsonb("master_pose_config").$type<ScenePoseControl | null>(),
  tryOnHistory: jsonb("try_on_history")
    .$type<TryOnHistoryItem[]>()
    .notNull()
    .default([]),
  qaReport: jsonb("qa_report").$type<TryOnQaReport | null>(),
  imagesApproved: boolean("images_approved").notNull().default(false),
  sceneAssets: jsonb("scene_assets").$type<SceneAsset[]>().notNull().default([]),
  voiceoverAudioUrl: text("voiceover_audio_url"),
  finalMp4Url: text("final_mp4_url"),
  autoEditConfig: jsonb("auto_edit_config").$type<AutoEditSavedConfig | null>(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const socialPosts = pgTable("social_posts", {
  id: serial("id").primaryKey(),
  productId: integer("product_id")
    .notNull()
    .references(() => products.id, { onDelete: "cascade" }),
  briefId: integer("brief_id").references(() => videoBriefs.id, {
    onDelete: "set null",
  }),
  tiktokHook: text("tiktok_hook").notNull(),
  tiktokCaption: text("tiktok_caption").notNull(),
  tiktokHashtags: jsonb("tiktok_hashtags").$type<string[]>().notNull().default([]),
  tiktokCta: text("tiktok_cta").notNull(),
  facebookPost: text("facebook_post").notNull(),
  facebookFirstComment: text("facebook_first_comment").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const bgmTracks = pgTable("bgm_tracks", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  audioUrl: text("audio_url").notNull(),
  moodTag: text("mood_tag").notNull().default("Beat-Drop OOTD"),
  bpm: integer("bpm"),
  beatMapJson: jsonb("beat_map_json").$type<AudioBeatMap | null>(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const kocWardrobe = pgTable("koc_wardrobe", {
  id: serial("id").primaryKey(),
  slot: text("slot").$type<StylingAccessoryItem["slot"]>().notNull().default("bag"),
  name: text("name").notNull(),
  colorTags: jsonb("color_tags").$type<string[]>().notNull().default([]),
  styleTags: jsonb("style_tags").$type<string[]>().notNull().default([]),
  englishVisualLock: text("english_visual_lock").notNull(),
  isCollage: boolean("is_collage"),
  cropBox: jsonb("crop_box").$type<NonNullable<StylingAccessoryItem["cropBox"]>>(),
  cropApproved: boolean("crop_approved").notNull().default(false),
  imageUrl: text("image_url"),
  affiliateUrl: text("affiliate_url"),
  priceNote: text("price_note"),
  platform: text("platform").$type<MarketplacePlatform>().notNull().default("shopee"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const kocPoses = pgTable("koc_poses", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  category: text("category")
    .$type<PoseCategory>()
    .notNull()
    .default("standing"),
  cameraAngle: text("camera_angle")
    .$type<Exclude<PoseCameraAngle, "default">>()
    .notNull()
    .default("front"),
  assetType: text("asset_type")
    .$type<PoseAssetType>()
    .notNull()
    .default("mannequin"),
  outfitTags: jsonb("outfit_tags")
    .$type<PoseOutfitTag[]>()
    .notNull()
    .default([]),
  noteEn: text("note_en"),
  imageUrl: text("image_url").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type KocProfile = typeof kocProfiles.$inferSelect;
export type Product = typeof products.$inferSelect;
export type VideoBrief = typeof videoBriefs.$inferSelect;
export type VideoAsset = typeof videoAssets.$inferSelect;
export type SocialPost = typeof socialPosts.$inferSelect;
export type BgmTrack = typeof bgmTracks.$inferSelect;
export type KocWardrobeItem = typeof kocWardrobe.$inferSelect;
export type KocPoseItem = typeof kocPoses.$inferSelect;
