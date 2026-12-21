import { Router } from 'express';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import db, { getClient } from '../config/db.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { optionalAuthenticate, authenticate } from '../middlewares/auth.middleware.js';
import { authorize, enforceGymIsolation } from '../middlewares/rbac.middleware.js';
import { calculateMembershipEndDate } from '../utils/dateUtils.js';
import { sendMemberInvitationEmail, sendMemberRenewalEmail } from '../services/email.service.js';
import { generateMembershipReceiptPdf } from '../services/pdf.service.js';
import { uploadReceiptPdf, generateReceiptSignedUrls } from '../services/storage.service.js';
import { getFrontendUrl, getMemberFrontendUrl } from '../config/frontend.config.js';
import { ROLES } from '../constants/roles.constant.js';
import { formatDisplayReceiptNumber } from '../utils/receiptHelper.js';
import {
  parseCsvText,
  mapCsvRowToMember,
  validateMemberRecords,
  executeBulkMemberImport,
  generateSampleCsv
} from '../services/memberImport.service.js';
import {
  calculateEndDate,
  getNextCustomMemberId,
  getNextReceiptNumber,
  formatMemberResponse,
  computeEffectiveMemberStatus,
  syncExpiredStatusesForGym,
  normalizeIndianMobileNumber,
  recalculateMemberPaymentSummary,
  normalizeDateToYMD,
  syncMemberPaymentDate,
  syncMemberReceiptNumber,
  MEMBER_NUMERIC_ORDER_BY_SQL,
  MEMBER_FALLBACK_ORDER_BY_SQL
} from '../services/member.service.js';

const router = Router();

const csvUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }
}).single('file');

const handleCsvUpload = (req, res, next) => {
  csvUpload(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return ApiResponse.error(res, 'File size exceeds 10 MB limit', 400);
      }
      return ApiResponse.error(res, err.message || 'CSV file upload error', 400);
    }
    next();
  });
};

router.use(optionalAuthenticate, enforceGymIsolation);

// Prevent MEMBER tokens from accessing owner/admin member directory or write endpoints
router.use((req, res, next) => {
  if (req.user?.role === ROLES.MEMBER) {
    const p = req.path || '';
    if (p.startsWith('/me/') || /^\/[^/]+\/receipts$/.test(p)) {
      return next();
    }
    return ApiResponse.error(res, 'Forbidden: Member accounts can only access their own profile and receipts', 403);
  }
  return authorize(ROLES.SUPER_ADMIN, ROLES.PLATFORM_ADMIN, ROLES.GYM_OWNER)(req, res, next);
});

const resolveGymId = async (req) => {
  let gymId = req.gymId || req.user?.gymId || req.headers['x-gym-id'];
  if (!gymId) {
    try {
      const primaryGym = await db.query('SELECT id FROM gyms ORDER BY created_at ASC LIMIT 1');
      if (primaryGym.rows.length > 0) {
        gymId = primaryGym.rows[0].id;
      }
    } catch (_e) {
      // DB unconfigured
    }
  }
  return gymId;
};

// GET /api/members
router.get('/', async (req, res, next) => {
  try {
    const gymId = await resolveGymId(req);
    const { search, status } = req.query;

    await syncExpiredStatusesForGym(gymId);

    try {
      let queryText = `
        SELECT 
          m.id, m.custom_member_id AS "customMemberId", m.gym_id AS "gymId", m.full_name AS name, m.phone, m.email, 
          m.slug, m.current_plan_name AS plan, m.current_plan_id AS "planId",
          TO_CHAR(m.payment_date, 'YYYY-MM-DD') AS "paymentDate",
          TO_CHAR(m.join_date, 'YYYY-MM-DD') AS "joinDate", 
          TO_CHAR(m.first_join_date, 'YYYY-MM-DD') AS "firstJoinDate",
          TO_CHAR(m.expiry_date, 'YYYY-MM-DD') AS "expiryDate",
          m.duration_months AS "durationMonths",
          m.membership_type AS "membershipType",
          m.total_amount AS "totalAmount",
          m.paid_amount AS "paidAmount",
          m.balance_amount AS "balanceAmount",
          m.receipt_number AS "receiptNumber",
          m.status, m.total_visits AS visits,
          m.invitation_status AS "invitationStatus",
          m.invitation_sent_at AS "invitationSentAt",
          m.created_at AS "createdAt",
          COALESCE((SELECT COUNT(*) FROM member_subscriptions ms WHERE ms.member_id = m.id), 1) AS "planCount"
        FROM members m
        WHERE m.gym_id = $1
      `;
      const params = [gymId];

      if (search && search.trim()) {
        params.push(`%${search.trim()}%`);
        queryText += ` AND (m.full_name ILIKE $${params.length} OR m.phone ILIKE $${params.length} OR m.id ILIKE $${params.length} OR m.email ILIKE $${params.length} OR m.custom_member_id ILIKE $${params.length} OR m.receipt_number ILIKE $${params.length} OR m.slug ILIKE $${params.length})`;
      }

      queryText += ` ${MEMBER_NUMERIC_ORDER_BY_SQL}`;

      let result;
      try {
        result = await db.query(queryText, params);
      } catch (colErr) {
        // Fallback for unmigrated database
        console.warn('[Members Query] Falling back to standard columns:', colErr.message);
        let fallbackQuery = `
          SELECT 
            id, gym_id AS "gymId", full_name AS name, phone, email, 
            slug, current_plan_name AS plan, current_plan_id AS "planId",
            TO_CHAR(join_date, 'YYYY-MM-DD') AS "joinDate", 
            TO_CHAR(expiry_date, 'YYYY-MM-DD') AS "expiryDate",
            status, total_visits AS visits,
            invitation_status AS "invitationStatus",
            invitation_sent_at AS "invitationSentAt",
            created_at AS "createdAt"
          FROM members 
          WHERE gym_id = $1
        `;
        const fbParams = [gymId];
        if (search && search.trim()) {
          fbParams.push(`%${search.trim()}%`);
          fallbackQuery += ` AND (full_name ILIKE $${fbParams.length} OR phone ILIKE $${fbParams.length} OR id ILIKE $${fbParams.length} OR email ILIKE $${fbParams.length} OR slug ILIKE $${fbParams.length})`;
        }
        fallbackQuery += ` ${MEMBER_FALLBACK_ORDER_BY_SQL}`;
        result = await db.query(fallbackQuery, fbParams);
      }

      let formattedMembers = result.rows.map(formatMemberResponse);
      if (status && status !== 'ALL') {
        const targetStatus = status.toLowerCase();
        formattedMembers = formattedMembers.filter((m) => {
          const eff = String(m.status || '').toLowerCase();
          if (targetStatus === 'active') {
            return eff === 'active' || eff === 'expiring_soon';
          }
          return eff === targetStatus;
        });
      }
      return ApiResponse.success(res, formattedMembers, 'Members retrieved from database');
    } catch (err) {
      console.error('[Members Query Error]:', err.message);
      return ApiResponse.success(res, [], 'No members found');
    }
  } catch (error) {
    next(error);
  }
});

