import { Router } from 'express';
import crypto from 'crypto';
import db, { getClient } from '../config/db.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { authenticate, optionalAuthenticate } from '../middlewares/auth.middleware.js';
import { authorize, enforceGymIsolation } from '../middlewares/rbac.middleware.js';
import { ROLES } from '../constants/roles.constant.js';
import { handleBannerUpload } from '../middlewares/upload.middleware.js';
import { uploadSocialBannerFromBuffer, deleteCloudinaryImage, isCloudinaryConfigured } from '../services/cloudinary.service.js';
import { getInMemoryGyms } from '../services/devGymStore.js';

/**
 * Helper to synchronize expired banners in the database.
 * Sets status to 'expired' for any banner whose expires_at is past.
 */
export const syncExpiredBanners = async () => {
  try {
    await db.query(`
      UPDATE social_media_banners
      SET status = 'expired'
      WHERE expires_at <= CURRENT_TIMESTAMP
        AND status != 'expired';
    `);
  } catch (err) {
    // Non-fatal background sync warning
    console.warn('[Social Media Sync Warning]:', err.message);
  }
};

// Periodic background check every 30 minutes to ensure server-side expiration tracking
setInterval(syncExpiredBanners, 30 * 60 * 1000).unref();

// ==============================================================================
// 1. SUPER ADMIN SOCIAL MEDIA ROUTER
// ==============================================================================
export const adminSocialMediaRouter = Router();

adminSocialMediaRouter.use(authenticate);
adminSocialMediaRouter.use(authorize(ROLES.SUPER_ADMIN, ROLES.PLATFORM_ADMIN));

/**
 * GET /api/admin/social-media/gyms
 * Returns active gyms for the searchable multi-select assignment dropdown.
 */
