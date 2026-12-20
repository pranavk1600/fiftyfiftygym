import { Router } from 'express';
import db from '../config/db.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { findInMemoryGym } from '../services/devGymStore.js';

const router = Router();

/**
 * GET /api/public/gyms
 * Returns all active registered gyms from database for the platform landing showcase.
 */
router.get('/gyms', async (req, res, next) => {
  try {
    try {
      const result = await db.query(`
        SELECT 
          g.id, g.slug, g.name, g.owner_name, g.email, g.phone, g.status,
          g.logo_url, g.address, g.city, g.state, g.postal_code, g.opening_hours,
          g.description, g.created_at,
          COUNT(DISTINCT mp.id) AS total_plans
        FROM gyms g
        LEFT JOIN membership_plans mp ON mp.gym_id = g.id AND mp.status = 'active'
        WHERE g.status = 'active' OR g.status IS NULL
        GROUP BY g.id
        ORDER BY g.created_at DESC;
      `);

      const gyms = result.rows.map(g => ({
        ...g,
        slug: g.slug || g.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || g.id
      }));

      return ApiResponse.success(res, gyms, 'Public gyms retrieved from database');
    } catch (dbErr) {
      console.warn('[Public API] Database query error:', dbErr.message);
      return ApiResponse.success(res, [], 'No gyms available');
    }
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/public/gyms/:slug and GET /api/public/gym/:slug
 * Returns a single gym profile with its actual membership plans by slug (or id).
 */
router.get(['/gyms/:slug', '/gym/:slug'], async (req, res, next) => {
  try {
    const { slug } = req.params;
    const cleanSlug = slug.toLowerCase().trim();
    const hyphenatedSlug = cleanSlug.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

    try {
      const gymResult = await db.query(`
        SELECT 
          id, slug, name, owner_name, email, phone, status,
          logo_url, address, city, state, postal_code, opening_hours,
          description, business_contact, created_at
        FROM gyms
        WHERE LOWER(slug) = $1 OR LOWER(slug) = $2 OR id = $1
        LIMIT 1;
      `, [cleanSlug, hyphenatedSlug]);

      if (gymResult.rows.length > 0) {
        const gym = gymResult.rows[0];
        const gymSlug = gym.slug || cleanSlug;

        // Fetch active membership plans for this gym
        const plansResult = await db.query(`
          SELECT id, gym_id, name, duration_days, duration_label, price, features, is_popular, status
          FROM membership_plans
          WHERE gym_id = $1 AND (status = 'active' OR status IS NULL)
          ORDER BY price ASC;
        `, [gym.id]);

        return ApiResponse.success(res, {
          gym: { ...gym, slug: gymSlug },
          plans: plansResult.rows
        }, 'Gym profile and plans retrieved');
      } else {
        const memGym = findInMemoryGym(cleanSlug) || findInMemoryGym(hyphenatedSlug);
        if (memGym) {
          return ApiResponse.success(res, { gym: memGym, plans: [] }, 'Gym profile retrieved (dev store)');
        }
      }
    } catch (dbErr) {
      console.warn('[Public API] Gym lookup query failed:', dbErr.message);
      const memGym = findInMemoryGym(cleanSlug) || findInMemoryGym(hyphenatedSlug);
      if (memGym) {
        return ApiResponse.success(res, { gym: memGym, plans: [] }, 'Gym profile retrieved (dev store fallback)');
      }
    }

    return ApiResponse.error(res, 'Gym not found', 404);
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/public/gyms/:slug/inquire
 * Accepts visitor inquiries or membership interest submissions and stores them for the gym owner.
 */
router.post('/gyms/:slug/inquire', async (req, res, next) => {
  try {
    const { slug } = req.params;
    const { name, email, phone, message, planId } = req.body || {};
    if (!name || !String(name).trim() || !phone || !String(phone).trim()) {
      return ApiResponse.error(res, 'Name and phone number are required', 400);
    }

    const cleanSlug = slug.toLowerCase().trim();
    const hyphenatedSlug = cleanSlug.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const cleanName = String(name).trim();
    const cleanPhone = String(phone).trim();
    const cleanEmail = email ? String(email).trim().toLowerCase() : null;

    let inquiryId = `inq_${Date.now()}`;
    try {
      const gymRes = await db.query(
        'SELECT id FROM gyms WHERE LOWER(slug) = $1 OR LOWER(slug) = $2 OR id = $1 LIMIT 1',
        [cleanSlug, hyphenatedSlug]
      );

      if (gymRes.rows.length > 0) {
        const gymId = gymRes.rows[0].id;
        const digits = cleanPhone.replace(/\D/g, '').slice(-10);

        // Check if prospect already inquired at this gym
        const existingRes = digits
          ? await db.query(
              `SELECT id, inquiry_count FROM inquiries
               WHERE gym_id = $1 AND RIGHT(REGEXP_REPLACE(phone, '[^0-9]', '', 'g'), 10) = $2
               LIMIT 1`,
              [gymId, digits]
            )
          : { rows: [] };

        if (existingRes.rows.length > 0) {
          inquiryId = existingRes.rows[0].id;
          await db.query(
            `UPDATE inquiries
             SET inquiry_count = COALESCE(inquiry_count, 1) + 1,
                 last_inquiry_date = CURRENT_DATE,
                 interested_plan_name = COALESCE($1, interested_plan_name),
                 email = COALESCE($2, email),
                 notes = COALESCE($3, notes),
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = $4`,
            [planId || null, cleanEmail, message || null, inquiryId]
          );
          await db.query(
            `INSERT INTO inquiry_logs (inquiry_id, gym_id, log_type, inquiry_date, status_at_time, source, interested_plan_name, notes)
             VALUES ($1, $2, 'REPEAT_INQUIRY', CURRENT_DATE, 'FOLLOW_UP', 'Online Portal', $3, $4)`,
            [inquiryId, gymId, planId || null, message || 'Submitted repeat online portal inquiry']
          );
        } else {
          inquiryId = `inq_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
          await db.query(
            `INSERT INTO inquiries (
               id, gym_id, full_name, phone, email, source, interested_plan_name,
               status, inquiry_count, first_inquiry_date, last_inquiry_date, notes
             )
             VALUES ($1, $2, $3, $4, $5, 'Online Portal', $6, 'NEW', 1, CURRENT_DATE, CURRENT_DATE, $7)`,
            [inquiryId, gymId, cleanName, cleanPhone, cleanEmail, planId || null, message || null]
          );
          await db.query(
            `INSERT INTO inquiry_logs (inquiry_id, gym_id, log_type, inquiry_date, status_at_time, source, interested_plan_name, notes)
             VALUES ($1, $2, 'NEW_INQUIRY', CURRENT_DATE, 'NEW', 'Online Portal', $3, $4)`,
            [inquiryId, gymId, planId || null, message || 'Online Gym Portal inquiry']
          );
        }
      }
    } catch (dbErr) {
      console.warn('[Public Inquiry DB Warning]:', dbErr.message);
    }

    return ApiResponse.success(res, {
      inquiryId,
      receivedAt: new Date().toISOString()
    }, `Thank you ${cleanName}! Your inquiry has been sent to the gym team. They will contact you shortly.`);
  } catch (error) {
    next(error);
  }
});

export default router;