// POST /api/members
router.post('/', async (req, res, next) => {
  try {
    const gymId = await resolveGymId(req);
    const {
      customMemberId,
      name,
      phone,
      email,
      plan,
      paymentDate,
      joinDate,
      expiryDate,
      durationMonths,
      membershipType,
      totalAmount,
      paidAmount,
      balanceAmount,
      receiptNumber: manualReceiptNumber,
      status
    } = req.body || {};

    if (!name || !name.trim()) {
      return ApiResponse.error(res, 'Member full name is required', 400);
    }
    if (!phone || !phone.trim()) {
      return ApiResponse.error(res, 'Phone number is required', 400);
    }

    const cleanPhone = String(phone).replace(/\D/g, '');
    if (cleanPhone.length < 10) {
      return ApiResponse.error(res, 'Please provide a valid 10-digit mobile number', 400);
    }

    // Prevent duplicate phone number under the same gym context
    const phoneCheckSql = `
      SELECT id, custom_member_id AS "customMemberId", full_name AS "fullName", phone, email,
             current_plan_name AS plan, membership_type AS "membershipType",
             TO_CHAR(join_date, 'YYYY-MM-DD') AS "joinDate",
             TO_CHAR(expiry_date, 'YYYY-MM-DD') AS "expiryDate",
             duration_months AS "durationMonths",
             total_amount AS "totalAmount", paid_amount AS "paidAmount", balance_amount AS "balanceAmount",
             receipt_number AS "receiptNumber", status, invitation_status AS "invitationStatus"
      FROM members
      WHERE gym_id = $1
        AND (
          REGEXP_REPLACE(phone, '[^0-9]', '', 'g') = $2
          OR (LENGTH($2) = 10 AND REGEXP_REPLACE(phone, '[^0-9]', '', 'g') = '91' || $2)
          OR (LENGTH($2) >= 12 AND $2 LIKE '91%' AND REGEXP_REPLACE(phone, '[^0-9]', '', 'g') = SUBSTRING($2 FROM 3))
          OR phone = $3
        )
      LIMIT 1;
    `;
    const dupPhoneCheck = await db.query(phoneCheckSql, [gymId, cleanPhone, String(phone).trim()]);
    if (dupPhoneCheck.rows.length > 0) {
      const existing = dupPhoneCheck.rows[0];
      return res.status(409).json({
        success: false,
        errorType: 'DUPLICATE_PHONE',
        message: 'A member with this phone number already exists. You can renew or assign a new plan to this existing member instead.',
        existingMember: formatMemberResponse(existing)
      });
    }

    let normalizedEmail = null;
    if (email && String(email).trim()) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      normalizedEmail = String(email).trim().toLowerCase();
      if (!emailRegex.test(normalizedEmail)) {
        return ApiResponse.error(res, 'Please provide a valid email address', 400);
      }
    }

    if (!gymId) {
      return ApiResponse.error(res, 'No gym assigned to record member', 400);
    }

    // 1. Fetch Gym details
    const gymRes = await db.query(
      'SELECT id, name, slug, logo_url, address, city, state, postal_code, phone, email FROM gyms WHERE id = $1 LIMIT 1',
      [gymId]
    );
    if (gymRes.rows.length === 0) {
      return ApiResponse.error(res, 'Gym not found', 404);
    }
    const gym = gymRes.rows[0];
    const gymSlug = gym.slug || (gym.name ? gym.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') : gym.id);

    // 2. Prevent duplicate email under the same gym context (if email provided)
    if (normalizedEmail) {
      const dupCheck = await db.query(
        `SELECT id, custom_member_id AS "customMemberId", full_name AS "fullName", phone, email,
                current_plan_name AS plan, membership_type AS "membershipType",
                TO_CHAR(join_date, 'YYYY-MM-DD') AS "joinDate",
                TO_CHAR(expiry_date, 'YYYY-MM-DD') AS "expiryDate",
                duration_months AS "durationMonths",
                total_amount AS "totalAmount", paid_amount AS "paidAmount", balance_amount AS "balanceAmount",
                receipt_number AS "receiptNumber", status, invitation_status AS "invitationStatus"
         FROM members WHERE gym_id = $1 AND LOWER(email) = $2 LIMIT 1`,
        [gymId, normalizedEmail]
      );
      if (dupCheck.rows.length > 0) {
        return res.status(409).json({
          success: false,
          errorType: 'DUPLICATE_EMAIL',
          message: 'A member with this email address already exists. You can renew or assign a new plan to this existing member instead.',
          existingMember: formatMemberResponse(dupCheck.rows[0])
        });
      }
    }

    // 3. Resolve plan, duration, and amounts
    let planId = null;
    let planName = plan || membershipType || 'Gym + cardio';
    let durationDays = 30;
    let planPrice = 1200;

    const planQuery = await db.query(
      'SELECT id, name, duration_days, price FROM membership_plans WHERE gym_id = $1 AND (LOWER(name) = LOWER($2) OR id::text = $2) LIMIT 1',
      [gymId, planName]
    );

    if (planQuery.rows.length > 0) {
      planId = planQuery.rows[0].id;
      planName = planQuery.rows[0].name;
      durationDays = Number(planQuery.rows[0].duration_days) || 30;
      planPrice = planQuery.rows[0].price ? parseFloat(planQuery.rows[0].price) : 1200;
    }

    // Excel Alignment Fields Calculations
    const calcDurationMonths = parseInt(durationMonths, 10) || (durationDays >= 360 ? 12 : (durationDays >= 180 ? 6 : (durationDays >= 90 ? 3 : 1)));
    const memberJoinDate = joinDate ? String(joinDate).split('T')[0] : new Date().toISOString().split('T')[0];
    const memberPaymentDate = paymentDate ? String(paymentDate).split('T')[0] : memberJoinDate;
    const memberExpiryDate = expiryDate ? String(expiryDate).split('T')[0] : calculateEndDate(memberJoinDate, calcDurationMonths);
    const calcMembershipType = membershipType || planName || 'Gym + cardio';
    const calcTotalAmount = totalAmount !== undefined && totalAmount !== '' ? parseFloat(totalAmount) : planPrice;
    const calcPaidAmount = paidAmount !== undefined && paidAmount !== '' ? parseFloat(paidAmount) : calcTotalAmount;
    const calcBalanceAmount = balanceAmount !== undefined && balanceAmount !== '' ? parseFloat(balanceAmount) : Math.max(0, calcTotalAmount - calcPaidAmount);

    // Strictly numeric sequential Member ID and Receipt Number (incremented from previous ID)
    const numericId = (customMemberId && /^\d+$/.test(String(customMemberId).trim()))
      ? String(customMemberId).trim()
      : await getNextCustomMemberId(gymId);

    const memberId = numericId;
    const calcCustomId = numericId;
    const receiptNumber = (manualReceiptNumber && /^\d+$/.test(String(manualReceiptNumber).trim()))
      ? String(manualReceiptNumber).trim()
      : numericId;

    // 4. Generate URL-safe unique member slug
    const baseSlug = name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'member';
    const existingSlugs = await db.query(
      'SELECT slug FROM members WHERE gym_id = $1 AND (slug = $2 OR slug LIKE $3)',
      [gymId, baseSlug, `${baseSlug}-%`]
    );

    let memberSlug = baseSlug;
    if (existingSlugs.rows.length > 0) {
      const slugSet = new Set(existingSlugs.rows.map((r) => r.slug));
      let counter = 2;
      while (slugSet.has(`${baseSlug}-${counter}`)) {
        counter++;
      }
      memberSlug = `${baseSlug}-${counter}`;
    }

    // 5. Generate initial random password hash
    const initialPlaceholderPass = crypto.randomBytes(32).toString('hex');
    const placeholderHash = await bcrypt.hash(initialPlaceholderPass, 10);

    let createdMember;
    try {
      const insertSql = `
        INSERT INTO members (
          id, gym_id, full_name, phone, email, current_plan_id, current_plan_name,
          join_date, first_join_date, expiry_date, status, slug, password_hash, must_change_password,
          invitation_status, invitation_sent_at,
          custom_member_id, payment_date, duration_months, membership_type,
          total_amount, paid_amount, balance_amount, receipt_number
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8, $9, $10, $11, $12, true, 'pending', CURRENT_TIMESTAMP, $13, $14, $15, $16, $17, $18, $19, $20)
        RETURNING 
          id, custom_member_id AS "customMemberId", gym_id AS "gymId", full_name AS name, phone, email, slug,
          current_plan_name AS plan, current_plan_id AS "planId",
          TO_CHAR(payment_date, 'YYYY-MM-DD') AS "paymentDate",
          TO_CHAR(join_date, 'YYYY-MM-DD') AS "joinDate",
          TO_CHAR(first_join_date, 'YYYY-MM-DD') AS "firstJoinDate",
          TO_CHAR(expiry_date, 'YYYY-MM-DD') AS "expiryDate",
          duration_months AS "durationMonths",
          membership_type AS "membershipType",
          total_amount AS "totalAmount",
          paid_amount AS "paidAmount",
          balance_amount AS "balanceAmount",
          receipt_number AS "receiptNumber",
          status, total_visits AS visits,
          invitation_status AS "invitationStatus",
          invitation_sent_at AS "invitationSentAt";
      `;

      const result = await db.query(insertSql, [
        memberId,
        gymId,
        name.trim(),
        phone.trim(),
        normalizedEmail,
        planId,
        planName,
        memberJoinDate,
        memberExpiryDate,
        status || 'active',
        memberSlug,
        placeholderHash,
        calcCustomId,
        memberPaymentDate,
        calcDurationMonths,
        calcMembershipType,
        calcTotalAmount,
        calcPaidAmount,
        calcBalanceAmount,
        receiptNumber
      ]);
      createdMember = formatMemberResponse(result.rows[0]);
    } catch (insertErr) {
      console.warn('[Member Insert] Falling back to base insert columns:', insertErr.message);
      const fallbackSql = `
        INSERT INTO members (
          id, gym_id, full_name, phone, email, current_plan_id, current_plan_name,
          join_date, expiry_date, status, slug, password_hash, must_change_password,
          invitation_status, invitation_sent_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, true, 'pending', CURRENT_TIMESTAMP)
        RETURNING 
          id, gym_id AS "gymId", full_name AS name, phone, email, slug,
          current_plan_name AS plan, current_plan_id AS "planId",
          TO_CHAR(join_date, 'YYYY-MM-DD') AS "joinDate",
          TO_CHAR(expiry_date, 'YYYY-MM-DD') AS "expiryDate",
          status, total_visits AS visits,
          invitation_status AS "invitationStatus",
          invitation_sent_at AS "invitationSentAt";
      `;
      const fbResult = await db.query(fallbackSql, [
        memberId,
        gymId,
        name.trim(),
        phone.trim(),
        normalizedEmail,
        planId,
        planName,
        memberJoinDate,
        memberExpiryDate,
        status || 'active',
        memberSlug,
        placeholderHash
      ]);
      createdMember = formatMemberResponse({
        ...fbResult.rows[0],
        customMemberId: calcCustomId,
        paymentDate: memberPaymentDate,
        durationMonths: calcDurationMonths,
        membershipType: calcMembershipType,
        totalAmount: calcTotalAmount,
        paidAmount: calcPaidAmount,
        balanceAmount: calcBalanceAmount,
        receiptNumber
      });
    }

    // 5b. Record initial subscription history entry
    const computedPaymentMode = calcPaidAmount > 0 ? (req.body.mode || req.body.paymentMode || 'Cash') : 'UNPAID';
    const todayStr = new Date().toISOString().split('T')[0];
    const initialSubStatus = memberExpiryDate < todayStr ? 'EXPIRED' : 'ACTIVE';
    let subscriptionId = null;

    try {
      const subRes = await db.query(
        `INSERT INTO member_subscriptions (
          member_id, plan_id, gym_id, plan_name, membership_type, duration_months,
          payment_date, start_date, end_date, total_amount, amount_paid, balance_amount,
          payment_mode, receipt_number, action_type, status
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 'NEW', $15)
        RETURNING id`,
        [
          createdMember.id,
          planId,
          gymId,
          planName,
          calcMembershipType,
          calcDurationMonths,
          memberPaymentDate,
          memberJoinDate,
          memberExpiryDate,
          calcTotalAmount,
          calcPaidAmount,
          calcBalanceAmount,
          computedPaymentMode,
          receiptNumber,
          initialSubStatus
        ]
      );
      subscriptionId = subRes.rows[0]?.id || null;
    } catch (subErr) {
      // Fallback for unmigrated member_subscriptions table
      try {
        if (planId) {
          const fbSub = await db.query(
            `INSERT INTO member_subscriptions (member_id, plan_id, gym_id, start_date, end_date, amount_paid, status)
             VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
            [createdMember.id, planId, gymId, memberJoinDate, memberExpiryDate, calcPaidAmount, initialSubStatus]
          );
          subscriptionId = fbSub.rows[0]?.id || null;
        }
      } catch (_fbSubErr) {
        console.warn('[Member Subscription Insert Notice]:', subErr.message);
      }
    }

    // 6. Generate official PDF Membership Receipt & Registration Acknowledgement
    let pdfBuffer = null;
    let receiptRecord = null;
    let recordedPaymentId = null;

    const isPaid = calcPaidAmount >= calcTotalAmount && calcPaidAmount > 0;
    const isPartial = calcPaidAmount > 0 && calcPaidAmount < calcTotalAmount;
    const computedPaymentStatus = isPaid ? 'PAID' : (isPartial ? 'PARTIAL' : 'PAYMENT_PENDING');
    const computedReceiptType = calcPaidAmount > 0 ? 'PAYMENT_RECEIPT' : 'REGISTRATION_ACKNOWLEDGEMENT';
    const computedPaymentRef = calcPaidAmount > 0 ? `REG-${receiptNumber}` : 'PENDING_CONFIRMATION';

    // Record in payments table first so receipt can link payment_id
    if (calcPaidAmount > 0) {
      try {
        recordedPaymentId = crypto.randomUUID();
        await db.query(
          `INSERT INTO payments (id, gym_id, member_id, member_name, amount, mode, plan_name, status, notes, date)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [
            recordedPaymentId,
            gymId,
            createdMember.id,
            createdMember.name,
            calcPaidAmount,
            computedPaymentMode,
            planName,
            'paid',
            `Registration payment (Receipt #${receiptNumber})`,
            memberPaymentDate
          ]
        );
      } catch (payErr) {
        recordedPaymentId = null;
        console.warn('[Member Registration Payment Record Notice]:', payErr.message);
      }
    }

    try {
      pdfBuffer = await generateMembershipReceiptPdf({
        gym: {
          name: gym.name,
          address: gym.address,
          city: gym.city,
          state: gym.state,
          postal_code: gym.postal_code,
          phone: gym.phone,
          email: gym.email,
          logo_url: gym.logo_url
        },
        member: {
          id: createdMember.id,
          name: createdMember.name,
          email: createdMember.email,
          phone: createdMember.phone,
          slug: createdMember.slug
        },
        plan: {
          name: planName,
          durationDays,
          durationLabel: `${durationDays} Days`,
          price: planPrice
        },
        receipt: {
          receiptNumber,
          issuedDate: memberPaymentDate,
          joinDate: memberJoinDate,
          expiryDate: memberExpiryDate,
          amount: calcPaidAmount > 0 ? calcPaidAmount : planPrice,
          paymentStatus: computedPaymentStatus,
          receiptType: computedReceiptType,
          paymentReference: computedPaymentRef,
          paymentMode: computedPaymentMode
        }
      });

      // Upload to private Supabase Storage & local backup
      const uploadResult = await uploadReceiptPdf({
        gymId,
        memberId: createdMember.id,
        receiptNumber,
        pdfBuffer
      });

      // Insert record into membership_receipts (linked to subscription & payment)
      try {
        const receiptInsertSql = `
          INSERT INTO membership_receipts (
            receipt_number, gym_id, member_id, membership_subscription_id, payment_id,
            plan_name, amount, payment_status, receipt_type, storage_path,
            issued_date, join_date, expiry_date, payment_reference, payment_mode
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
          RETURNING id, receipt_number AS "receiptNumber", amount, payment_status AS "paymentStatus", receipt_type AS "receiptType";
        `;
        const receiptRes = await db.query(receiptInsertSql, [
          receiptNumber,
          gymId,
          createdMember.id,
          subscriptionId,
          recordedPaymentId,
          planName,
          calcPaidAmount > 0 ? calcPaidAmount : planPrice,
          computedPaymentStatus,
          computedReceiptType,
          uploadResult.storagePath,
          memberPaymentDate,
          memberJoinDate,
          memberExpiryDate,
          computedPaymentRef,
          computedPaymentMode
        ]);
        receiptRecord = receiptRes.rows[0];
      } catch (_rcpColErr) {
        const fbReceiptSql = `
          INSERT INTO membership_receipts (
            receipt_number, gym_id, member_id, membership_subscription_id, payment_id,
            plan_name, amount, payment_status, receipt_type, storage_path,
            issued_date, payment_reference, payment_mode
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
          RETURNING id, receipt_number AS "receiptNumber", amount, payment_status AS "paymentStatus", receipt_type AS "receiptType";
        `;
        const fbReceiptRes = await db.query(fbReceiptSql, [
          receiptNumber,
          gymId,
          createdMember.id,
          subscriptionId,
          recordedPaymentId,
          planName,
          calcPaidAmount > 0 ? calcPaidAmount : planPrice,
          computedPaymentStatus,
          computedReceiptType,
          uploadResult.storagePath,
          memberPaymentDate,
          computedPaymentRef,
          computedPaymentMode
        ]);
        receiptRecord = fbReceiptRes.rows[0];
      }
    } catch (pdfErr) {
      console.error('[Receipt PDF Generation/Storage Error]:', pdfErr.message);
    }

    // 7. Generate secure single-use account activation / password setup token
    const rawActivationToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawActivationToken).digest('hex');
    const tokenExpiry = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

    await db.query(
      'INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
      [createdMember.id, tokenHash, tokenExpiry]
    );

    // 8. Construct dynamic URLs using FRONTEND_URL or MEMBER_FRONTEND_URL
    const frontendUrl = getMemberFrontendUrl();
    const loginUrl = `${frontendUrl}/gym/${gymSlug}/${memberSlug}/login`;
    const activationUrl = `${frontendUrl}/gym/${gymSlug}/${memberSlug}/setup-password?token=${rawActivationToken}`;

    // 9. Send transactional invitation email via Brevo with PDF Receipt Attachment if email provided
    let emailStatus = normalizedEmail ? 'pending' : 'not_provided';
    let emailError = null;

    if (normalizedEmail) {
      try {
        const emailResult = await sendMemberInvitationEmail({
          to: normalizedEmail,
          gymName: gym.name,
          gymLogoUrl: gym.logo_url,
          memberName: createdMember.name,
          idNo: createdMember.customMemberId || createdMember.id || receiptNumber,
          planName,
          durationMonths: createdMember.durationMonths || 1,
          startDate: createdMember.joinDate,
          expiryDate: createdMember.expiryDate,
          totalAmount: createdMember.totalAmount,
          paidAmount: createdMember.paidAmount,
          balanceAmount: createdMember.balanceAmount,
          loginUrl,
          activationUrl,
          expiryDays: 7,
          receiptPdfBuffer: pdfBuffer,
          receiptNumber
        });

        if (emailResult.success) {
          emailStatus = 'sent';
          await db.query("UPDATE members SET invitation_status = 'sent', invitation_sent_at = CURRENT_TIMESTAMP WHERE id = $1", [createdMember.id]);
          createdMember.invitationStatus = 'sent';
          console.log(`[Member Creation Email Success] Welcome email dispatched to <${normalizedEmail}> for member "${createdMember.name}" (ID: ${createdMember.id}, MessageId: ${emailResult.messageId || 'sent'})`);
        } else {
          emailStatus = 'failed';
          emailError = emailResult.error || emailResult.message || 'Brevo delivery unconfigured';
          await db.query("UPDATE members SET invitation_status = 'failed' WHERE id = $1", [createdMember.id]);
          createdMember.invitationStatus = 'failed';
          console.warn(`[Member Creation Email Notice] Welcome email for member "${createdMember.name}" (<${normalizedEmail}>) could not be dispatched: ${emailError}`);
        }
      } catch (err) {
        console.error(`[Member Creation Email Exception] Error dispatching email to <${normalizedEmail}>:`, err.message);
        emailStatus = 'failed';
        emailError = err.message;
        await db.query("UPDATE members SET invitation_status = 'failed' WHERE id = $1", [createdMember.id]);
        createdMember.invitationStatus = 'failed';
      }
    } else {
      console.log(`[Member Creation Notice] Member "${createdMember.name}" (ID: ${createdMember.id}) registered without email; skipping email invitation.`);
    }

    return ApiResponse.success(res, {
      ...createdMember,
      gymName: gym.name,
      receipt: receiptRecord,
      loginUrl,
      activationUrl,
      emailStatus,
      emailError
    }, normalizedEmail
      ? (emailStatus === 'sent'
        ? `Member registered, official receipt generated, and invitation email sent to ${normalizedEmail}!`
        : `Member registered and receipt generated! Email delivery notice: ${emailError || 'Pending dispatch'}. You can resend the invitation at any time.`)
      : 'Member registered and official receipt generated successfully!',
      201
    );
  } catch (error) {
    next(error);
  }
});

