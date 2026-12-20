import { Router } from 'express';
import crypto from 'crypto';
import db, { getClient } from '../config/db.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { optionalAuthenticate } from '../middlewares/auth.middleware.js';
import { authorize, enforceGymIsolation } from '../middlewares/rbac.middleware.js';
import { ROLES } from '../constants/roles.constant.js';

const router = Router();
router.use(optionalAuthenticate, enforceGymIsolation);
router.use(authorize(ROLES.SUPER_ADMIN, ROLES.PLATFORM_ADMIN, ROLES.GYM_OWNER));

const ALLOWED_STATUSES = new Set(['NEW', 'FOLLOW_UP', 'TRIAL_BOOKED', 'INTERESTED', 'CONVERTED', 'LOST']);

export const DEFAULT_INQUIRY_TEMPLATES = {
  NEW: {
    templateKey: 'NEW',
    title: 'Welcome / First Inquiry',
    body: [
      '🏋️‍♂️ *WELCOME TO {{gymName}}!*',
      '',
      'Hi *{{name}}*,',
      'Thank you for visiting and inquiring with us on {{lastInquiryDate}}!',
      '{{planLine}}',
      'We would love to help you get started on your fitness journey. Feel free to reply here or visit our desk anytime! 💪🔥'
    ].join('\n')
  },
  FOLLOW_UP: {
    templateKey: 'FOLLOW_UP',
    title: 'Follow-Up Reminder',
    body: [
      '👋 *FOLLOW-UP FROM {{gymName}}*',
      '',
      'Hi *{{name}}*,',
      'Just checking in in case it slipped your mind! You had inquired with us on *{{lastInquiryDate}}*{{planClause}}.',
      '',
      'Let us know if you have any questions or would like to start this week — our trainers are ready to help you reach your goals! 💪'
    ].join('\n')
  },
  TRIAL_BOOKED: {
    templateKey: 'TRIAL_BOOKED',
    title: 'Trial Session Reminder',
    body: [
      '📅 *TRIAL WORKOUT REMINDER — {{gymName}}*',
      '',
      'Hi *{{name}}*,',
      'We are excited to host you for your trial session at *{{gymName}}*!',
      'Please carry clean sports shoes and a water bottle. Reply here to confirm your preferred time slot! 🏋️‍♂️🔥'
    ].join('\n')
  },
  INTERESTED: {
    templateKey: 'INTERESTED',
    title: 'Interested / Plan Follow-Up',
    body: [
      '⭐ *SPECIAL FOLLOW-UP — {{gymName}}*',
      '',
      'Hi *{{name}}*,',
      'Thank you for showing interest{{planClause}} at *{{gymName}}*.',
      'We have slots open this week and can help you pick the best membership plan for your routine. Would you like to lock in your start date? 💪'
    ].join('\n')
  },
  LOST: {
    templateKey: 'LOST',
    title: 'Re-Engagement Check-In',
    body: [
      '💪 *WE WOULD LOVE TO SEE YOU AT {{gymName}}*',
      '',
      'Hi *{{name}}*,',
      'Hope you are doing great! Whenever you are ready to kick-start your workouts again, our doors are always open at *{{gymName}}*.',
      'Reply anytime if you would like to check our latest membership plans! 🔥'
    ].join('\n')
  },
  ALL_PLANS: {
    templateKey: 'ALL_PLANS',
    title: 'Share All Membership Plans',
    body: [
      '📋 *MEMBERSHIP PLANS — {{gymName}}*',
      '',
      'Hi *{{name}}*,',
      'Here are our current membership plans at *{{gymName}}*:',
      '',
      '{{plansList}}',
      '',
      'Visit our reception desk or reply here to join or book a trial session! 💪🔥'
    ].join('\n')
  }
};

const resolveGymId = async (req) => {
  let gymId = req.gymId || req.user?.gymId || req.headers['x-gym-id'];
  if (!gymId) {
    try {
      const primaryGym = await db.query('SELECT id FROM gyms ORDER BY created_at ASC LIMIT 1');
      if (primaryGym.rows.length > 0) {
        gymId = primaryGym.rows[0].id;
      }
    } catch (_e) {}
  }
  return gymId;
};

const normalizeStatus = (raw) => {
  const s = String(raw || 'NEW').trim().toUpperCase();
  return ALLOWED_STATUSES.has(s) ? s : 'NEW';
};

