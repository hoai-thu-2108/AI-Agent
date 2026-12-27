CREATE TABLE IF NOT EXISTS "koc_poses" (
  "id" serial PRIMARY KEY NOT NULL,
  "name" text NOT NULL,
  "category" text DEFAULT 'standing' NOT NULL,
  "camera_angle" text DEFAULT 'front' NOT NULL,
  "asset_type" text DEFAULT 'mannequin' NOT NULL,
  "outfit_tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "note_en" text,
  "image_url" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

ALTER TABLE "video_assets"
  ADD COLUMN IF NOT EXISTS "master_pose_config" jsonb;