// GET /api/members/sample-csv - Download template CSV
router.get('/sample-csv', (req, res) => {
  const csvData = generateSampleCsv();
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="members_sample_template.csv"');
  return res.status(200).send(csvData);
});

// POST /api/members/import-preview - Parse and validate CSV data before import
router.post('/import-preview', handleCsvUpload, async (req, res, next) => {
  try {
    const gymId = await resolveGymId(req);

    let csvContent = '';
    if (req.file && req.file.buffer) {
      csvContent = req.file.buffer.toString('utf-8');
    } else if (req.body && req.body.csvText) {
      csvContent = req.body.csvText;
    } else {
      return ApiResponse.error(res, 'No CSV file or CSV text provided.', 400);
    }

    const parsedRows = parseCsvText(csvContent);
    if (!parsedRows || parsedRows.length === 0) {
      return ApiResponse.error(res, 'CSV file is empty or does not contain valid data rows.', 400);
    }

    const mapped = parsedRows.map((row, idx) => mapCsvRowToMember(row, idx));
    const validationResult = await validateMemberRecords(gymId, mapped);

    return ApiResponse.success(res, validationResult, 'CSV parsed and validated successfully.');
  } catch (error) {
    next(error);
  }
});

// POST /api/members/bulk-import - Perform bulk member import
router.post('/bulk-import', handleCsvUpload, async (req, res, next) => {
  try {
    const gymId = await resolveGymId(req);

    let membersToImport = [];

    // Support both pre-validated JSON records and raw CSV upload
    if (Array.isArray(req.body?.members) && req.body.members.length > 0) {
      membersToImport = req.body.members;
    } else {
      let csvContent = '';
      if (req.file && req.file.buffer) {
        csvContent = req.file.buffer.toString('utf-8');
      } else if (req.body && req.body.csvText) {
        csvContent = req.body.csvText;
      }

      if (!csvContent) {
        return ApiResponse.error(res, 'No member records or CSV file provided for import.', 400);
      }

      const parsedRows = parseCsvText(csvContent);
      if (!parsedRows || parsedRows.length === 0) {
        return ApiResponse.error(res, 'CSV file contains no records to import.', 400);
      }

      const mapped = parsedRows.map((row, idx) => mapCsvRowToMember(row, idx));
      const validation = await validateMemberRecords(gymId, mapped);
      membersToImport = validation.validRecords;
    }

    if (membersToImport.length === 0) {
      return ApiResponse.error(res, 'No valid member records found to import.', 400);
    }

    const importResult = await executeBulkMemberImport(gymId, membersToImport);

    return ApiResponse.success(
      res,
      importResult,
      `Bulk import completed: ${importResult.importedCount} members imported successfully.`
    );
  } catch (error) {
    next(error);
  }
});

// GET /api/members/me/profile - Authenticated Member live profile & stats
router.get('/me/profile', authenticate, async (req, res, next) => {
  try {
    const memberId = req.user?.memberId || req.user?.id;
    if (!memberId) {
      return ApiResponse.error(res, 'Member identity not found in token', 401);
    }

    const resMember = await db.query(
      `SELECT 
        m.id, m.custom_member_id AS "customMemberId", m.gym_id AS "gymId",
        m.full_name AS name, m.phone, m.email, m.slug,
        m.current_plan_name AS plan, m.current_plan_id AS "planId",
        TO_CHAR(m.payment_date, 'YYYY-MM-DD') AS "paymentDate",
        TO_CHAR(m.join_date, 'YYYY-MM-DD') AS "joinDate",
        TO_CHAR(m.first_join_date, 'YYYY-MM-DD') AS "firstJoinDate",
        TO_CHAR(m.expiry_date, 'YYYY-MM-DD') AS "expiryDate",
        m.duration_months AS "durationMonths",
        m.membership_type AS "membershipType",
        m.total_amount AS "totalAmount",
        m.paid_amount AS "paidAmount",
        m.balance_amount AS "balanceAmount",
        m.receipt_number AS "receiptNumber",
        m.status, m.total_visits AS visits,
        m.invitation_status AS "invitationStatus",
        g.name AS "gymName", g.slug AS "gymSlug",
        (SELECT COUNT(*) FROM attendance a WHERE a.member_id = m.id AND a.date >= DATE_TRUNC('month', CURRENT_DATE)) AS "visitsThisMonth"
       FROM members m
       LEFT JOIN gyms g ON g.id = m.gym_id
       WHERE m.id = $1
       LIMIT 1`,
      [memberId]
    );

    if (resMember.rows.length === 0) {
      return ApiResponse.error(res, 'Member profile not found', 404);
    }

    const row = resMember.rows[0];
    const formatted = formatMemberResponse(row);

    return ApiResponse.success(res, {
      ...formatted,
      gymName: row.gymName,
      gymSlug: row.gymSlug,
      visitsThisMonth: parseInt(row.visitsThisMonth || '0', 10)
    }, 'Member profile retrieved successfully');
  } catch (error) {
    next(error);
  }
});