const INQUIRY_SELECT_FIELDS = `
  id, gym_id AS "gymId", full_name AS name, phone, email, source,
  fitness_goal AS "fitnessGoal",
  interested_plan_id AS "interestedPlanId",
  interested_plan_name AS "interestedPlanName",
  status, inquiry_count AS "inquiryCount",
  TO_CHAR(first_inquiry_date, 'YYYY-MM-DD') AS "firstInquiryDate",
  TO_CHAR(last_inquiry_date, 'YYYY-MM-DD') AS "lastInquiryDate",
  TO_CHAR(next_follow_up_date, 'YYYY-MM-DD') AS "nextFollowUpDate",
  last_contacted_at AS "lastContactedAt",
  notes, converted_member_id AS "convertedMemberId",
  created_at AS "createdAt", updated_at AS "updatedAt"
`;

// GET /api/inquiries/templates
router.get('/templates', async (req, res, next) => {
  try {
    const gymId = await resolveGymId(req);
    const merged = { ...DEFAULT_INQUIRY_TEMPLATES };

    if (gymId) {
      try {
        const resTpl = await db.query(
          `SELECT template_key AS "templateKey", title, body, updated_at AS "updatedAt"
           FROM inquiry_message_templates WHERE gym_id = $1`,
          [gymId]
        );
        for (const row of resTpl.rows) {
          if (merged[row.templateKey]) {
            merged[row.templateKey] = {
              templateKey: row.templateKey,
              title: row.title,
              body: row.body,
              updatedAt: row.updatedAt,
              isCustom: true
            };
          }
        }
      } catch (_e) {}
    }

    return ApiResponse.success(res, Object.values(merged), 'Inquiry WhatsApp templates retrieved');
  } catch (error) {
    next(error);
  }
});

// PUT /api/inquiries/templates/:key
router.put('/templates/:key', async (req, res, next) => {
  try {
    const gymId = await resolveGymId(req);
    const key = String(req.params.key || '').trim().toUpperCase();
    if (!DEFAULT_INQUIRY_TEMPLATES[key]) {
      return ApiResponse.error(res, 'Invalid template key', 400);
    }
    if (!gymId) {
      return ApiResponse.error(res, 'No gym assigned', 400);
    }

    const { title, body } = req.body || {};
    if (!body || !String(body).trim()) {
      return ApiResponse.error(res, 'Template message body is required', 400);
    }

    const finalTitle = (title && String(title).trim()) || DEFAULT_INQUIRY_TEMPLATES[key].title;
    const result = await db.query(
      `INSERT INTO inquiry_message_templates (gym_id, template_key, title, body)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (gym_id, template_key) DO UPDATE SET
         title = EXCLUDED.title,
         body = EXCLUDED.body,
         updated_at = CURRENT_TIMESTAMP
       RETURNING template_key AS "templateKey", title, body, updated_at AS "updatedAt"`,
      [gymId, key, finalTitle, String(body).trim()]
    );

    return ApiResponse.success(res, { ...result.rows[0], isCustom: true }, 'Template saved successfully');
  } catch (error) {
    next(error);
  }
});

// GET /api/inquiries
router.get('/', async (req, res, next) => {
  try {
    const gymId = await resolveGymId(req);
    if (!gymId) {
      return ApiResponse.success(res, { inquiries: [], summary: { total: 0, dueTodayOrOverdue: 0, repeatVisitors: 0, convertedCount: 0, conversionRate: 0 } }, 'No gym assigned');
    }

    const { search, status } = req.query;
    const result = await db.query(
      `SELECT ${INQUIRY_SELECT_FIELDS}
       FROM inquiries
       WHERE gym_id = $1
       ORDER BY
         CASE WHEN status NOT IN ('CONVERTED', 'LOST') AND next_follow_up_date IS NOT NULL AND next_follow_up_date <= CURRENT_DATE THEN 0 ELSE 1 END,
         last_inquiry_date DESC,
         created_at DESC`,
      [gymId]
    );

    const todayStr = new Date().toISOString().split('T')[0];
    const allRows = result.rows.map((r) => ({
      ...r,
      inquiryCount: parseInt(r.inquiryCount || 1, 10),
      isFollowUpDue: Boolean(
        r.nextFollowUpDate &&
        r.nextFollowUpDate <= todayStr &&
        !['CONVERTED', 'LOST'].includes(String(r.status).toUpperCase())
      )
    }));

    const total = allRows.length;
    const dueTodayOrOverdue = allRows.filter((r) => r.isFollowUpDue).length;
    const repeatVisitors = allRows.filter((r) => r.inquiryCount > 1).length;
    const convertedCount = allRows.filter((r) => r.status === 'CONVERTED').length;
    const conversionRate = total > 0 ? Math.round((convertedCount / total) * 100) : 0;

    let filtered = allRows;
    if (status && status !== 'ALL') {
      const target = String(status).toUpperCase();
      if (target === 'DUE_TODAY') {
        filtered = filtered.filter((r) => r.isFollowUpDue);
      } else {
        filtered = filtered.filter((r) => String(r.status).toUpperCase() === target);
      }
    }

    if (search && String(search).trim()) {
      const q = String(search).trim().toLowerCase();
      filtered = filtered.filter((r) =>
        (r.name && r.name.toLowerCase().includes(q)) ||
        (r.phone && r.phone.toLowerCase().includes(q)) ||
        (r.email && r.email.toLowerCase().includes(q)) ||
        (r.interestedPlanName && r.interestedPlanName.toLowerCase().includes(q)) ||
        (r.notes && r.notes.toLowerCase().includes(q))
      );
    }

    return ApiResponse.success(res, {
      inquiries: filtered,
      summary: { total, dueTodayOrOverdue, repeatVisitors, convertedCount, conversionRate }
    }, 'Inquiries retrieved successfully');
  } catch (error) {
    next(error);
  }
});

