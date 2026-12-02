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
  ProductAnalysis,
  ProductCategory,
  SceneAsset,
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
  notes: text("notes"),
  imageUrls: jsonb("image_urls").$type<string[]>().notNull().default([]),
  analysis: jsonb("analysis").$type<ProductAnalysis | null>(),
  specApproved: boolean("spec_approved").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const videoBriefs = pgTable("video_briefs", {
  id: serial("id").primaryKey(),
  productId: integer("product_id")
    .notNull()
    .references(() => products.id, { onDelete: "cascade" }),
  format: text("format").$type<VideoFormat>().notNull().default("fashion_try_on"),
  scenario: text("scenario").$type<VideoScenario>().notNull().default("koc_home"),
  backgroundImageUrl: text("background_image_url"),
  backgroundLabel: text("background_label"),
  aestheticStyle: text("aesthetic_style").notNull(),
  targetAudience: text("target_audience").notNull(),
  conceptSummary: text("concept_summary").notNull(),
  hook3s: text("hook_3s").notNull(),
  cta: text("cta").notNull(),
  voiceoverScript: text("voiceover_script"),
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
  tryOnHistory: jsonb("try_on_history")
    .$type<TryOnHistoryItem[]>()
    .notNull()
    .default([]),
  qaReport: jsonb("qa_report").$type<TryOnQaReport | null>(),
  imagesApproved: boolean("images_approved").notNull().default(false),
  sceneAssets: jsonb("scene_assets").$type<SceneAsset[]>().notNull().default([]),
  voiceoverAudioUrl: text("voiceover_audio_url"),
  finalMp4Url: text("final_mp4_url"),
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

export type KocProfile = typeof kocProfiles.$inferSelect;
export type Product = typeof products.$inferSelect;
export type VideoBrief = typeof videoBriefs.$inferSelect;
export type VideoAsset = typeof videoAssets.$inferSelect;
export type SocialPost = typeof socialPosts.$inferSelect;