// PUT /api/members/me/profile - Authenticated Member updates own contact info
router.put('/me/profile', authenticate, async (req, res, next) => {
  try {
    const memberId = req.user?.memberId || req.user?.id;
    if (!memberId) {
      return ApiResponse.error(res, 'Member identity not found in token', 401);
    }

    const { fullName, phone, email } = req.body || {};
    if (!fullName || !String(fullName).trim()) {
      return ApiResponse.error(res, 'Full name is required', 400);
    }

    const cleanPhone = phone ? String(phone).trim() : null;
    const cleanEmail = email ? String(email).trim().toLowerCase() : null;

    const updRes = await db.query(
      `UPDATE members
       SET full_name = $1,
           phone = COALESCE($2, phone),
           email = COALESCE($3, email),
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $4
       RETURNING id, full_name AS "fullName", phone, email`,
      [String(fullName).trim(), cleanPhone, cleanEmail, memberId]
    );

    if (updRes.rows.length === 0) {
      return ApiResponse.error(res, 'Member profile not found', 404);
    }

    return ApiResponse.success(res, updRes.rows[0], 'Profile updated successfully');
  } catch (error) {
    next(error);
  }
});

// POST /api/members/me/change-password - Authenticated Member updates own password
router.post('/me/change-password', authenticate, async (req, res, next) => {
  try {
    const memberId = req.user?.memberId || req.user?.id;
    if (!memberId) {
      return ApiResponse.error(res, 'Member identity not found in token', 401);
    }

    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword) {
      return ApiResponse.error(res, 'Current password and new password are required', 400);
    }
    if (String(newPassword).length < 6) {
      return ApiResponse.error(res, 'New password must be at least 6 characters long', 400);
    }

    const memRes = await db.query('SELECT id, password_hash FROM members WHERE id = $1 LIMIT 1', [memberId]);
    if (memRes.rows.length === 0) {
      return ApiResponse.error(res, 'Member account not found', 404);
    }

    const row = memRes.rows[0];
    if (row.password_hash) {
      const isMatch = await bcrypt.compare(currentPassword, row.password_hash).catch(() => false);
      if (!isMatch) {
        return ApiResponse.error(res, 'Current password is incorrect', 401);
      }
    }

    const newHash = await bcrypt.hash(newPassword, 10);
    await db.query('UPDATE members SET password_hash = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2', [newHash, memberId]);

    return ApiResponse.success(res, { updated: true }, 'Password updated successfully!');
  } catch (error) {
    next(error);
  }
});

// GET /api/members/:id/history - Full subscription & plan history for a member
router.get('/:id/history', async (req, res, next) => {
  try {
    const { id } = req.params;
    const gymId = await resolveGymId(req);

    let memberSql = `
      SELECT m.id, m.gym_id, m.custom_member_id AS "customMemberId", m.full_name AS name,
             m.phone, m.email, m.current_plan_name AS plan, m.membership_type AS "membershipType",
             TO_CHAR(m.join_date, 'YYYY-MM-DD') AS "joinDate",
             TO_CHAR(m.first_join_date, 'YYYY-MM-DD') AS "firstJoinDate",
             TO_CHAR(m.expiry_date, 'YYYY-MM-DD') AS "expiryDate",
             m.total_amount AS "totalAmount", m.paid_amount AS "paidAmount", m.balance_amount AS "balanceAmount",
             m.receipt_number AS "receiptNumber", m.status, m.total_visits AS visits, m.created_at AS "createdAt"
      FROM members m
      WHERE m.id = $1
    `;
    const memParams = [id];
    if (gymId) {
      memberSql += ' AND m.gym_id = $2';
      memParams.push(gymId);
    }
    memberSql += ' LIMIT 1';

    const memRes = await db.query(memberSql, memParams);
    if (memRes.rows.length === 0) {
      return ApiResponse.error(res, 'Member not found', 404);
    }

    const member = memRes.rows[0];

    if (req.user) {
      const userRole = req.user.role;
      const isSuperAdmin = userRole === ROLES.SUPER_ADMIN || userRole === ROLES.PLATFORM_ADMIN || userRole === 'super_admin';
      if (!isSuperAdmin) {
        if (userRole === ROLES.GYM_OWNER && req.user.gymId && String(req.user.gymId) !== String(member.gym_id)) {
          return ApiResponse.error(res, 'Forbidden: Cannot access history for another gym', 403);
        }
        if (userRole === ROLES.MEMBER && String(req.user.memberId) !== String(member.id) && String(req.user.id) !== String(member.id)) {
          return ApiResponse.error(res, 'Forbidden: You can only view your own plan history', 403);
        }
      }
    }

    await syncExpiredStatusesForGym(member.gym_id);

    const subRes = await db.query(
      `SELECT 
        s.id,
        s.member_id AS "memberId",
        s.plan_id AS "planId",
        COALESCE(s.plan_name, mp.name, s.membership_type, 'Standard Plan') AS "planName",
        COALESCE(s.membership_type, s.plan_name, mp.name, 'Gym + Cardio') AS "membershipType",
        COALESCE(s.duration_months, 1) AS "durationMonths",
        TO_CHAR(COALESCE(s.payment_date, s.start_date), 'YYYY-MM-DD') AS "paymentDate",
        TO_CHAR(s.start_date, 'YYYY-MM-DD') AS "startDate",
        TO_CHAR(s.end_date, 'YYYY-MM-DD') AS "endDate",
        COALESCE(s.total_amount, s.amount_paid, 0) AS "totalAmount",
        COALESCE(s.amount_paid, 0) AS "paidAmount",
        COALESCE(s.balance_amount, 0) AS "balanceAmount",
        COALESCE(s.payment_mode, r.payment_mode, 'Cash') AS "paymentMode",
        COALESCE(s.receipt_number, r.receipt_number) AS "receiptNumber",
        COALESCE(s.action_type, 'NEW') AS "actionType",
        s.notes,
        s.status,
        s.created_at AS "createdAt",
        r.id AS "receiptId",
        r.payment_status AS "receiptPaymentStatus"
       FROM member_subscriptions s
       LEFT JOIN membership_plans mp ON mp.id = s.plan_id
       LEFT JOIN LATERAL (
         SELECT id, receipt_number, payment_mode, payment_status
         FROM membership_receipts mr
         WHERE mr.membership_subscription_id = s.id
            OR (mr.member_id = s.member_id AND mr.receipt_number = s.receipt_number)
         ORDER BY mr.created_at DESC
         LIMIT 1
       ) r ON true
       WHERE s.member_id = $1
       ORDER BY s.start_date DESC, s.created_at DESC`,
      [member.id]
    );

    const subscriptions = subRes.rows.map((row) => ({
      ...row,
      totalAmount: parseFloat(row.totalAmount || 0),
      paidAmount: parseFloat(row.paidAmount || 0),
      balanceAmount: parseFloat(row.balanceAmount || 0),
      durationMonths: parseInt(row.durationMonths || 1, 10)
    }));

    const lifetimePaid = subscriptions.reduce((sum, s) => sum + s.paidAmount, 0);
    const totalOutstandingBalance = subscriptions.reduce((sum, s) => sum + s.balanceAmount, 0);
    const memberSince = member.firstJoinDate || (subscriptions.length > 0 ? subscriptions[subscriptions.length - 1].startDate : member.joinDate);

    return ApiResponse.success(res, {
      member: formatMemberResponse(member),
      summary: {
        memberSince,
        totalPlans: subscriptions.length,
        lifetimePaid,
        totalOutstandingBalance,
        totalVisits: parseInt(member.visits || 0, 10)
      },
      subscriptions
    }, 'Member subscription history retrieved successfully');
  } catch (error) {
    next(error);
  }
});