// POST /api/inquiries
router.post('/', async (req, res, next) => {
  let client = null;
  try {
    const gymId = await resolveGymId(req);
    if (!gymId) {
      return ApiResponse.error(res, 'No gym assigned to record inquiry', 400);
    }

    const {
      name,
      phone,
      email,
      source = 'Walk-in',
      fitnessGoal,
      interestedPlanId,
      interestedPlanName,
      status = 'NEW',
      inquiryDate,
      nextFollowUpDate,
      notes,
      allowRepeat = false
    } = req.body || {};

    if (!name || !String(name).trim()) {
      return ApiResponse.error(res, 'Prospect name is required', 400);
    }
    if (!phone || !String(phone).trim()) {
      return ApiResponse.error(res, 'Phone number is required', 400);
    }

    const cleanPhone = String(phone).replace(/\D/g, '');
    if (cleanPhone.length < 10) {
      return ApiResponse.error(res, 'Please provide a valid 10-digit mobile number', 400);
    }

    let normalizedEmail = null;
    if (email && String(email).trim()) {
      normalizedEmail = String(email).trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        return ApiResponse.error(res, 'Please provide a valid email address', 400);
      }
    }

    const todayStr = new Date().toISOString().split('T')[0];
    const effDate = inquiryDate ? String(inquiryDate).split('T')[0] : todayStr;
    const effStatus = normalizeStatus(status);
    const effFollowUp = nextFollowUpDate ? String(nextFollowUpDate).split('T')[0] : null;

    client = await getClient();
    await client.query('BEGIN');

    // Check existing inquiry with same phone under this gym
    const dupRes = await client.query(
      `SELECT ${INQUIRY_SELECT_FIELDS}
       FROM inquiries
       WHERE gym_id = $1
         AND (
           REGEXP_REPLACE(phone, '[^0-9]', '', 'g') = $2
           OR (LENGTH($2) = 10 AND REGEXP_REPLACE(phone, '[^0-9]', '', 'g') = '91' || $2)
           OR (LENGTH($2) >= 12 AND $2 LIKE '91%' AND REGEXP_REPLACE(phone, '[^0-9]', '', 'g') = SUBSTRING($2 FROM 3))
         )
       LIMIT 1`,
      [gymId, cleanPhone]
    );

    if (dupRes.rows.length > 0 && !allowRepeat) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        success: false,
        errorType: 'DUPLICATE_INQUIRY',
        message: 'An inquiry with this phone number already exists. Would you like to log a repeat inquiry for them?',
        existingInquiry: dupRes.rows[0]
      });
    }

    // Resolve plan ID if plan name provided
    let resolvedPlanId = interestedPlanId || null;
    let resolvedPlanName = interestedPlanName ? String(interestedPlanName).trim() : null;
    if (resolvedPlanName && !resolvedPlanId) {
      const pRes = await client.query(
        'SELECT id, name FROM membership_plans WHERE gym_id = $1 AND LOWER(name) = LOWER($2) LIMIT 1',
        [gymId, resolvedPlanName]
      );
      if (pRes.rows.length > 0) {
        resolvedPlanId = pRes.rows[0].id;
        resolvedPlanName = pRes.rows[0].name;
      }
    }

    if (dupRes.rows.length > 0 && allowRepeat) {
      const existing = dupRes.rows[0];
      const updRes = await client.query(
        `UPDATE inquiries
         SET full_name = COALESCE($1, full_name),
             email = COALESCE($2, email),
             source = COALESCE($3, source),
             fitness_goal = COALESCE($4, fitness_goal),
             interested_plan_id = COALESCE($5, interested_plan_id),
             interested_plan_name = COALESCE($6, interested_plan_name),
             status = $7,
             inquiry_count = inquiry_count + 1,
             last_inquiry_date = $8::date,
             next_follow_up_date = COALESCE($9::date, next_follow_up_date),
             notes = COALESCE($10, notes),
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $11 AND gym_id = $12
         RETURNING ${INQUIRY_SELECT_FIELDS}`,
        [
          String(name).trim(),
          normalizedEmail,
          source,
          fitnessGoal || null,
          resolvedPlanId,
          resolvedPlanName,
          effStatus,
          effDate,
          effFollowUp,
          notes || null,
          existing.id,
          gymId
        ]
      );

      await client.query(
        `INSERT INTO inquiry_logs (inquiry_id, gym_id, log_type, inquiry_date, status_at_time, source, interested_plan_name, notes)
         VALUES ($1, $2, 'REPEAT_INQUIRY', $3::date, $4, $5, $6, $7)`,
        [existing.id, gymId, effDate, effStatus, source, resolvedPlanName, notes || 'Repeat inquiry recorded']
      );

      await client.query('COMMIT');
      return ApiResponse.success(res, updRes.rows[0], 'Repeat inquiry logged and history preserved', 200);
    }

    const inquiryId = `inq_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const insRes = await client.query(
      `INSERT INTO inquiries (
        id, gym_id, full_name, phone, email, source, fitness_goal,
        interested_plan_id, interested_plan_name, status, inquiry_count,
        first_inquiry_date, last_inquiry_date, next_follow_up_date, notes
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 1, $11::date, $11::date, $12::date, $13)
      RETURNING ${INQUIRY_SELECT_FIELDS}`,
      [
        inquiryId,
        gymId,
        String(name).trim(),
        String(phone).trim(),
        normalizedEmail,
        source,
        fitnessGoal || null,
        resolvedPlanId,
        resolvedPlanName,
        effStatus,
        effDate,
        effFollowUp,
        notes || null
      ]
    );

    await client.query(
      `INSERT INTO inquiry_logs (inquiry_id, gym_id, log_type, inquiry_date, status_at_time, source, interested_plan_name, notes)
       VALUES ($1, $2, 'INITIAL_INQUIRY', $3::date, $4, $5, $6, $7)`,
      [inquiryId, gymId, effDate, effStatus, source, resolvedPlanName, notes || 'Initial inquiry recorded']
    );

    await client.query('COMMIT');
    return ApiResponse.success(res, insRes.rows[0], 'Inquiry recorded successfully', 201);
  } catch (error) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    next(error);
  } finally {
    if (client) client.release();
  }
});

// POST /api/inquiries/:id/repeat - Log repeat inquiry visit/call while preserving old dates
router.post('/:id/repeat', async (req, res, next) => {
  let client = null;
  try {
    const { id } = req.params;
    const gymId = await resolveGymId(req);
    const {
      source = 'Walk-in',
      interestedPlanName,
      status = 'FOLLOW_UP',
      inquiryDate,
      nextFollowUpDate,
      notes
    } = req.body || {};

    const todayStr = new Date().toISOString().split('T')[0];
    const effDate = inquiryDate ? String(inquiryDate).split('T')[0] : todayStr;
    const effStatus = normalizeStatus(status);
    const effFollowUp = nextFollowUpDate ? String(nextFollowUpDate).split('T')[0] : null;

    client = await getClient();
    await client.query('BEGIN');

    const check = await client.query('SELECT id, interested_plan_name FROM inquiries WHERE id = $1 AND gym_id = $2 LIMIT 1', [id, gymId]);
    if (check.rows.length === 0) {
      await client.query('ROLLBACK');
      return ApiResponse.error(res, 'Inquiry not found', 404);
    }

    let resolvedPlanId = null;
    let resolvedPlanName = interestedPlanName ? String(interestedPlanName).trim() : check.rows[0].interested_plan_name;
    if (resolvedPlanName) {
      const pRes = await client.query(
        'SELECT id, name FROM membership_plans WHERE gym_id = $1 AND LOWER(name) = LOWER($2) LIMIT 1',
        [gymId, resolvedPlanName]
      );
      if (pRes.rows.length > 0) {
        resolvedPlanId = pRes.rows[0].id;
        resolvedPlanName = pRes.rows[0].name;
      }
    }

    const updRes = await client.query(
      `UPDATE inquiries
       SET source = COALESCE($1, source),
           interested_plan_id = COALESCE($2, interested_plan_id),
           interested_plan_name = COALESCE($3, interested_plan_name),
           status = $4,
           inquiry_count = inquiry_count + 1,
           last_inquiry_date = $5::date,
           next_follow_up_date = $6::date,
           notes = COALESCE($7, notes),
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $8 AND gym_id = $9
       RETURNING ${INQUIRY_SELECT_FIELDS}`,
      [source, resolvedPlanId, resolvedPlanName, effStatus, effDate, effFollowUp, notes || null, id, gymId]
    );

    await client.query(
      `INSERT INTO inquiry_logs (inquiry_id, gym_id, log_type, inquiry_date, status_at_time, source, interested_plan_name, notes)
       VALUES ($1, $2, 'REPEAT_INQUIRY', $3::date, $4, $5, $6, $7)`,
      [id, gymId, effDate, effStatus, source, resolvedPlanName, notes || 'Repeat inquiry logged']
    );

    await client.query('COMMIT');
    return ApiResponse.success(res, updRes.rows[0], 'Repeat inquiry logged and history updated');
  } catch (error) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    next(error);
  } finally {
    if (client) client.release();
  }
});

// PUT /api/inquiries/:id - Update inquiry details or status
router.put('/:id', async (req, res, next) => {
  let client = null;
  try {
    const { id } = req.params;
    const gymId = await resolveGymId(req);
    const {
      name,
      phone,
      email,
      source,
      fitnessGoal,
      interestedPlanName,
      status,
      nextFollowUpDate,
      notes
    } = req.body || {};

    client = await getClient();
    await client.query('BEGIN');

    const prevRes = await client.query('SELECT * FROM inquiries WHERE id = $1 AND gym_id = $2 LIMIT 1', [id, gymId]);
    if (prevRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return ApiResponse.error(res, 'Inquiry not found', 404);
    }
    const prev = prevRes.rows[0];
    const newStatus = status ? normalizeStatus(status) : prev.status;

    const updRes = await client.query(
      `UPDATE inquiries
       SET full_name = COALESCE($1, full_name),
           phone = COALESCE($2, phone),
           email = COALESCE($3, email),
           source = COALESCE($4, source),
           fitness_goal = COALESCE($5, fitness_goal),
           interested_plan_name = COALESCE($6, interested_plan_name),
           status = $7,
           next_follow_up_date = $8::date,
           notes = COALESCE($9, notes),
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $10 AND gym_id = $11
       RETURNING ${INQUIRY_SELECT_FIELDS}`,
      [
        name ? String(name).trim() : null,
        phone ? String(phone).trim() : null,
        email !== undefined ? (email ? String(email).trim().toLowerCase() : null) : prev.email,
        source || null,
        fitnessGoal !== undefined ? fitnessGoal : prev.fitness_goal,
        interestedPlanName !== undefined ? interestedPlanName : prev.interested_plan_name,
        newStatus,
        nextFollowUpDate !== undefined ? (nextFollowUpDate || null) : prev.next_follow_up_date,
        notes !== undefined ? notes : null,
        id,
        gymId
      ]
    );

    if (newStatus !== prev.status) {
      await client.query(
        `INSERT INTO inquiry_logs (inquiry_id, gym_id, log_type, inquiry_date, status_at_time, source, interested_plan_name, notes)
         VALUES ($1, $2, 'STATUS_CHANGE', CURRENT_DATE, $3, $4, $5, $6)`,
        [id, gymId, newStatus, updRes.rows[0].source, updRes.rows[0].interestedPlanName, `Status changed from ${prev.status} to ${newStatus}`]
      );
    }

    await client.query('COMMIT');
    return ApiResponse.success(res, updRes.rows[0], 'Inquiry updated successfully');
  } catch (error) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    next(error);
  } finally {
    if (client) client.release();
  }
});

// GET /api/inquiries/:id/history
router.get('/:id/history', async (req, res, next) => {
  try {
    const { id } = req.params;
    const gymId = await resolveGymId(req);

    const inqRes = await db.query(
      `SELECT ${INQUIRY_SELECT_FIELDS} FROM inquiries WHERE id = $1 AND gym_id = $2 LIMIT 1`,
      [id, gymId]
    );
    if (inqRes.rows.length === 0) {
      return ApiResponse.error(res, 'Inquiry not found', 404);
    }

    const logsRes = await db.query(
      `SELECT id, inquiry_id AS "inquiryId", log_type AS "logType",
              TO_CHAR(inquiry_date, 'YYYY-MM-DD') AS "inquiryDate",
              status_at_time AS "statusAtTime", source,
              interested_plan_name AS "interestedPlanName",
              notes, created_at AS "createdAt"
       FROM inquiry_logs
       WHERE inquiry_id = $1 AND gym_id = $2
       ORDER BY inquiry_date DESC, created_at DESC`,
      [id, gymId]
    );

    return ApiResponse.success(res, {
      inquiry: inqRes.rows[0],
      logs: logsRes.rows
    }, 'Inquiry history retrieved');
  } catch (error) {
    next(error);
  }
});

// POST /api/inquiries/:id/log-whatsapp
router.post('/:id/log-whatsapp', async (req, res, next) => {
  try {
    const { id } = req.params;
    const gymId = await resolveGymId(req);
    const { templateKey = 'FOLLOW_UP', note } = req.body || {};

    const updRes = await db.query(
      `UPDATE inquiries
       SET last_contacted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
       WHERE id = $1 AND gym_id = $2
       RETURNING ${INQUIRY_SELECT_FIELDS}`,
      [id, gymId]
    );
    if (updRes.rows.length === 0) {
      return ApiResponse.error(res, 'Inquiry not found', 404);
    }

    await db.query(
      `INSERT INTO inquiry_logs (inquiry_id, gym_id, log_type, inquiry_date, status_at_time, source, interested_plan_name, notes)
       VALUES ($1, $2, 'WHATSAPP_SENT', CURRENT_DATE, $3, 'WhatsApp', $4, $5)`,
      [
        id,
        gymId,
        updRes.rows[0].status,
        updRes.rows[0].interestedPlanName,
        note || `WhatsApp message opened (${templateKey})`
      ]
    );

    return ApiResponse.success(res, updRes.rows[0], 'WhatsApp outreach logged');
  } catch (error) {
    next(error);
  }
});

// POST /api/inquiries/:id/convert - Link inquiry to newly created member
router.post('/:id/convert', async (req, res, next) => {
  try {
    const { id } = req.params;
    const gymId = await resolveGymId(req);
    const { memberId } = req.body || {};

    const updRes = await db.query(
      `UPDATE inquiries
       SET status = 'CONVERTED',
           converted_member_id = COALESCE($1, converted_member_id),
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $2 AND gym_id = $3
       RETURNING ${INQUIRY_SELECT_FIELDS}`,
      [memberId || null, id, gymId]
    );
    if (updRes.rows.length === 0) {
      return ApiResponse.error(res, 'Inquiry not found', 404);
    }

    await db.query(
      `INSERT INTO inquiry_logs (inquiry_id, gym_id, log_type, inquiry_date, status_at_time, source, interested_plan_name, notes)
       VALUES ($1, $2, 'CONVERTED', CURRENT_DATE, 'CONVERTED', $3, $4, $5)`,
      [
        id,
        gymId,
        updRes.rows[0].source,
        updRes.rows[0].interestedPlanName,
        memberId ? `Converted to Member ID #${memberId}` : 'Converted to Gym Member'
      ]
    );

    return ApiResponse.success(res, updRes.rows[0], 'Inquiry marked as converted');
  } catch (error) {
    next(error);
  }
});

// DELETE /api/inquiries/:id
router.delete('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const gymId = await resolveGymId(req);
    const delRes = await db.query(
      'DELETE FROM inquiries WHERE id = $1 AND gym_id = $2 RETURNING id, full_name AS name',
      [id, gymId]
    );
    if (delRes.rows.length === 0) {
      return ApiResponse.error(res, 'Inquiry not found', 404);
    }
    return ApiResponse.success(res, delRes.rows[0], `Inquiry for "${delRes.rows[0].name}" deleted`);
  } catch (error) {
    next(error);
  }
});

export default router;
