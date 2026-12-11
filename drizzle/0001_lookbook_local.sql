ALTER TABLE koc_profiles ADD COLUMN IF NOT EXISTS default_nail_preset_id text;
ALTER TABLE koc_wardrobe ADD COLUMN IF NOT EXISTS is_collage boolean,
  ADD COLUMN IF NOT EXISTS crop_box jsonb,
  ADD COLUMN IF NOT EXISTS crop_approved boolean NOT NULL DEFAULT false;