// POST /api/members/:id/renew - Assign a new plan / renew existing member without creating duplicate user
router.post('/:id/renew', async (req, res, next) => {
  let client = null;
  try {
    const { id } = req.params;
    const gymId = await resolveGymId(req);

    if (!gymId) {
      return ApiResponse.error(res, 'No gym assigned to renew member', 400);
    }

    const {
      plan,
      membershipType,
      durationMonths,
      paymentDate,
      startDate,
      joinDate,
      expiryDate,
      totalAmount,
      paidAmount,
      balanceAmount,
      receiptNumber: manualReceiptNumber,
      mode,
      paymentMode,
      notes,
      sendEmail = true,
      name,
      email,
      phone
    } = req.body || {};

    client = await getClient();
    await client.query('BEGIN');

    // 1. Fetch & lock existing member
    const memRes = await client.query(
      `SELECT m.*, g.name AS "gymName", g.slug AS "gymSlug", g.logo_url AS "gymLogoUrl",
              g.address AS "gymAddress", g.city AS "gymCity", g.state AS "gymState",
              g.postal_code AS "gymPostalCode", g.phone AS "gymPhone", g.email AS "gymEmail"
       FROM members m
       JOIN gyms g ON g.id = m.gym_id
       WHERE m.id = $1 AND m.gym_id = $2
       FOR UPDATE OF m`,
      [id, gymId]
    );

    if (memRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return ApiResponse.error(res, 'Member not found in this gym', 404);
    }

    const existing = memRes.rows[0];

    // Optional contact updates if provided (preserving identity and never overwriting with empty values)
    let updatedName = (name && String(name).trim()) ? String(name).trim() : existing.full_name;
    let updatedPhone = existing.phone;
    if (phone !== undefined && phone !== null) {
      const trimmedPhone = String(phone).trim();
      if (trimmedPhone && trimmedPhone.toUpperCase() !== 'N/A' && !/^0+$/.test(trimmedPhone.replace(/\D/g, ''))) {
        const phoneValidation = normalizeIndianMobileNumber(trimmedPhone);
        if (!phoneValidation.valid) {
          await client.query('ROLLBACK');
          return ApiResponse.error(res, phoneValidation.error, 400);
        }
        const canonicalPhone = phoneValidation.phone10;
        const dupPhoneRes = await client.query(
          `SELECT id, custom_member_id AS "customMemberId", full_name AS "fullName"
           FROM members
           WHERE gym_id = $1 AND id != $2
             AND (
               REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g') = $3
               OR REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g') = '91' || $3
             )
           LIMIT 1`,
          [gymId, existing.id, canonicalPhone]
        );
        if (dupPhoneRes.rows.length > 0) {
          const dup = dupPhoneRes.rows[0];
          await client.query('ROLLBACK');
          return res.status(409).json({
            success: false,
            errorType: 'DUPLICATE_PHONE',
            message: `WhatsApp number is already registered to ${dup.fullName} (ID: #${dup.customMemberId || dup.id}).`
          });
        }
        updatedPhone = canonicalPhone;
      }
    }

    let updatedEmail = existing.email;
    if (email !== undefined && email !== null) {
      const trimmedEmail = String(email).trim().toLowerCase();
      if (trimmedEmail) {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(trimmedEmail)) {
          await client.query('ROLLBACK');
          return ApiResponse.error(res, 'Please provide a valid email address', 400);
        }
        const dupEmailRes = await client.query(
          `SELECT id, custom_member_id AS "customMemberId", full_name AS "fullName"
           FROM members
           WHERE gym_id = $1 AND id != $2 AND LOWER(email) = $3
           LIMIT 1`,
          [gymId, existing.id, trimmedEmail]
        );
        if (dupEmailRes.rows.length > 0) {
          const dup = dupEmailRes.rows[0];
          await client.query('ROLLBACK');
          return res.status(409).json({
            success: false,
            errorType: 'DUPLICATE_EMAIL',
            message: `Email address is already registered to ${dup.fullName} (ID: #${dup.customMemberId || dup.id}).`
          });
        }
        updatedEmail = trimmedEmail;
      }
    }

    // 2. Resolve plan details
    let planId = null;
    let planName = plan || membershipType || existing.current_plan_name || 'Gym + cardio';
    let durationDays = 30;
    let planPrice = 1200;

    const planQuery = await client.query(
      'SELECT id, name, duration_days, price FROM membership_plans WHERE gym_id = $1 AND (LOWER(name) = LOWER($2) OR id::text = $2) LIMIT 1',
      [gymId, planName]
    );

    if (planQuery.rows.length > 0) {
      planId = planQuery.rows[0].id;
      planName = planQuery.rows[0].name;
      durationDays = Number(planQuery.rows[0].duration_days) || 30;
      planPrice = planQuery.rows[0].price ? parseFloat(planQuery.rows[0].price) : 1200;
    }

    const calcDurationMonths = parseInt(durationMonths, 10) || (durationDays >= 360 ? 12 : (durationDays >= 180 ? 6 : (durationDays >= 90 ? 3 : 1)));
    const todayStr = new Date().toISOString().split('T')[0];
    const newStartDate = (startDate || joinDate) ? String(startDate || joinDate).split('T')[0] : todayStr;
    const newPaymentDate = paymentDate ? String(paymentDate).split('T')[0] : todayStr;
    const newExpiryDate = expiryDate ? String(expiryDate).split('T')[0] : calculateEndDate(newStartDate, calcDurationMonths);
    const calcMembershipType = membershipType || planName || 'Gym + cardio';
    const calcTotalAmount = totalAmount !== undefined && totalAmount !== '' ? parseFloat(totalAmount) : planPrice;
    const calcPaidAmount = paidAmount !== undefined && paidAmount !== '' ? parseFloat(paidAmount) : calcTotalAmount;
    const calcBalanceAmount = balanceAmount !== undefined && balanceAmount !== '' ? parseFloat(balanceAmount) : Math.max(0, calcTotalAmount - calcPaidAmount);
    const computedPaymentMode = calcPaidAmount > 0 ? (mode || paymentMode || 'Cash') : 'UNPAID';

    // 3. Idempotency guard against accidental double-clicks within 15 seconds
    const dupCheck = await client.query(
      `SELECT id FROM member_subscriptions
       WHERE member_id = $1 AND plan_name = $2 AND start_date = $3::date AND end_date = $4::date
         AND amount_paid = $5 AND created_at > NOW() - INTERVAL '15 seconds'
       LIMIT 1`,
      [existing.id, planName, newStartDate, newExpiryDate, calcPaidAmount]
    );
    if (dupCheck.rows.length > 0) {
      await client.query('ROLLBACK');
      return ApiResponse.error(res, 'This renewal was just recorded a moment ago. Please refresh to see the updated plan.', 409);
    }

    // 4. Close out previous ACTIVE subscriptions for this member
    await client.query(
      `UPDATE member_subscriptions
       SET status = CASE WHEN end_date < CURRENT_DATE THEN 'EXPIRED' ELSE 'SUPERSEDED' END,
           updated_at = CURRENT_TIMESTAMP
       WHERE member_id = $1 AND UPPER(COALESCE(status, 'ACTIVE')) = 'ACTIVE'`,
      [existing.id]
    );

    // 5. Use manually entered receipt number (with uniqueness check) or auto-generate if omitted
    let receiptNumber;
    if (manualReceiptNumber !== undefined) {
      const cleanManualReceipt = manualReceiptNumber !== null ? String(manualReceiptNumber).trim() : '';
      if (!cleanManualReceipt) {
        await client.query('ROLLBACK');
        return ApiResponse.error(res, 'Receipt number is required', 400);
      }

      const dupMemberReceipt = await client.query(
        `SELECT id, full_name AS "fullName", custom_member_id AS "customMemberId"
         FROM members
         WHERE gym_id = $1 AND LOWER(TRIM(receipt_number)) = LOWER(TRIM($2))
         LIMIT 1`,
        [gymId, cleanManualReceipt]
      );
      if (dupMemberReceipt.rows.length > 0) {
        const dup = dupMemberReceipt.rows[0];
        await client.query('ROLLBACK');
        return res.status(409).json({
          success: false,
          errorType: 'DUPLICATE_RECEIPT_NUMBER',
          message: `Receipt number ${cleanManualReceipt} already exists for ${dup.fullName} (ID: #${dup.customMemberId || dup.id}).`
        });
      }

      const dupReceiptTable = await client.query(
        `SELECT id, member_id AS "memberId", gym_id AS "gymId"
         FROM membership_receipts
         WHERE LOWER(TRIM(receipt_number)) = LOWER(TRIM($1))
         LIMIT 1`,
        [cleanManualReceipt]
      );
      if (dupReceiptTable.rows.length > 0) {
        await client.query('ROLLBACK');
        return res.status(409).json({
          success: false,
          errorType: 'DUPLICATE_RECEIPT_NUMBER',
          message: `Receipt number ${cleanManualReceipt} already exists. Please enter a unique receipt number.`
        });
      }

      receiptNumber = cleanManualReceipt;
    } else {
      receiptNumber = await getNextReceiptNumber(gymId, client);
    }

    // 6. Insert new subscription history record
    const newSubStatus = newExpiryDate < todayStr ? 'EXPIRED' : 'ACTIVE';
    const subInsertRes = await client.query(
      `INSERT INTO member_subscriptions (
        member_id, plan_id, gym_id, plan_name, membership_type, duration_months,
        payment_date, start_date, end_date, total_amount, amount_paid, balance_amount,
        payment_mode, receipt_number, action_type, notes, status
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 'RENEWAL', $15, $16)
      RETURNING id, start_date AS "startDate", end_date AS "endDate", status`,
      [
        existing.id,
        planId,
        gymId,
        planName,
        calcMembershipType,
        calcDurationMonths,
        newPaymentDate,
        newStartDate,
        newExpiryDate,
        calcTotalAmount,
        calcPaidAmount,
        calcBalanceAmount,
        computedPaymentMode,
        receiptNumber,
        notes || null,
        newSubStatus
      ]
    );
    const createdSub = subInsertRes.rows[0];

    // 7. Update `members` row with the latest plan snapshot
    const newMemberStatus = newExpiryDate < todayStr ? 'expired' : 'active';
    const updatedMemberRes = await client.query(
      `UPDATE members
       SET full_name = $1,
           phone = $2,
           email = $3,
           current_plan_id = $4,
           current_plan_name = $5,
           payment_date = $6::date,
           join_date = $7::date,
           first_join_date = COALESCE(first_join_date, join_date),
           expiry_date = $8::date,
           duration_months = $9,
           membership_type = $10,
           total_amount = $11,
           paid_amount = $12,
           balance_amount = $13,
           receipt_number = $14,
           status = $15,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $16 AND gym_id = $17
       RETURNING 
         id, custom_member_id AS "customMemberId", gym_id AS "gymId", full_name AS name, phone, email, slug,
         current_plan_name AS plan, current_plan_id AS "planId",
         TO_CHAR(payment_date, 'YYYY-MM-DD') AS "paymentDate",
         TO_CHAR(join_date, 'YYYY-MM-DD') AS "joinDate",
         TO_CHAR(first_join_date, 'YYYY-MM-DD') AS "firstJoinDate",
         TO_CHAR(expiry_date, 'YYYY-MM-DD') AS "expiryDate",
         duration_months AS "durationMonths",
         membership_type AS "membershipType",
         total_amount AS "totalAmount",
         paid_amount AS "paidAmount",
         balance_amount AS "balanceAmount",
         receipt_number AS "receiptNumber",
         status, total_visits AS visits,
         invitation_status AS "invitationStatus",
         invitation_sent_at AS "invitationSentAt",
         created_at AS "createdAt"`,
      [
        updatedName,
        updatedPhone,
        updatedEmail,
        planId,
        planName,
        newPaymentDate,
        newStartDate,
        newExpiryDate,
        calcDurationMonths,
        calcMembershipType,
        calcTotalAmount,
        calcPaidAmount,
        calcBalanceAmount,
        receiptNumber,
        newMemberStatus,
        existing.id,
        gymId
      ]
    );

    const updatedMember = formatMemberResponse(updatedMemberRes.rows[0]);

    // 8. Record payment if paidAmount > 0
    let recordedPaymentId = null;
    if (calcPaidAmount > 0) {
      recordedPaymentId = crypto.randomUUID();
      await client.query(
        `INSERT INTO payments (id, gym_id, member_id, member_name, amount, mode, plan_name, status, notes, date)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'paid', $8, $9)`,
        [
          recordedPaymentId,
          gymId,
          existing.id,
          updatedName,
          calcPaidAmount,
          computedPaymentMode,
          planName,
          `Plan renewal (Receipt #${receiptNumber})${notes ? ` - ${notes}` : ''}`,
          newPaymentDate
        ]
      );
    }

    await client.query('COMMIT');

    // 9. Generate PDF Receipt & store in membership_receipts
    let pdfBuffer = null;
    let receiptRecord = null;
    const isPaid = calcPaidAmount >= calcTotalAmount && calcPaidAmount > 0;
    const isPartial = calcPaidAmount > 0 && calcPaidAmount < calcTotalAmount;
    const computedPaymentStatus = isPaid ? 'PAID' : (isPartial ? 'PARTIAL' : 'PAYMENT_PENDING');
    const computedReceiptType = calcPaidAmount > 0 ? 'PAYMENT_RECEIPT' : 'REGISTRATION_ACKNOWLEDGEMENT';
    const computedPaymentRef = calcPaidAmount > 0 ? `REN-${receiptNumber}` : 'PENDING_CONFIRMATION';

    let storagePath = `receipts/${gymId}/${updatedMember.id}/${receiptNumber}.pdf`;
    try {
      pdfBuffer = await generateMembershipReceiptPdf({
        gym: {
          name: existing.gymName,
          address: existing.gymAddress,
          city: existing.gymCity,
          state: existing.gymState,
          postal_code: existing.gymPostalCode,
          phone: existing.gymPhone,
          email: existing.gymEmail,
          logo_url: existing.gymLogoUrl
        },
        member: {
          id: updatedMember.id,
          name: updatedMember.name,
          email: updatedMember.email,
          phone: updatedMember.phone,
          slug: updatedMember.slug
        },
        plan: {
          name: planName,
          durationDays,
          durationLabel: `${durationDays} Days`,
          price: planPrice
        },
        receipt: {
          receiptNumber,
          issuedDate: newPaymentDate,
          joinDate: newStartDate,
          expiryDate: newExpiryDate,
          amount: calcPaidAmount > 0 ? calcPaidAmount : planPrice,
          paymentStatus: computedPaymentStatus,
          receiptType: computedReceiptType,
          paymentReference: computedPaymentRef,
          paymentMode: computedPaymentMode
        }
      });

      const uploadResult = await uploadReceiptPdf({
        gymId,
        memberId: updatedMember.id,
        receiptNumber,
        pdfBuffer
      });
      storagePath = uploadResult.storagePath || storagePath;
    } catch (pdfErr) {
      console.error('[Renewal Receipt PDF Error]:', pdfErr.message);
    }

    try {
      const receiptRes = await db.query(
        `INSERT INTO membership_receipts (
          receipt_number, gym_id, member_id, membership_subscription_id, payment_id,
          plan_name, amount, payment_status, receipt_type, storage_path,
          issued_date, join_date, expiry_date, payment_reference, payment_mode
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
        RETURNING id, receipt_number AS "receiptNumber", amount, payment_status AS "paymentStatus", receipt_type AS "receiptType"`,
        [
          receiptNumber,
          gymId,
          updatedMember.id,
          createdSub.id,
          recordedPaymentId,
          planName,
          calcPaidAmount > 0 ? calcPaidAmount : planPrice,
          computedPaymentStatus,
          computedReceiptType,
          storagePath,
          newPaymentDate,
          newStartDate,
          newExpiryDate,
          computedPaymentRef,
          computedPaymentMode
        ]
      );
      receiptRecord = receiptRes.rows[0];
    } catch (_rcpColErr) {
      try {
        const fbReceiptRes = await db.query(
          `INSERT INTO membership_receipts (
            receipt_number, gym_id, member_id, membership_subscription_id, payment_id,
            plan_name, amount, payment_status, receipt_type, storage_path,
            issued_date, payment_reference, payment_mode
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
          RETURNING id, receipt_number AS "receiptNumber", amount, payment_status AS "paymentStatus", receipt_type AS "receiptType"`,
          [
            receiptNumber,
            gymId,
            updatedMember.id,
            createdSub.id,
            recordedPaymentId,
            planName,
            calcPaidAmount > 0 ? calcPaidAmount : planPrice,
            computedPaymentStatus,
            computedReceiptType,
            storagePath,
            newPaymentDate,
            computedPaymentRef,
            computedPaymentMode
          ]
        );
        receiptRecord = fbReceiptRes.rows[0];
      } catch (fbErr) {
        console.error('[Renewal Receipt Insert Error]:', fbErr.message);
      }
    }

    // 10. Email dispatch (Renewal email for active portal users; invitation + receipt for unactivated)
    const gymSlug = existing.gymSlug || (existing.gymName ? existing.gymName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') : gymId);
    const memberSlug = updatedMember.slug || 'member';
    const frontendUrl = getMemberFrontendUrl();
    const loginUrl = `${frontendUrl}/gym/${gymSlug}/${memberSlug}/login`;

    let emailStatus = updatedEmail ? 'skipped' : 'not_provided';
    let emailError = null;
    let activationUrl = null;

    if (sendEmail && updatedEmail) {
      try {
        const invNorm = String(existing.invitation_status || 'pending').toLowerCase();
        const isPortalActivated = invNorm === 'active' || invNorm === 'accepted';

        let emailResult;
        if (isPortalActivated) {
          emailResult = await sendMemberRenewalEmail({
            to: updatedEmail,
            gymName: existing.gymName,
            gymLogoUrl: existing.gymLogoUrl,
            memberName: updatedMember.name,
            idNo: updatedMember.customMemberId || updatedMember.id,
            planName,
            durationMonths: calcDurationMonths,
            startDate: newStartDate,
            expiryDate: newExpiryDate,
            totalAmount: calcTotalAmount,
            paidAmount: calcPaidAmount,
            balanceAmount: calcBalanceAmount,
            loginUrl,
            receiptPdfBuffer: pdfBuffer,
            receiptNumber
          });
        } else {
          const rawToken = crypto.randomBytes(32).toString('hex');
          const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
          const tokenExpiry = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
          await db.query(
            'INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
            [updatedMember.id, tokenHash, tokenExpiry]
          );
          activationUrl = `${frontendUrl}/gym/${gymSlug}/${memberSlug}/setup-password?token=${rawToken}`;
          emailResult = await sendMemberInvitationEmail({
            to: updatedEmail,
            gymName: existing.gymName,
            gymLogoUrl: existing.gymLogoUrl,
            memberName: updatedMember.name,
            idNo: updatedMember.customMemberId || updatedMember.id,
            planName,
            durationMonths: calcDurationMonths,
            startDate: newStartDate,
            expiryDate: newExpiryDate,
            totalAmount: calcTotalAmount,
            paidAmount: calcPaidAmount,
            balanceAmount: calcBalanceAmount,
            loginUrl,
            activationUrl,
            expiryDays: 7,
            receiptPdfBuffer: pdfBuffer,
            receiptNumber
          });
          if (emailResult.success) {
            await db.query("UPDATE members SET invitation_status = 'sent', invitation_sent_at = CURRENT_TIMESTAMP WHERE id = $1", [updatedMember.id]);
            updatedMember.invitationStatus = 'sent';
          }
        }

        if (emailResult.success) {
          emailStatus = 'sent';
        } else {
          emailStatus = 'failed';
          emailError = emailResult.error || emailResult.message || 'Email dispatch failed';
        }
      } catch (eErr) {
        emailStatus = 'failed';
        emailError = eErr.message;
      }
    }

    const displayReceiptNo = formatDisplayReceiptNumber(receiptNumber);
    return ApiResponse.success(res, {
      ...updatedMember,
      gymName: existing.gymName,
      subscription: createdSub,
      receipt: receiptRecord,
      loginUrl,
      activationUrl,
      emailStatus,
      emailError
    }, updatedEmail && emailStatus === 'sent'
      ? `Plan renewed for ${updatedMember.name}, receipt ${displayReceiptNo} generated, and confirmation email sent to ${updatedEmail}!`
      : `Plan renewed for ${updatedMember.name} and receipt ${displayReceiptNo} generated!`);
  } catch (error) {
    if (client) await client.query('ROLLBACK').catch(() => { });
    next(error);
  } finally {
    if (client) client.release();
  }
});

