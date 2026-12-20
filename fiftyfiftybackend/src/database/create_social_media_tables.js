import db, { getClient } from '../config/db.js';

export async function runSocialMediaTablesMigration() {
  console.log('[Migration] Verifying and applying social media banner tables...');

  let client = null;
  try {
    client = await getClient();
    await client.query('BEGIN');

    // 1. Create social_media_banners table
    await client.query(`
      CREATE TABLE IF NOT EXISTS social_media_banners (
        id VARCHAR(50) PRIMARY KEY,
        title VARCHAR(255) NOT NULL,
        description TEXT,
        image_url TEXT NOT NULL,
        cloudinary_public_id VARCHAR(255),
        uploaded_by VARCHAR(50),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        started_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        last_renewed_at TIMESTAMP WITH TIME ZONE,
        renewal_count INTEGER DEFAULT 0,
        renewal_history JSONB DEFAULT '[]'::jsonb,
        expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
        status VARCHAR(50) DEFAULT 'active'
      );
    `);

    // 1b. Safely add renewal tracking columns to existing installations
    await client.query(`
      ALTER TABLE social_media_banners ADD COLUMN IF NOT EXISTS started_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;
      ALTER TABLE social_media_banners ADD COLUMN IF NOT EXISTS last_renewed_at TIMESTAMP WITH TIME ZONE;
      ALTER TABLE social_media_banners ADD COLUMN IF NOT EXISTS renewal_count INTEGER DEFAULT 0;
      ALTER TABLE social_media_banners ADD COLUMN IF NOT EXISTS renewal_history JSONB DEFAULT '[]'::jsonb;
      UPDATE social_media_banners SET started_at = created_at WHERE started_at IS NULL;
    `);

    // 2. Create social_media_banner_assignments table
    await client.query(`
      CREATE TABLE IF NOT EXISTS social_media_banner_assignments (
        id SERIAL PRIMARY KEY,
        banner_id VARCHAR(50) NOT NULL REFERENCES social_media_banners(id) ON DELETE CASCADE,
        gym_id VARCHAR(50) NOT NULL REFERENCES gyms(id) ON DELETE CASCADE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT uq_smb_banner_gym UNIQUE(banner_id, gym_id)
      );
    `);

    // 3. Create indices for fast lookup, filtering, and expiration checks
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_sm_banners_status ON social_media_banners(status);
      CREATE INDEX IF NOT EXISTS idx_sm_banners_expires_at ON social_media_banners(expires_at);
      CREATE INDEX IF NOT EXISTS idx_smb_assignments_gym_id ON social_media_banner_assignments(gym_id);
      CREATE INDEX IF NOT EXISTS idx_smb_assignments_banner_id ON social_media_banner_assignments(banner_id);
    `);

    await client.query('COMMIT');
    console.log('[Migration] Social media banner tables verified and ready.');
    return { success: true };
  } catch (err) {
    if (client) {
      try {
        await client.query('ROLLBACK');
      } catch (_rbErr) {}
    }
    console.warn('[Migration Warning] Social media tables migration note:', err.message);
    return { success: false, error: err.message };
  } finally {
    if (client) {
      client.release();
    }
  }
}

export default {
  runSocialMediaTablesMigration
};