adminSocialMediaRouter.get('/gyms', async (req, res, next) => {
  try {
    try {
      const result = await db.query(`
        SELECT id, name, slug, city, state, status, logo_url AS "logoUrl"
        FROM gyms
        ORDER BY name ASC;
      `);

      return ApiResponse.success(res, result.rows, 'Gyms retrieved for banner assignment');
    } catch (dbErr) {
      console.warn('[Social Media API] Database error fetching gyms:', dbErr.message);
      if (process.env.NODE_ENV !== 'production') {
        const fallbackGyms = getInMemoryGyms().map((g) => ({
          id: g.id,
          name: g.name,
          slug: g.slug,
          city: g.city || '',
          state: g.state || '',
          status: g.status || 'active',
          logoUrl: g.logo_url || null
        }));
        return ApiResponse.success(res, fallbackGyms, 'Gyms retrieved (Dev Mode fallback)');
      }
      return ApiResponse.error(res, dbErr.message, 503);
    }
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/admin/social-media/banners
 * Returns all uploaded banners, summary metrics, and assignment details.
 */
adminSocialMediaRouter.get('/banners', async (req, res, next) => {
  try {
    await syncExpiredBanners();

    // 1. Fetch total gyms count to determine "All Gyms" flag
    const totalGymsRes = await db.query('SELECT COUNT(*)::INTEGER AS count FROM gyms;');
    const totalExistingGyms = totalGymsRes.rows[0]?.count || 0;

    // 2. Fetch all banners with assigned gyms aggregated
    const bannersRes = await db.query(`
      SELECT 
        b.id,
        b.title,
        b.description,
        b.image_url AS "imageUrl",
        b.cloudinary_public_id AS "cloudinaryPublicId",
        b.uploaded_by AS "uploadedBy",
        TO_CHAR(b.created_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt",
        TO_CHAR(COALESCE(b.started_at, b.created_at), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "startedAt",
        TO_CHAR(b.last_renewed_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "lastRenewedAt",
        COALESCE(b.renewal_count, 0)::INTEGER AS "renewalCount",
        COALESCE(b.renewal_history, '[]'::jsonb) AS "renewalHistory",
        TO_CHAR(b.expires_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "expiresAt",
        CASE 
          WHEN b.expires_at <= CURRENT_TIMESTAMP THEN 'expired'
          ELSE COALESCE(b.status, 'active')
        END AS status,
        GREATEST(0, CEIL(EXTRACT(EPOCH FROM (b.expires_at - CURRENT_TIMESTAMP)) / 86400)::INTEGER) AS "remainingDays",
        COALESCE(
          JSON_AGG(
            JSON_BUILD_OBJECT('id', g.id, 'name', g.name, 'slug', g.slug, 'city', g.city)
          ) FILTER (WHERE g.id IS NOT NULL),
          '[]'::json
        ) AS "assignedGyms",
        COUNT(DISTINCT a.gym_id)::INTEGER AS "assignedGymsCount"
      FROM social_media_banners b
      LEFT JOIN social_media_banner_assignments a ON a.banner_id = b.id
      LEFT JOIN gyms g ON g.id = a.gym_id
      GROUP BY b.id
      ORDER BY COALESCE(b.started_at, b.created_at) DESC, b.created_at DESC;
    `);

    const banners = bannersRes.rows.map((b) => {
      const assignedCount = b.assignedGymsCount || 0;
      const isAllGyms = totalExistingGyms > 0 && assignedCount >= totalExistingGyms;
      return {
        ...b,
        isAllGyms
      };
    });

    // 3. Compute KPI metrics
    const totalBanners = banners.length;
    const activeBanners = banners.filter((b) => b.status === 'active').length;
    const expiredBanners = banners.filter((b) => b.status === 'expired').length;

    // Distinct gyms that have received at least one banner
    const gymsReachedRes = await db.query(`
      SELECT COUNT(DISTINCT gym_id)::INTEGER AS count
      FROM social_media_banner_assignments;
    `);
    const totalGymsReached = gymsReachedRes.rows[0]?.count || 0;

    const stats = {
      totalBanners,
      activeBanners,
      expiredBanners,
      totalGymsReached
    };

    return ApiResponse.success(res, { banners, stats, totalExistingGyms }, 'Social media banners retrieved');
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/admin/social-media/banners/:id
 * Retrieves single banner details.
 */
adminSocialMediaRouter.get('/banners/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    await syncExpiredBanners();

    const bannerRes = await db.query(`
      SELECT 
        b.id,
        b.title,
        b.description,
        b.image_url AS "imageUrl",
        b.cloudinary_public_id AS "cloudinaryPublicId",
        b.uploaded_by AS "uploadedBy",
        TO_CHAR(b.created_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt",
        TO_CHAR(COALESCE(b.started_at, b.created_at), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "startedAt",
        TO_CHAR(b.last_renewed_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "lastRenewedAt",
        COALESCE(b.renewal_count, 0)::INTEGER AS "renewalCount",
        COALESCE(b.renewal_history, '[]'::jsonb) AS "renewalHistory",
        TO_CHAR(b.expires_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "expiresAt",
        CASE 
          WHEN b.expires_at <= CURRENT_TIMESTAMP THEN 'expired'
          ELSE COALESCE(b.status, 'active')
        END AS status,
        GREATEST(0, CEIL(EXTRACT(EPOCH FROM (b.expires_at - CURRENT_TIMESTAMP)) / 86400)::INTEGER) AS "remainingDays",
        COALESCE(
          JSON_AGG(
            JSON_BUILD_OBJECT('id', g.id, 'name', g.name, 'slug', g.slug)
          ) FILTER (WHERE g.id IS NOT NULL),
          '[]'::json
        ) AS "assignedGyms",
        COUNT(DISTINCT a.gym_id)::INTEGER AS "assignedGymsCount"
      FROM social_media_banners b
      LEFT JOIN social_media_banner_assignments a ON a.banner_id = b.id
      LEFT JOIN gyms g ON g.id = a.gym_id
      WHERE b.id = $1
      GROUP BY b.id;
    `, [id]);

    if (bannerRes.rows.length === 0) {
      return ApiResponse.error(res, 'Social media banner not found', 404);
    }

    return ApiResponse.success(res, bannerRes.rows[0], 'Banner details retrieved');
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/admin/social-media/banners
 * Uploads banner image to Cloudinary, stores record, and assigns to selected gyms.
 */
adminSocialMediaRouter.post('/banners', handleBannerUpload, async (req, res, next) => {
  try {
    const { title, description, gymIds, durationDays = 7, isAllGyms } = req.body || {};

    if (!title || !String(title).trim()) {
      return ApiResponse.error(res, 'Banner title is required', 400);
    }

    if (!req.file || !req.file.buffer) {
      return ApiResponse.error(res, 'Banner image file is required (PNG, JPG, or JPEG under 10 MB)', 400);
    }

    // 1. Resolve and validate target gym assignments
    const allGymsRes = await db.query('SELECT id, name FROM gyms;');
    const allGyms = allGymsRes.rows;

    if (allGyms.length === 0) {
      return ApiResponse.error(res, 'No registered gyms exist in the system to assign this banner to', 400);
    }

    const allGymIds = allGyms.map((g) => g.id);
    let selectedGymIds = [];

    const isAllSelected =
      isAllGyms === true ||
      isAllGyms === 'true' ||
      gymIds === 'ALL' ||
      (Array.isArray(gymIds) && gymIds.includes('ALL'));

    if (isAllSelected) {
      selectedGymIds = [...allGymIds];
    } else {
      // Parse array or comma-separated list or JSON string
      let rawList = [];
      if (Array.isArray(gymIds)) {
        rawList = gymIds;
      } else if (typeof gymIds === 'string') {
        try {
          const parsed = JSON.parse(gymIds);
          rawList = Array.isArray(parsed) ? parsed : [parsed];
        } catch (_e) {
          rawList = gymIds.split(',').map((s) => s.trim());
        }
      }

      // Filter and deduplicate against existing gym IDs
      const validSet = new Set(allGymIds);
      const dedupeSet = new Set();
      for (const id of rawList) {
        const cleanId = String(id || '').trim();
        if (cleanId && validSet.has(cleanId)) {
          dedupeSet.add(cleanId);
        }
      }
      selectedGymIds = Array.from(dedupeSet);
    }

    if (selectedGymIds.length === 0) {
      return ApiResponse.error(res, 'Please select at least one valid gym to assign this banner', 400);
    }

    // 2. Upload image to Cloudinary (or mock/fallback if unconfigured)
    let imageUrl = '';
    let cloudinaryPublicId = null;

    try {
      const uploadRes = await uploadSocialBannerFromBuffer(req.file.buffer, {
        originalname: req.file.originalname || `${title}.jpg`
      });
      imageUrl = uploadRes.secure_url;
      cloudinaryPublicId = uploadRes.public_id;
    } catch (uploadErr) {
      // If Cloudinary credentials are not configured in test/local dev, fallback to mock data URI
      if (!isCloudinaryConfigured()) {
        console.warn('[Social Media Notice] Cloudinary not configured in local environment; using fallback data URI for testing.');
        const mime = req.file.mimetype || 'image/jpeg';
        imageUrl = `data:${mime};base64,${req.file.buffer.toString('base64')}`;
        cloudinaryPublicId = `mock_banner_${Date.now()}`;
      } else {
        throw uploadErr;
      }
    }

    // 3. Compute expiration timestamp (defaults to 7 days) using PostgreSQL CURRENT_TIMESTAMP
    const validDays = Math.max(1, parseInt(durationDays, 10) || 7);
    const bannerId = `smb_${crypto.randomUUID().replace(/-/g, '').slice(0, 24)}`;
    const uploadedBy = req.user?.id || req.user?.email || 'SUPER_ADMIN';

    // 4. Insert into database transactionally using a dedicated client
    let insertedBanner = null;
    const client = await getClient();
    try {
      await client.query('BEGIN');
      const insertRes = await client.query(`
        INSERT INTO social_media_banners (
          id, title, description, image_url, cloudinary_public_id,
          uploaded_by, started_at, expires_at, status, renewal_count, renewal_history
        )
        VALUES (
          $1, $2, $3, $4, $5, $6,
          CURRENT_TIMESTAMP,
          CURRENT_TIMESTAMP + ($7::INTEGER * INTERVAL '1 day'),
          'active',
          0,
          '[]'::jsonb
        )
        RETURNING
          id,
          title,
          description,
          image_url AS "imageUrl",
          cloudinary_public_id AS "cloudinaryPublicId",
          TO_CHAR(created_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt",
          TO_CHAR(started_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "startedAt",
          TO_CHAR(expires_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "expiresAt",
          status,
          COALESCE(renewal_count, 0)::INTEGER AS "renewalCount";
      `, [
        bannerId,
        String(title).trim(),
        description ? String(description).trim() : null,
        imageUrl,
        cloudinaryPublicId,
        uploadedBy,
        validDays
      ]);
      insertedBanner = insertRes.rows[0];

      // Insert gym assignments
      for (const gymId of selectedGymIds) {
        await client.query(`
          INSERT INTO social_media_banner_assignments (banner_id, gym_id)
          VALUES ($1, $2)
          ON CONFLICT (banner_id, gym_id) DO NOTHING;
        `, [bannerId, gymId]);
      }

      await client.query('COMMIT');
    } catch (dbErr) {
      await client.query('ROLLBACK').catch(() => {});
      // Clean up Cloudinary asset if DB write failed
      if (cloudinaryPublicId && !cloudinaryPublicId.startsWith('mock_')) {
        await deleteCloudinaryImage(cloudinaryPublicId).catch(() => {});
      }
      throw dbErr;
    } finally {
      client.release();
    }

    console.log(`[Social Media Banner Upload Success] Banner "${title}" (ID: ${bannerId}) distributed to ${selectedGymIds.length} gym(s). Expires: ${insertedBanner.expiresAt}`);

    return ApiResponse.success(res, {
      id: insertedBanner.id,
      title: insertedBanner.title,
      description: insertedBanner.description,
      imageUrl: insertedBanner.imageUrl,
      cloudinaryPublicId: insertedBanner.cloudinaryPublicId,
      createdAt: insertedBanner.createdAt,
      startedAt: insertedBanner.startedAt,
      lastRenewedAt: null,
      renewalCount: insertedBanner.renewalCount,
      expiresAt: insertedBanner.expiresAt,
      status: 'active',
      remainingDays: validDays,
      assignedGymsCount: selectedGymIds.length,
      isAllGyms: selectedGymIds.length >= allGyms.length
    }, `Banner uploaded and successfully distributed to ${selectedGymIds.length} gym(s)!`, 201);
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/admin/social-media/banners/:id/renew
 * Renews an expired social media campaign for another 7 days without creating duplicates.
 * Uses row-level locking (FOR UPDATE) to prevent duplicate concurrent renewal requests.
 */
adminSocialMediaRouter.post('/banners/:id/renew', async (req, res, next) => {
  const client = await getClient();
  try {
    const { id } = req.params;
    const renewedBy = req.user?.id || req.user?.email || 'SUPER_ADMIN';

    await client.query('BEGIN');

    // Lock the existing campaign record to prevent concurrent duplicate renewals
    const existingRes = await client.query(`
      SELECT
        id,
        title,
        description,
        image_url,
        cloudinary_public_id,
        created_at,
        started_at,
        last_renewed_at,
        COALESCE(renewal_count, 0)::INTEGER AS renewal_count,
        COALESCE(renewal_history, '[]'::jsonb) AS renewal_history,
        expires_at,
        status,
        (expires_at <= CURRENT_TIMESTAMP) AS is_time_expired
      FROM social_media_banners
      WHERE id = $1
      FOR UPDATE;
    `, [id]);

    if (existingRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return ApiResponse.error(res, 'Campaign not found or already deleted', 404);
    }

    const existing = existingRes.rows[0];
    const isExpired = existing.status === 'expired' || existing.is_time_expired;

    if (!isExpired) {
      await client.query('ROLLBACK');
      return ApiResponse.error(
        res,
        'This campaign is already active and has not expired yet.',
        409
      );
    }

    const nextRenewalCount = (existing.renewal_count || 0) + 1;
    const nowIso = new Date().toISOString();
    const historyEntry = {
      renewalNumber: nextRenewalCount,
      renewedAt: nowIso,
      renewedBy,
      previousStartedAt: existing.started_at
        ? new Date(existing.started_at).toISOString()
        : new Date(existing.created_at).toISOString(),
      previousExpiresAt: new Date(existing.expires_at).toISOString()
    };

    // Update the existing campaign record in place:
    // reset started_at to CURRENT_TIMESTAMP, set expires_at = CURRENT_TIMESTAMP + 7 days, set status = 'active'
    const updateRes = await client.query(`
      UPDATE social_media_banners
      SET
        started_at = CURRENT_TIMESTAMP,
        expires_at = CURRENT_TIMESTAMP + INTERVAL '7 days',
        last_renewed_at = CURRENT_TIMESTAMP,
        renewal_count = COALESCE(renewal_count, 0) + 1,
        renewal_history = COALESCE(renewal_history, '[]'::jsonb) || $2::jsonb,
        status = 'active'
      WHERE id = $1
      RETURNING
        id,
        title,
        description,
        image_url AS "imageUrl",
        cloudinary_public_id AS "cloudinaryPublicId",
        uploaded_by AS "uploadedBy",
        TO_CHAR(created_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt",
        TO_CHAR(started_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "startedAt",
        TO_CHAR(last_renewed_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "lastRenewedAt",
        COALESCE(renewal_count, 0)::INTEGER AS "renewalCount",
        COALESCE(renewal_history, '[]'::jsonb) AS "renewalHistory",
        TO_CHAR(expires_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "expiresAt",
        status,
        GREATEST(0, CEIL(EXTRACT(EPOCH FROM (expires_at - CURRENT_TIMESTAMP)) / 86400)::INTEGER) AS "remainingDays";
    `, [id, JSON.stringify([historyEntry])]);

    const updated = updateRes.rows[0];

    // Fetch preserved gym assignments without modifying or duplicating them
    const gymsRes = await client.query(`
      SELECT g.id, g.name, g.slug, g.city
      FROM social_media_banner_assignments a
      INNER JOIN gyms g ON g.id = a.gym_id
      WHERE a.banner_id = $1
      ORDER BY g.name ASC;
    `, [id]);

    const totalGymsRes = await client.query('SELECT COUNT(*)::INTEGER AS count FROM gyms;');
    const totalExistingGyms = totalGymsRes.rows[0]?.count || 0;

    await client.query('COMMIT');

    const assignedGyms = gymsRes.rows;
    const assignedGymsCount = assignedGyms.length;
    const isAllGyms = totalExistingGyms > 0 && assignedGymsCount >= totalExistingGyms;

    console.log(`[Social Media Campaign Renewed] Campaign "${updated.title}" (ID: ${id}) renewed (#${updated.renewalCount}). New expiry: ${updated.expiresAt}`);

    return ApiResponse.success(
      res,
      {
        ...updated,
        remainingDays: Math.min(7, Math.max(1, updated.remainingDays || 7)),
        assignedGyms,
        assignedGymsCount,
        isAllGyms
      },
      `Campaign "${updated.title}" renewed for 7 days and reactivated for ${assignedGymsCount} gym(s)!`
    );
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    next(error);
  } finally {
    client.release();
  }
});

/**
 * DELETE /api/admin/social-media/banners/:id
 * Removes banner and associated assignments; cleans up Cloudinary asset.
 */
adminSocialMediaRouter.delete('/banners/:id', async (req, res, next) => {
  try {
    const { id } = req.params;

    const bannerRes = await db.query('SELECT id, title, cloudinary_public_id FROM social_media_banners WHERE id = $1', [id]);
    if (bannerRes.rows.length === 0) {
      return ApiResponse.error(res, 'Banner not found or already deleted', 404);
    }

    const banner = bannerRes.rows[0];

    // Delete record (CASCADE removes assignments automatically)
    await db.query('DELETE FROM social_media_banners WHERE id = $1', [id]);

    // Clean up Cloudinary storage if available
    if (banner.cloudinary_public_id && !banner.cloudinary_public_id.startsWith('mock_')) {
      await deleteCloudinaryImage(banner.cloudinary_public_id).catch(() => {});
    }

    console.log(`[Social Media Banner Deleted] Banner "${banner.title}" (ID: ${id}) removed by Super Admin.`);

    return ApiResponse.success(res, { id }, 'Social media banner deleted successfully');
  } catch (error) {
    next(error);
  }
});

// ==============================================================================
// 2. GYM ADMIN (OWNER) SOCIAL MEDIA ROUTER
// ==============================================================================
export const ownerSocialMediaRouter = Router();

ownerSocialMediaRouter.use(optionalAuthenticate, enforceGymIsolation);

/**
 * GET /api/owner/social-media/banners
 * Returns all active & past banners assigned specifically to this authenticated gym.
 * Enforces gym isolation strictly: Gym Admin can NEVER view other gyms' banners.
 */
ownerSocialMediaRouter.get('/banners', async (req, res, next) => {
  try {
    const gymId = req.gymId || req.user?.gymId;
    if (!gymId) {
      return ApiResponse.error(res, 'Gym authentication context required', 403);
    }

    await syncExpiredBanners();

    const result = await db.query(`
      SELECT 
        b.id,
        b.title,
        b.description,
        b.image_url AS "imageUrl",
        TO_CHAR(b.created_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt",
        TO_CHAR(COALESCE(b.started_at, b.created_at), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "startedAt",
        TO_CHAR(b.last_renewed_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "lastRenewedAt",
        COALESCE(b.renewal_count, 0)::INTEGER AS "renewalCount",
        TO_CHAR(b.expires_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "expiresAt",
        TO_CHAR(GREATEST(a.created_at, COALESCE(b.started_at, b.created_at)), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "receivedAt",
        CASE 
          WHEN b.expires_at <= CURRENT_TIMESTAMP THEN 'expired'
          ELSE COALESCE(b.status, 'active')
        END AS status,
        GREATEST(0, CEIL(EXTRACT(EPOCH FROM (b.expires_at - CURRENT_TIMESTAMP)) / 86400)::INTEGER) AS "remainingDays"
      FROM social_media_banners b
      INNER JOIN social_media_banner_assignments a ON a.banner_id = b.id
      WHERE a.gym_id = $1
      ORDER BY COALESCE(b.started_at, b.created_at) DESC, b.created_at DESC;
    `, [gymId]);

    return ApiResponse.success(res, result.rows, 'Assigned social media banners retrieved');
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/owner/social-media/banners/:id
 * Retrieves single assigned banner for preview.
 */
ownerSocialMediaRouter.get('/banners/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const gymId = req.gymId || req.user?.gymId;
    if (!gymId) {
      return ApiResponse.error(res, 'Gym authentication context required', 403);
    }

    await syncExpiredBanners();

    const result = await db.query(`
      SELECT 
        b.id,
        b.title,
        b.description,
        b.image_url AS "imageUrl",
        TO_CHAR(b.created_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt",
        TO_CHAR(COALESCE(b.started_at, b.created_at), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "startedAt",
        TO_CHAR(b.last_renewed_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "lastRenewedAt",
        COALESCE(b.renewal_count, 0)::INTEGER AS "renewalCount",
        TO_CHAR(b.expires_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "expiresAt",
        TO_CHAR(GREATEST(a.created_at, COALESCE(b.started_at, b.created_at)), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "receivedAt",
        CASE 
          WHEN b.expires_at <= CURRENT_TIMESTAMP THEN 'expired'
          ELSE COALESCE(b.status, 'active')
        END AS status,
        GREATEST(0, CEIL(EXTRACT(EPOCH FROM (b.expires_at - CURRENT_TIMESTAMP)) / 86400)::INTEGER) AS "remainingDays"
      FROM social_media_banners b
      INNER JOIN social_media_banner_assignments a ON a.banner_id = b.id
      WHERE b.id = $1 AND a.gym_id = $2;
    `, [id, gymId]);

    if (result.rows.length === 0) {
      return ApiResponse.error(res, 'Banner not found or not assigned to your gym', 404);
    }

    return ApiResponse.success(res, result.rows[0], 'Banner details retrieved');
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/owner/social-media/banners/:id/download
 * Validates assignment and expiration before serving the download.
 * Expired banners are strictly BLOCKED from downloading (returns 403 Forbidden).
 */
ownerSocialMediaRouter.get('/banners/:id/download', async (req, res, next) => {
  try {
    const { id } = req.params;
    const gymId = req.gymId || req.user?.gymId;
    if (!gymId) {
      return ApiResponse.error(res, 'Gym authentication context required', 403);
    }

    await syncExpiredBanners();

    const result = await db.query(`
      SELECT 
        b.id,
        b.title,
        b.image_url AS "imageUrl",
        b.expires_at AS "expiresAt",
        CASE 
          WHEN b.expires_at <= CURRENT_TIMESTAMP THEN 'expired'
          ELSE COALESCE(b.status, 'active')
        END AS status
      FROM social_media_banners b
      INNER JOIN social_media_banner_assignments a ON a.banner_id = b.id
      WHERE b.id = $1 AND a.gym_id = $2;
    `, [id, gymId]);

    if (result.rows.length === 0) {
      return ApiResponse.error(res, 'Banner not found or not assigned to your gym', 404);
    }

    const banner = result.rows[0];

    // Strict server-side expiration validation
    const isExpired =
      banner.status === 'expired' ||
      new Date(banner.expiresAt).getTime() <= Date.now();

    if (isExpired) {
      return ApiResponse.error(
        res,
        'This promotional banner has expired and is no longer available for download.',
        403
      );
    }

    // Stream download with Content-Disposition attachment header
    const safeTitle = (banner.title || 'banner')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_')
      .slice(0, 50);

    // If data URI (e.g. in dev/mock)
    if (banner.imageUrl.startsWith('data:')) {
      const matches = banner.imageUrl.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
      if (matches) {
        const mimeType = matches[1];
        const buffer = Buffer.from(matches[2], 'base64');
        const ext = mimeType.includes('png') ? 'png' : 'jpg';
        res.setHeader('Content-Type', mimeType);
        res.setHeader('Content-Disposition', `attachment; filename="${safeTitle}.${ext}"`);
        return res.status(200).send(buffer);
      }
    }

    // Fetch and pipe Cloudinary image asset
    try {
      const response = await fetch(banner.imageUrl);
      if (!response.ok) {
        return ApiResponse.error(res, 'Could not retrieve banner image asset from storage', 502);
      }

      const contentType = response.headers.get('content-type') || 'image/jpeg';
      const ext = contentType.includes('png') ? 'png' : (contentType.includes('webp') ? 'webp' : 'jpg');

      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${safeTitle}.${ext}"`);

      const arrayBuffer = await response.arrayBuffer();
      return res.status(200).send(Buffer.from(arrayBuffer));
    } catch (fetchErr) {
      console.error('[Banner Download Error]:', fetchErr.message);
      return ApiResponse.error(res, 'Failed to fetch banner asset for download', 500);
    }
  } catch (error) {
    next(error);
  }
});

export default {
  adminSocialMediaRouter,
  ownerSocialMediaRouter,
  syncExpiredBanners
};