// POST /api/members/:id/resend-invitation
router.post('/:id/resend-invitation', async (req, res, next) => {
  try {
    const { id } = req.params;
    const gymId = await resolveGymId(req);

    const memRes = await db.query(
      `SELECT m.id, m.full_name AS name, m.email, m.slug, m.current_plan_name AS plan,
              m.receipt_number AS "receiptNumber",
              m.total_amount AS "totalAmount",
              m.paid_amount AS "paidAmount",
              m.balance_amount AS "balanceAmount",
              m.duration_months AS "durationMonths",
              TO_CHAR(m.join_date, 'YYYY-MM-DD') AS "joinDate",
              TO_CHAR(m.expiry_date, 'YYYY-MM-DD') AS "expiryDate",
              g.name AS "gymName", g.slug AS "gymSlug", g.logo_url AS "gymLogoUrl"
       FROM members m
       JOIN gyms g ON g.id = m.gym_id
       WHERE m.id = $1 AND m.gym_id = $2
       LIMIT 1`,
      [id, gymId]
    );

    if (memRes.rows.length === 0) {
      return ApiResponse.error(res, 'Member not found or not belonging to this gym', 404);
    }

    const member = memRes.rows[0];
    if (!member.email) {
      return ApiResponse.error(res, 'Member does not have a registered email address to receive invitations', 400);
    }

    // Invalidate prior unused tokens
    await db.query('UPDATE password_reset_tokens SET used_at = CURRENT_TIMESTAMP WHERE user_id = $1 AND used_at IS NULL', [member.id]);

    // Generate fresh single-use activation token
    const rawActivationToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawActivationToken).digest('hex');
    const tokenExpiry = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await db.query(
      'INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
      [member.id, tokenHash, tokenExpiry]
    );

    const frontendUrl = getMemberFrontendUrl();
    const gymSlug = member.gymSlug || member.gym_slug || '';
    const memberSlug = member.slug || 'member';
    const loginUrl = `${frontendUrl}/gym/${gymSlug}/${memberSlug}/login`;
    const activationUrl = `${frontendUrl}/gym/${gymSlug}/${memberSlug}/setup-password?token=${rawActivationToken}`;

    const emailResult = await sendMemberInvitationEmail({
      to: member.email,
      gymName: member.gymName,
      gymLogoUrl: member.gymLogoUrl,
      memberName: member.name,
      idNo: member.id || member.receiptNumber,
      planName: member.plan || 'Standard Membership',
      durationMonths: member.durationMonths || 1,
      startDate: member.joinDate,
      expiryDate: member.expiryDate,
      totalAmount: member.totalAmount || 0,
      paidAmount: member.paidAmount || 0,
      balanceAmount: member.balanceAmount || 0,
      loginUrl,
      activationUrl,
      expiryDays: 7
    });

    if (emailResult.success) {
      await db.query("UPDATE members SET invitation_status = 'sent', invitation_sent_at = CURRENT_TIMESTAMP WHERE id = $1", [member.id]);
      return ApiResponse.success(res, {
        invitationStatus: 'sent',
        loginUrl,
        activationUrl
      }, `Invitation successfully resent to ${member.email}!`);
    } else {
      await db.query("UPDATE members SET invitation_status = 'failed' WHERE id = $1", [member.id]);
      return ApiResponse.error(res, `Failed to dispatch invitation email: ${emailResult.error || emailResult.message || 'Unknown error'}`, 502);
    }
  } catch (error) {
    next(error);
  }
});

// PUT /api/members/:id
router.put('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const gymId = await resolveGymId(req);
    const {
      name,
      phone,
      email,
      plan,
      customMemberId,
      paymentDate,
      joinDate,
      expiryDate,
      durationMonths,
      membershipType,
      totalAmount,
      paidAmount,
      balanceAmount,
      receiptNumber,
      status
    } = req.body || {};

    // Check duplicate phone number under the same gym context (excluding current member & N/A placeholders)
    if (phone && String(phone).trim() && String(phone).trim().toUpperCase() !== 'N/A' && gymId) {
      const cleanPhone = String(phone).replace(/\D/g, '');
      if (cleanPhone.length >= 10) {
        const phoneCheckSql = `
          SELECT id, full_name AS "fullName", phone
          FROM members
          WHERE gym_id = $1
            AND id != $2
            AND (
              REGEXP_REPLACE(phone, '[^0-9]', '', 'g') = $3
              OR (LENGTH($3) = 10 AND REGEXP_REPLACE(phone, '[^0-9]', '', 'g') = '91' || $3)
              OR (LENGTH($3) >= 12 AND $3 LIKE '91%' AND REGEXP_REPLACE(phone, '[^0-9]', '', 'g') = SUBSTRING($3 FROM 3))
              OR phone = $4
            )
          LIMIT 1;
        `;
        const dupPhoneCheck = await db.query(phoneCheckSql, [gymId, id, cleanPhone, String(phone).trim()]);
        if (dupPhoneCheck.rows.length > 0) {
          const existing = dupPhoneCheck.rows[0];
          const numericDisplayId = String(existing.id).replace(/\D/g, '') || existing.id;
          return res.status(409).json({
            success: false,
            errorType: 'DUPLICATE_PHONE',
            message: 'Number already exists, use a different number',
            existingMember: {
              name: existing.fullName,
              customMemberId: numericDisplayId,
              phone: existing.phone
            }
          });
        }
      }
    }

    const calcTotal = totalAmount !== undefined ? parseFloat(totalAmount) : null;
    const calcPaid = paidAmount !== undefined ? parseFloat(paidAmount) : null;
    const calcBalance = balanceAmount !== undefined
      ? parseFloat(balanceAmount)
      : (calcTotal !== null && calcPaid !== null ? Math.max(0, calcTotal - calcPaid) : null);
    const normalizedPaymentDate = normalizeDateToYMD(paymentDate);
    const normalizedJoinDate = normalizeDateToYMD(joinDate);
    const normalizedExpiryDate = normalizeDateToYMD(expiryDate);
    const cleanReceiptNumber = receiptNumber !== undefined && receiptNumber !== null && String(receiptNumber).trim()
      ? String(receiptNumber).trim()
      : null;

    // Fetch existing member to know previous receipt_number and validate receipt uniqueness
    const existingMemberRes = await db.query(
      `SELECT id, gym_id AS "gymId", receipt_number AS "receiptNumber"
       FROM members
       WHERE id = $1 ${gymId ? 'AND gym_id = $2' : ''}
       LIMIT 1`,
      gymId ? [id, gymId] : [id]
    );
    if (existingMemberRes.rows.length === 0) {
      return ApiResponse.error(res, 'Member not found', 404);
    }
    const existingMemberRow = existingMemberRes.rows[0];
    const effectiveGymId = existingMemberRow.gymId || gymId;
    const oldReceiptNumber = existingMemberRow.receiptNumber || null;

    if (cleanReceiptNumber && cleanReceiptNumber !== oldReceiptNumber) {
      if (effectiveGymId) {
        const dupMemberReceipt = await db.query(
          `SELECT id, full_name AS "fullName"
           FROM members
           WHERE gym_id = $1 AND id != $2 AND LOWER(TRIM(receipt_number)) = LOWER(TRIM($3))
           LIMIT 1`,
          [effectiveGymId, id, cleanReceiptNumber]
        );
        if (dupMemberReceipt.rows.length > 0) {
          return res.status(409).json({
            success: false,
            errorType: 'DUPLICATE_RECEIPT_NUMBER',
            message: `Receipt number ${cleanReceiptNumber} already exists for another member in this gym.`
          });
        }
      }

      const dupReceiptTable = await db.query(
        `SELECT id, member_id AS "memberId", gym_id AS "gymId"
         FROM membership_receipts
         WHERE LOWER(TRIM(receipt_number)) = LOWER(TRIM($1))
           AND member_id != $2
         LIMIT 1`,
        [cleanReceiptNumber, id]
      );
      if (dupReceiptTable.rows.length > 0) {
        return res.status(409).json({
          success: false,
          errorType: 'DUPLICATE_RECEIPT_NUMBER',
          message: `Receipt number ${cleanReceiptNumber} is already in use.`
        });
      }
    }

    try {
      const updateSql = `
        UPDATE members 
        SET full_name = COALESCE($1, full_name),
            phone = COALESCE($2, phone),
            email = COALESCE($3, email),
            current_plan_name = COALESCE($4, current_plan_name),
            status = COALESCE($5, status),
            custom_member_id = COALESCE($6, custom_member_id),
            payment_date = COALESCE($7::date, payment_date),
            join_date = COALESCE($8::date, join_date),
            expiry_date = COALESCE($9::date, expiry_date),
            duration_months = COALESCE($10, duration_months),
            membership_type = COALESCE($11, membership_type),
            total_amount = COALESCE($12, total_amount),
            paid_amount = COALESCE($13, paid_amount),
            balance_amount = COALESCE($14, balance_amount),
            receipt_number = COALESCE($15, receipt_number),
            updated_at = CURRENT_TIMESTAMP
        WHERE id = $16 ${gymId ? 'AND gym_id = $17' : ''}
        RETURNING 
          id, custom_member_id AS "customMemberId", gym_id AS "gymId", full_name AS name, phone, email, slug,
          current_plan_name AS plan, current_plan_id AS "planId",
          TO_CHAR(payment_date, 'YYYY-MM-DD') AS "paymentDate",
          TO_CHAR(join_date, 'YYYY-MM-DD') AS "joinDate",
          TO_CHAR(expiry_date, 'YYYY-MM-DD') AS "expiryDate",
          duration_months AS "durationMonths",
          membership_type AS "membershipType",
          total_amount AS "totalAmount",
          paid_amount AS "paidAmount",
          balance_amount AS "balanceAmount",
          receipt_number AS "receiptNumber",
          status, total_visits AS visits,
          invitation_status AS "invitationStatus",
          invitation_sent_at AS "invitationSentAt";
      `;
      const updateParams = [
        name, phone, email, plan || membershipType, status,
        customMemberId, normalizedPaymentDate, normalizedJoinDate, normalizedExpiryDate,
        durationMonths, membershipType || plan,
        calcTotal, calcPaid, calcBalance, cleanReceiptNumber,
        id
      ];
      if (gymId) updateParams.push(gymId);
      const result = await db.query(updateSql, updateParams);

      if (result.rows.length === 0) {
        return ApiResponse.error(res, 'Member not found', 404);
      }

      const updatedRow = result.rows[0];
      if (cleanReceiptNumber && cleanReceiptNumber !== oldReceiptNumber) {
        await syncMemberReceiptNumber({
          gymId: updatedRow.gymId || effectiveGymId,
          memberId: updatedRow.id,
          oldReceiptNumber,
          newReceiptNumber: cleanReceiptNumber
        });
      }

      if (normalizedPaymentDate) {
        await syncMemberPaymentDate({
          gymId: updatedRow.gymId || effectiveGymId,
          memberId: updatedRow.id,
          memberName: updatedRow.name,
          paymentDate: normalizedPaymentDate,
          receiptNumber: cleanReceiptNumber || updatedRow.receiptNumber
        });
      }

      return ApiResponse.success(res, formatMemberResponse(updatedRow), 'Member updated successfully');
    } catch (_fallbackErr) {
      // Fallback for unmigrated database
      const fallbackSql = `
        UPDATE members 
        SET full_name = COALESCE($1, full_name),
            phone = COALESCE($2, phone),
            email = COALESCE($3, email),
            current_plan_name = COALESCE($4, current_plan_name),
            status = COALESCE($5, status),
            updated_at = CURRENT_TIMESTAMP
        WHERE id = $6
        RETURNING 
          id, gym_id AS "gymId", full_name AS name, phone, email, slug,
          current_plan_name AS plan, current_plan_id AS "planId",
          TO_CHAR(join_date, 'YYYY-MM-DD') AS "joinDate",
          TO_CHAR(expiry_date, 'YYYY-MM-DD') AS "expiryDate",
          status, total_visits AS visits,
          invitation_status AS "invitationStatus",
          invitation_sent_at AS "invitationSentAt";
      `;
      const fbResult = await db.query(fallbackSql, [name, phone, email, plan, status, id]);
      if (fbResult.rows.length === 0) {
        return ApiResponse.error(res, 'Member not found', 404);
      }
      return ApiResponse.success(res, formatMemberResponse({
        ...fbResult.rows[0],
        customMemberId,
        paymentDate,
        joinDate,
        expiryDate,
        durationMonths,
        membershipType,
        totalAmount: calcTotal,
        paidAmount: calcPaid,
        balanceAmount: calcBalance,
        receiptNumber
      }), 'Member updated successfully');
    }
  } catch (error) {
    next(error);
  }
});

// POST /api/members/bulk-delete - Bulk Member Delete
router.post('/bulk-delete', async (req, res, next) => {
  let client = null;
  try {
    const gymId = await resolveGymId(req);
    const { memberIds } = req.body;

    if (!Array.isArray(memberIds) || memberIds.length === 0) {
      return ApiResponse.error(res, 'Please provide an array of member IDs to delete.', 400);
    }

    const sanitizedIds = [...new Set(memberIds.map((id) => String(id).trim()).filter(Boolean))];
    if (sanitizedIds.length === 0) {
      return ApiResponse.error(res, 'No valid member IDs provided.', 400);
    }

    try {
      client = await getClient();
      await client.query('BEGIN');

      // 1. Verify which of these members belong to this gym
      const verifiedRes = await client.query(
        'SELECT id, full_name AS name FROM members WHERE id = ANY($1::text[]) AND gym_id = $2',
        [sanitizedIds, gymId]
      );

      const targetIds = verifiedRes.rows.map((r) => r.id);
      if (targetIds.length === 0) {
        await client.query('ROLLBACK');
        return ApiResponse.error(res, 'None of the selected members were found in your gym.', 404);
      }

      // 2. Remove associated password tokens
      await client.query(
        'DELETE FROM password_reset_tokens WHERE user_id = ANY($1::text[])',
        [targetIds]
      ).catch(() => { });

      // 3. Delete members
      const deleteRes = await client.query(
        'DELETE FROM members WHERE id = ANY($1::text[]) AND gym_id = $2 RETURNING id',
        [targetIds, gymId]
      );

      await client.query('COMMIT');

      return ApiResponse.success(
        res,
        {
          deletedCount: deleteRes.rowCount || deleteRes.rows.length,
          deletedIds: targetIds
        },
        `Successfully deleted ${deleteRes.rowCount || deleteRes.rows.length} member(s).`
      );
    } catch (txErr) {
      if (client) await client.query('ROLLBACK').catch(() => { });
      throw txErr;
    }
  } catch (error) {
    next(error);
  } finally {
    if (client) {
      client.release();
    }
  }
});

// GET /api/members/:id/payment-reminder - Live recalculated balance & reminder payload
router.get('/:id/payment-reminder', async (req, res, next) => {
  try {
    const { id } = req.params;
    const gymId = await resolveGymId(req);

    if (!gymId) {
      return ApiResponse.error(res, 'Gym context is required', 400);
    }

    const memberRes = await db.query(
      `SELECT
         m.id, m.custom_member_id AS "customMemberId", m.gym_id AS "gymId",
         g.name AS "gymName",
         m.full_name AS name, m.phone, m.email, m.slug,
         m.current_plan_name AS plan, m.current_plan_id AS "planId",
         TO_CHAR(m.payment_date, 'YYYY-MM-DD') AS "paymentDate",
         TO_CHAR(m.join_date, 'YYYY-MM-DD') AS "joinDate",
         TO_CHAR(m.first_join_date, 'YYYY-MM-DD') AS "firstJoinDate",
         TO_CHAR(m.expiry_date, 'YYYY-MM-DD') AS "expiryDate",
         m.duration_months AS "durationMonths",
         m.membership_type AS "membershipType",
         m.total_amount AS "totalAmount",
         m.paid_amount AS "paidAmount",
         m.balance_amount AS "balanceAmount",
         m.receipt_number AS "receiptNumber",
         m.status, m.total_visits AS visits,
         m.invitation_status AS "invitationStatus",
         m.invitation_sent_at AS "invitationSentAt",
         m.created_at AS "memberCreatedAt",
         m.updated_at AS "memberUpdatedAt"
       FROM members m
       LEFT JOIN gyms g ON g.id = m.gym_id
       WHERE m.id = $1 AND m.gym_id = $2
       LIMIT 1`,
      [id, gymId]
    );

    if (memberRes.rows.length === 0) {
      return ApiResponse.error(res, 'Member not found', 404);
    }

    const rawMember = memberRes.rows[0];

    // Check latest subscription and any unlinked payments recorded after last member/subscription update
    let latestSub = null;
    try {
      const subRes = await db.query(
        `SELECT id, plan_name AS "planName", membership_type AS "membershipType", duration_months AS "durationMonths",
                TO_CHAR(start_date, 'YYYY-MM-DD') AS "startDate",
                TO_CHAR(end_date, 'YYYY-MM-DD') AS "endDate",
                total_amount AS "totalAmount", amount_paid AS "amountPaid", balance_amount AS "balanceAmount",
                created_at AS "createdAt", updated_at AS "updatedAt"
         FROM member_subscriptions
         WHERE member_id = $1 AND gym_id = $2
         ORDER BY start_date DESC, created_at DESC
         LIMIT 1`,
        [id, gymId]
      );
      if (subRes.rows.length > 0) latestSub = subRes.rows[0];
    } catch (_e) { }

    let extraPaid = 0;
    try {
      const baselineTs = [
        rawMember.memberUpdatedAt ? new Date(rawMember.memberUpdatedAt).getTime() : 0,
        rawMember.memberCreatedAt ? new Date(rawMember.memberCreatedAt).getTime() : 0,
        latestSub?.updatedAt ? new Date(latestSub.updatedAt).getTime() : 0,
        latestSub?.createdAt ? new Date(latestSub.createdAt).getTime() : 0
      ].reduce((max, t) => (Number.isFinite(t) && t > max ? t : max), 0);

      const extraRes = await db.query(
        `SELECT COALESCE(SUM(p.amount), 0) AS "extraPaid"
         FROM payments p
         WHERE p.member_id = $1
           AND p.gym_id = $2
           AND LOWER(COALESCE(p.status, '')) = 'paid'
           AND p.created_at > TO_TIMESTAMP($3 / 1000.0)
           AND NOT EXISTS (
             SELECT 1 FROM membership_receipts mr
             WHERE mr.payment_id = p.id AND mr.membership_subscription_id IS NOT NULL
           )`,
        [id, gymId, baselineTs || 0]
      );
      extraPaid = parseFloat(extraRes.rows[0]?.extraPaid || 0) || 0;
    } catch (_e) { }

    const summary = recalculateMemberPaymentSummary(rawMember, latestSub, extraPaid);
    const phoneInfo = normalizeIndianMobileNumber(rawMember.phone);
    const formatted = formatMemberResponse({
      ...rawMember,
      totalAmount: summary.totalAmount,
      paidAmount: summary.receivedAmount,
      balanceAmount: summary.balanceDue
    });

    return ApiResponse.success(
      res,
      {
        member: {
          ...formatted,
          gymName: rawMember.gymName || 'FiftyFifty Gym'
        },
        gymName: rawMember.gymName || 'FiftyFifty Gym',
        hasValidWhatsApp: phoneInfo.valid,
        normalizedPhone: phoneInfo.phone10,
        ...summary
      },
      summary.hasPendingBalance
        ? 'Pending payment balance verified from database'
        : 'Member payment balance is already settled (₹0 pending)'
    );
  } catch (error) {
    next(error);
  }
});

// PATCH /api/members/:id/whatsapp-number - Explicitly save/update member's WhatsApp number only
router.patch('/:id/whatsapp-number', async (req, res, next) => {
  try {
    const { id } = req.params;
    const gymId = await resolveGymId(req);

    if (!gymId) {
      return ApiResponse.error(res, 'Gym context is required', 400);
    }

    const phoneValidation = normalizeIndianMobileNumber(req.body?.phone ?? req.body?.whatsappNumber);
    if (!phoneValidation.valid) {
      return ApiResponse.error(res, phoneValidation.error, 400);
    }

    const canonicalPhone = phoneValidation.phone10;

    // Ensure member belongs to this gym before updating
    const existingRes = await db.query(
      'SELECT id, custom_member_id FROM members WHERE id = $1 AND gym_id = $2 LIMIT 1',
      [id, gymId]
    );
    if (existingRes.rows.length === 0) {
      return ApiResponse.error(res, 'Member not found', 404);
    }

    // Reject duplicate phone number belonging to another member in the same gym
    const dupPhoneCheck = await db.query(
      `SELECT id, custom_member_id AS "customMemberId", full_name AS "fullName", phone
       FROM members
       WHERE gym_id = $1
         AND id != $2
         AND (
           REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g') = $3
           OR REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g') = '91' || $3
         )
       LIMIT 1`,
      [gymId, id, canonicalPhone]
    );

    if (dupPhoneCheck.rows.length > 0) {
      const existing = dupPhoneCheck.rows[0];
      return res.status(409).json({
        success: false,
        errorType: 'DUPLICATE_PHONE',
        message: `This WhatsApp number is already assigned to ${existing.fullName} (ID: #${existing.customMemberId || existing.id}).`
      });
    }

    const updateRes = await db.query(
      `UPDATE members
       SET phone = $1, updated_at = CURRENT_TIMESTAMP
       WHERE id = $2 AND gym_id = $3
       RETURNING
         id, custom_member_id AS "customMemberId", gym_id AS "gymId", full_name AS name, phone, email, slug,
         current_plan_name AS plan, current_plan_id AS "planId",
         TO_CHAR(payment_date, 'YYYY-MM-DD') AS "paymentDate",
         TO_CHAR(join_date, 'YYYY-MM-DD') AS "joinDate",
         TO_CHAR(first_join_date, 'YYYY-MM-DD') AS "firstJoinDate",
         TO_CHAR(expiry_date, 'YYYY-MM-DD') AS "expiryDate",
         duration_months AS "durationMonths",
         membership_type AS "membershipType",
         total_amount AS "totalAmount",
         paid_amount AS "paidAmount",
         balance_amount AS "balanceAmount",
         receipt_number AS "receiptNumber",
         status, total_visits AS visits,
         invitation_status AS "invitationStatus",
         invitation_sent_at AS "invitationSentAt"`,
      [canonicalPhone, id, gymId]
    );

    return ApiResponse.success(
      res,
      formatMemberResponse(updateRes.rows[0]),
      'WhatsApp number saved successfully'
    );
  } catch (error) {
    next(error);
  }
});

// DELETE /api/members/:id - Individual Member Delete
router.delete('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const gymId = await resolveGymId(req);

    // Verify member exists and belongs to this gym
    const checkRes = await db.query(
      'SELECT id, full_name AS name FROM members WHERE id = $1 AND gym_id = $2 LIMIT 1',
      [id, gymId]
    );

    if (checkRes.rows.length === 0) {
      return ApiResponse.error(res, 'Member not found or does not belong to your gym.', 404);
    }

    const memberName = checkRes.rows[0].name;

    // Delete password reset tokens first to prevent orphan tokens
    await db.query('DELETE FROM password_reset_tokens WHERE user_id = $1', [id]).catch(() => { });

    // Delete member record (cascades subscriptions, receipts; sets payments member_id null)
    const result = await db.query(
      'DELETE FROM members WHERE id = $1 AND gym_id = $2 RETURNING id',
      [id, gymId]
    );

    return ApiResponse.success(res, { id, name: memberName }, `Member "${memberName}" has been successfully deleted.`);
  } catch (error) {
    next(error);
  }
});

// GET /api/members/:memberId/receipts
router.get('/:memberId/receipts', async (req, res, next) => {
  try {
    const { memberId } = req.params;
    const gymId = await resolveGymId(req);

    let memberQuery = 'SELECT id, gym_id, full_name, email FROM members WHERE id = $1';
    const params = [memberId];
    if (gymId) {
      memberQuery += ' AND gym_id = $2';
      params.push(gymId);
    }
    const memRes = await db.query(memberQuery, params);
    if (memRes.rows.length === 0) {
      return ApiResponse.error(res, 'Member not found', 404);
    }

    const member = memRes.rows[0];

    // Check user role authorization
    if (req.user) {
      const userRole = req.user.role;
      const isSuperAdmin = userRole === ROLES.SUPER_ADMIN || userRole === ROLES.PLATFORM_ADMIN || userRole === 'super_admin';
      if (!isSuperAdmin) {
        if (userRole === ROLES.GYM_OWNER && req.user.gymId !== member.gym_id) {
          return ApiResponse.error(res, 'Forbidden: You cannot access receipts belonging to another gym', 403);
        }
        if (userRole === ROLES.MEMBER && req.user.memberId !== member.id && req.user.id !== member.id) {
          return ApiResponse.error(res, 'Forbidden: You can only access your own receipts', 403);
        }
      }
    }

    const result = await db.query(`
      SELECT 
        r.id, r.receipt_number AS "receiptNumber", r.gym_id AS "gymId", r.member_id AS "memberId",
        r.membership_subscription_id AS "subscriptionId", r.payment_id AS "paymentId",
        r.plan_name AS "planName", r.amount, r.payment_status AS "paymentStatus",
        r.receipt_type AS "receiptType", r.storage_path AS "storagePath",
        TO_CHAR(r.issued_date, 'YYYY-MM-DD') AS "issuedDate",
        r.payment_reference AS "paymentReference", r.payment_mode AS "paymentMode",
        r.created_at AS "createdAt",
        m.full_name AS "memberName", m.email AS "memberEmail",
        g.name AS "gymName"
      FROM membership_receipts r
      JOIN members m ON m.id = r.member_id
      JOIN gyms g ON g.id = r.gym_id
      WHERE r.member_id = $1
      ORDER BY r.created_at DESC;
    `, [memberId]);

    const enrichedReceipts = await Promise.all(
      result.rows.map(async (row) => {
        const urls = await generateReceiptSignedUrls({
          receiptId: row.id,
          storagePath: row.storagePath,
          expiresInSeconds: 900
        });
        return {
          ...row,
          previewUrl: urls.previewUrl,
          downloadUrl: urls.downloadUrl
        };
      })
    );

    return ApiResponse.success(res, enrichedReceipts, 'Member receipts retrieved successfully');
  } catch (error) {
    next(error);
  }
});

export default router;
