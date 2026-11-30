import { Router } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import db from '../config/db.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import { ROLES } from '../constants/roles.constant.js';
import { sendPasswordResetEmail, sendGymOwnerPasswordResetEmail, sendMemberPasswordResetEmail } from '../services/email.service.js';
import { getFrontendUrl, getMemberFrontendUrl } from '../config/frontend.config.js';
import { validateInMemoryToken, consumeInMemoryToken, findInMemoryGym, findInMemoryOwner } from '../services/devGymStore.js';
import { sendPasswordResetOtp, sendPasswordChangeOtp, verifyPasswordResetOtp, resetPasswordWithOtpToken } from '../services/otp.service.js';

const router = Router();

// In-memory rate limiting map for password reset requests (5 requests per 15 minutes)
const resetRateLimitMap = new Map();

const isRateLimited = (key, maxRequests = 5, windowMs = 15 * 60 * 1000) => {
  const now = Date.now();
  const entry = resetRateLimitMap.get(key);

  if (!entry || now > entry.resetTime) {
    resetRateLimitMap.set(key, { count: 1, resetTime: now + windowMs });
    return false;
  }

  if (entry.count >= maxRequests) {
    return true;
  }

  entry.count++;
  return false;
};

/**
 * Super Admin authentication handler.
 * Strictly queries `super_admins` table only.
 * Never authenticates against gym_owners or users.
 */
const executeSuperAdminLogin = async (req, res, next) => {
  const { email, password } = req.body || {};
  const normalizedEmail = (email || '').toLowerCase().trim();
  const secret = process.env.JWT_SECRET || 'fiftyfifty_jwt_super_secret_key_2026';
  const saEnvEmail = (process.env.SUPERADMIN_EMAIL || 'leopardxtechnology@gmail.com').toLowerCase().trim();
  const saEnvPassword = process.env.SUPERADMIN_INITIAL_PASSWORD || 'SuperAdmin#2026!FiftyFifty';
  const reqTabId = req.headers['x-tab-id'] || req.body?.tabId || null;

  try {
    if (!email || !email.trim()) {
      return ApiResponse.error(res, 'Email is required', 400);
    }
    if (!password) {
      return ApiResponse.error(res, 'Password is required', 400);
    }

    // In development mode, allow instant login if credentials match configured .env values
    if (process.env.NODE_ENV !== 'production' && normalizedEmail === saEnvEmail && password === saEnvPassword) {
      console.log('[Super Admin Login] Authenticated via .env credentials for Super Admin (Dev Mode)');
      const superAdmin = {
        id: 'usr_superadmin_dev_001',
        email: saEnvEmail,
        fullName: 'Super Admin',
        role: ROLES.SUPER_ADMIN,
        gymId: null,
        gymName: 'Platform Governance'
      };
      const token = jwt.sign(
        {
          id: superAdmin.id,
          email: superAdmin.email,
          role: superAdmin.role,
          gymId: null,
          fullName: superAdmin.fullName,
          tabId: reqTabId
        },
        secret,
        { expiresIn: '7d' }
      );
      return ApiResponse.success(res, { user: superAdmin, token }, `Welcome back, ${superAdmin.fullName}!`);
    }

    const result = await db.query(
      'SELECT id, email, password_hash, full_name, role, status FROM super_admins WHERE LOWER(email) = $1 LIMIT 1',
      [normalizedEmail]
    );

    if (result.rows.length === 0) {
      return ApiResponse.error(res, 'Invalid email or password', 401);
    }

    const row = result.rows[0];

    // Only accept accounts with Super Admin role
    const normalizedRole = (row.role || '').toUpperCase();
    if (normalizedRole !== 'SUPER_ADMIN' && normalizedRole !== 'PLATFORM_ADMIN') {
      return ApiResponse.error(res, 'Access denied. Account is not a Super Admin.', 403);
    }

    if (row.status !== 'active') {
      return ApiResponse.error(res, 'Your Super Admin account is deactivated. Please contact administrator.', 403);
    }

    const isMatch = await bcrypt.compare(password, row.password_hash).catch(() => false);
    if (!isMatch) {
      return ApiResponse.error(res, 'Invalid email or password', 401);
    }

    await db.query(
      'UPDATE super_admins SET last_login_at = CURRENT_TIMESTAMP WHERE id = $1',
      [row.id]
    );

    const superAdmin = {
      id: row.id,
      email: row.email,
      fullName: row.full_name,
      role: ROLES.SUPER_ADMIN,
      gymId: null,
      gymName: 'Platform Governance'
    };

    const token = jwt.sign(
      {
        id: superAdmin.id,
        email: superAdmin.email,
        role: superAdmin.role,
        gymId: null,
        fullName: superAdmin.fullName,
        tabId: reqTabId
      },
      secret,
      { expiresIn: '7d' }
    );

    return ApiResponse.success(res, { user: superAdmin, token }, `Welcome back, ${superAdmin.fullName}!`);
  } catch (error) {
    console.error('[Super Admin Login Error]:', error.message);

    if (process.env.NODE_ENV !== 'production') {
      const saEnvEmail = (process.env.SUPERADMIN_EMAIL || 'leopardxtechnology@gmail.com').toLowerCase().trim();
      const saEnvPassword = process.env.SUPERADMIN_INITIAL_PASSWORD || 'SuperAdmin#2026!FiftyFifty';
      if (normalizedEmail === saEnvEmail && password === saEnvPassword) {
        console.warn('[Super Admin Login] Database offline; granting local dev session for Super Admin');
        const superAdmin = {
          id: 'usr_superadmin_dev_001',
          email: saEnvEmail,
          fullName: 'Super Admin (Dev Mode)',
          role: ROLES.SUPER_ADMIN,
          gymId: null,
          gymName: 'Platform Governance'
        };
        const token = jwt.sign(
          {
            id: superAdmin.id,
            email: superAdmin.email,
            role: superAdmin.role,
            gymId: null,
            fullName: superAdmin.fullName,
            tabId: reqTabId
          },
          secret,
          { expiresIn: '7d' }
        );
        return ApiResponse.success(res, { user: superAdmin, token }, `Welcome back, ${superAdmin.fullName}! (Dev Mode)`);
      }
    }

    return ApiResponse.error(res, 'Database error during authentication', 500);
  }
};

/**
 * Gym Owner authentication handler.
 * Strictly queries `gym_owners` table only.
 * Never authenticates against super_admins.
 */
const executeGymOwnerLogin = async (req, res, next) => {
  const { email, phone, identifier, password, gymSlug, slug } = req.body || {};
  const targetSlug = (gymSlug || slug || '').toLowerCase().trim();
  const rawIdentifier = (identifier || email || phone || '').trim();
  const normalizedEmail = rawIdentifier.toLowerCase();
  const digitsOnly = rawIdentifier.replace(/\D/g, '');
  const last10Digits = digitsOnly.length >= 10 ? digitsOnly.slice(-10) : digitsOnly;
  const secret = process.env.JWT_SECRET || 'fiftyfifty_jwt_super_secret_key_2026';
  const reqTabId = req.headers['x-tab-id'] || req.body?.tabId || null;

  try {
    if (!rawIdentifier) {
      return ApiResponse.error(res, 'Email address or mobile number is required', 400);
    }
    if (!password) {
      return ApiResponse.error(res, 'Password is required', 400);
    }

    // If gymSlug is specified, verify that the gym exists first
    let targetGym = null;
    if (targetSlug) {
      const hyphenatedTargetSlug = targetSlug.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
      const gymQuery = await db.query(
        'SELECT id, name, slug, status FROM gyms WHERE LOWER(slug) = $1 OR LOWER(slug) = $2 OR LOWER(name) = $1 OR LOWER(name) = $2 OR id = $1 LIMIT 1',
        [targetSlug, hyphenatedTargetSlug]
      );
      if (gymQuery.rows.length > 0) {
        targetGym = gymQuery.rows[0];
      }
    }

    const result = await db.query(
      `SELECT go.id, go.email, go.password_hash, go.full_name, go.phone, go.role, go.gym_id, go.status, go.must_change_password, 
              g.name AS gym_name, g.slug AS gym_slug, g.status AS gym_status, g.logo_url AS gym_logo_url 
       FROM gym_owners go 
       LEFT JOIN gyms g ON g.id = go.gym_id 
       WHERE (
         LOWER(go.email) = $1 
         OR LOWER(COALESCE(go.phone, '')) = $1 
         OR LOWER(COALESCE(g.phone, '')) = $1 
         OR LOWER(COALESCE(g.business_contact, '')) = $1 
         OR ($2 <> '' AND (
             REGEXP_REPLACE(COALESCE(go.phone, ''), '[^0-9]', '', 'g') = $2
             OR REGEXP_REPLACE(COALESCE(g.phone, ''), '[^0-9]', '', 'g') = $2
             OR REGEXP_REPLACE(COALESCE(g.business_contact, ''), '[^0-9]', '', 'g') = $2
         ))
         OR ($3 <> '' AND (
             REGEXP_REPLACE(COALESCE(go.phone, ''), '[^0-9]', '', 'g') LIKE '%' || $3
             OR REGEXP_REPLACE(COALESCE(g.phone, ''), '[^0-9]', '', 'g') LIKE '%' || $3
             OR REGEXP_REPLACE(COALESCE(g.business_contact, ''), '[^0-9]', '', 'g') LIKE '%' || $3
         ))
       ) 
       LIMIT 1`,
      [normalizedEmail, digitsOnly, last10Digits]
    );

    if (result.rows.length === 0) {
      return ApiResponse.error(res, 'Invalid email or password', 401);
    }

    const row = result.rows[0];

    // Reject deleted, inactive or unapproved accounts
    if (row.status !== 'active') {
      return ApiResponse.error(res, 'Your Gym Owner account is deactivated or unapproved. Please contact support.', 403);
    }

    // Verify account belongs to active gym if specified
    if (row.gym_status && row.gym_status !== 'active') {
      return ApiResponse.error(res, 'Your gym branch is currently inactive. Please contact support.', 403);
    }

    // Enforce gym ownership when logging in through a specific gym portal
    if (targetGym && row.gym_id !== targetGym.id) {
      return ApiResponse.error(res, 'Access denied: You do not have owner authorization for this specific gym portal.', 403);
    }

    const isMatch = await bcrypt.compare(password, row.password_hash).catch(() => false);
    if (!isMatch) {
      return ApiResponse.error(res, 'Invalid email or password', 401);
    }

    const gymName = row.gym_name || (targetGym ? targetGym.name : 'FiftyFifty Gym');
    const gymSlugValue =
      row.gym_slug ||
      (targetGym ? targetGym.slug : '') ||
      (gymName ? gymName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') : '');

    await db.query(
      'UPDATE gym_owners SET last_login_at = CURRENT_TIMESTAMP WHERE id = $1',
      [row.id]
    );

    const gymOwner = {
      id: row.id,
      email: row.email,
      fullName: row.full_name,
      role: ROLES.GYM_OWNER,
      gymId: row.gym_id,
      gymName,
      gymSlug: gymSlugValue,
      gymLogoUrl: row.gym_logo_url || null,
      mustChangePassword: Boolean(row.must_change_password)
    };

    const token = jwt.sign(
      {
        id: gymOwner.id,
        email: gymOwner.email,
        role: gymOwner.role,
        gymId: gymOwner.gymId,
        gymSlug: gymOwner.gymSlug,
        fullName: gymOwner.fullName,
        tabId: reqTabId
      },
      secret,
      { expiresIn: '7d' }
    );

    return ApiResponse.success(res, { user: gymOwner, token }, `Welcome back, ${gymOwner.fullName}!`);
  } catch (error) {
    console.error('[Gym Owner Login Error]:', error.message);
    const isConnError = error.message?.includes('tenant') || error.message?.includes('timeout') || error.message?.includes('ENOTFOUND') || error.code === 'XX000';

    // In local development, if database is paused / offline, allow graceful local fallback login
    if (process.env.NODE_ENV !== 'production' && isConnError && normalizedEmail) {
      console.warn('[Gym Owner Login] Database offline; resolving credentials via dev store for:', normalizedEmail);
      const inMemOwner = findInMemoryOwner(normalizedEmail);
      const inMemGym = inMemOwner ? findInMemoryGym(inMemOwner.gymId) : findInMemoryGym(targetSlug);
      if (!inMemOwner && !inMemGym) {
        return ApiResponse.error(res, 'Invalid credentials or gym not found', 401);
      }
      const ownerName = inMemOwner?.full_name || inMemOwner?.fullName || 'Gym Owner';
      const gymId = inMemOwner?.gymId || inMemGym?.id || '';
      const gymName = inMemGym?.name || 'Gym';
      const gymSlugValue = inMemGym?.slug || targetSlug || '';

      const devOwner = {
        id: inMemOwner?.id || 'usr_owner_dev_001',
        email: normalizedEmail,
        fullName: ownerName,
        role: ROLES.GYM_OWNER,
        gymId,
        gymName,
        gymSlug: gymSlugValue,
        gymLogoUrl: inMemGym?.logo_url || null,
        mustChangePassword: false
      };
      const token = jwt.sign(
        {
          id: devOwner.id,
          email: devOwner.email,
          role: devOwner.role,
          gymId: devOwner.gymId,
          gymSlug: devOwner.gymSlug,
          fullName: devOwner.fullName,
          tabId: reqTabId
        },
        secret,
        { expiresIn: '7d' }
      );
      return ApiResponse.success(res, { user: devOwner, token }, `Welcome back, ${devOwner.fullName}!`);
    }

    const message = isConnError
      ? 'Database unavailable. If using Supabase, please verify that your project is unpaused in your dashboard.'
      : 'Database error during authentication';
    return ApiResponse.error(res, message, 503);
  }
};

/**
 * Gym Member authentication handler.
 * Queries `members` table for authentic member credentials, with fallback to `users`.
 */
const executeMemberLogin = async (req, res, next) => {
  try {
    const { email, password, gymSlug, slug, memberSlug } = req.body || {};
    const targetGymSlug = (gymSlug || slug || '').toLowerCase().trim();
    const reqTabId = req.headers['x-tab-id'] || req.body?.tabId || null;

    if (!email || !email.trim()) {
      return ApiResponse.error(res, 'Email is required', 400);
    }
    if (!password) {
      return ApiResponse.error(res, 'Password is required', 400);
    }

    const secret = process.env.JWT_SECRET || 'fiftyfifty_jwt_super_secret_key_2026';
    const normalizedEmail = email.toLowerCase().trim();
    const rawIdentifier = (email || '').trim();
    const digitsOnly = rawIdentifier.replace(/\D/g, '');
    const last10Digits = digitsOnly.length >= 10 ? digitsOnly.slice(-10) : digitsOnly;

    // If gym context is provided, resolve and verify the gym
    let targetGym = null;
    if (targetGymSlug) {
      const hyphenatedGymSlug = targetGymSlug.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
      const gymQuery = await db.query(
        'SELECT id, name, slug, status, logo_url FROM gyms WHERE LOWER(slug) = $1 OR LOWER(slug) = $2 OR id = $1 LIMIT 1',
        [targetGymSlug, hyphenatedGymSlug]
      );
      if (gymQuery.rows.length === 0) {
        return ApiResponse.error(res, 'Gym not found', 404);
      }
      targetGym = gymQuery.rows[0];
      if (targetGym.status !== 'active') {
        return ApiResponse.error(res, 'Your gym branch is currently inactive. Please contact support.', 403);
      }
    }

    // 1. Check primary `members` table
    let memQueryText = `
      SELECT 
        m.id, m.email, m.password_hash, m.full_name, m.phone, m.gym_id, m.status, m.slug AS member_slug,
        m.current_plan_name, TO_CHAR(m.join_date, 'YYYY-MM-DD') AS join_date, TO_CHAR(m.expiry_date, 'YYYY-MM-DD') AS expiry_date,
        g.name AS gym_name, g.slug AS gym_slug, g.status AS gym_status, g.logo_url AS gym_logo_url
      FROM members m
      LEFT JOIN gyms g ON g.id = m.gym_id
      WHERE (
        LOWER(COALESCE(m.email, '')) = $1 
        OR LOWER(COALESCE(m.phone, '')) = $1 
        OR ($2 <> '' AND REGEXP_REPLACE(COALESCE(m.phone, ''), '[^0-9]', '', 'g') = $2)
        OR ($3 <> '' AND REGEXP_REPLACE(COALESCE(m.phone, ''), '[^0-9]', '', 'g') LIKE '%' || $3)
      )
    `;
    const memParams = [normalizedEmail, digitsOnly, last10Digits];

    if (targetGym) {
      memParams.push(targetGym.id);
      memQueryText += ` AND m.gym_id = $${memParams.length}`;
    }

    memQueryText += ' LIMIT 1;';

    const memRes = await db.query(memQueryText, memParams);

    if (memRes.rows.length > 0) {
      const row = memRes.rows[0];

      if (row.gym_status && row.gym_status !== 'active') {
        return ApiResponse.error(res, 'Your gym branch is currently inactive. Please contact support.', 403);
      }

      if (['inactive', 'suspended', 'deleted'].includes(String(row.status || '').toLowerCase())) {
        return ApiResponse.error(res, 'Your Member account is inactive. Please contact your gym administrator.', 403);
      }

      // Check memberSlug alignment if supplied
      if (memberSlug) {
        const cleanMemberSlug = memberSlug.toLowerCase().trim();
        const hyphenatedMemberSlug = cleanMemberSlug.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
        if (row.member_slug !== cleanMemberSlug && row.member_slug !== hyphenatedMemberSlug && row.id !== cleanMemberSlug) {
          return ApiResponse.error(res, 'Your member account credentials do not match this dedicated member portal URL', 403);
        }
      }

      const isMatch = await bcrypt.compare(password, row.password_hash).catch(() => false);
      if (!isMatch) {
        return ApiResponse.error(res, 'Invalid email or password', 401);
      }

      await db.query('UPDATE members SET last_login_at = CURRENT_TIMESTAMP WHERE id = $1', [row.id]);

      const memberUser = {
        id: row.id,
        memberId: row.id,
        email: row.email,
        fullName: row.full_name,
        role: ROLES.MEMBER,
        gymId: row.gym_id,
        gymName: row.gym_name || (targetGym ? targetGym.name : 'FiftyFifty Gym'),
        gymSlug: row.gym_slug || (targetGym ? targetGym.slug : ''),
        gymLogoUrl: row.gym_logo_url || (targetGym ? targetGym.logo_url : null),
        memberSlug: row.member_slug || '',
        planName: row.current_plan_name || null,
        joinDate: row.join_date || null,
        expiryDate: row.expiry_date || null
      };

      const token = jwt.sign(
        {
          id: memberUser.id,
          memberId: memberUser.id,
          email: memberUser.email,
          role: memberUser.role,
          gymId: memberUser.gymId,
          gymSlug: memberUser.gymSlug,
          memberSlug: memberUser.memberSlug,
          fullName: memberUser.fullName,
          tabId: reqTabId
        },
        secret,
        { expiresIn: '7d' }
      );

      return ApiResponse.success(res, { user: memberUser, token }, `Welcome, ${memberUser.fullName}!`);
    }

    // If targetGym was specified and member was not found in it, reject cross-gym access
    if (targetGym) {
      return ApiResponse.error(res, 'Invalid email or password for this gym portal', 401);
    }

    // 2. Fallback to `users` table for legacy member records
    const result = await db.query(`
      SELECT u.id, u.email, u.password_hash, u.full_name, u.role, u.gym_id, u.status, g.name AS gym_name, g.slug AS gym_slug
      FROM users u
      LEFT JOIN gyms g ON g.id = u.gym_id
      WHERE (
        LOWER(u.email) = $1 
        OR LOWER(COALESCE(u.phone, '')) = $1 
        OR ($2 <> '' AND REGEXP_REPLACE(COALESCE(u.phone, ''), '[^0-9]', '', 'g') = $2)
        OR ($3 <> '' AND REGEXP_REPLACE(COALESCE(u.phone, ''), '[^0-9]', '', 'g') LIKE '%' || $3)
      ) AND u.role = 'MEMBER'
      LIMIT 1;
    `, [normalizedEmail, digitsOnly, last10Digits]);

    if (result.rows.length === 0) {
      return ApiResponse.error(res, 'Invalid email or password', 401);
    }

    const row = result.rows[0];

    if (row.status !== 'active') {
      return ApiResponse.error(res, 'Your Member account is inactive. Please contact your gym administrator.', 403);
    }

    const isMatch = await bcrypt.compare(password, row.password_hash).catch(() => false);
    if (!isMatch) {
      return ApiResponse.error(res, 'Invalid email or password', 401);
    }

    let memberDetails = null;
    try {
      const legacyMemRes = await db.query(
        'SELECT id, phone, current_plan_name, expiry_date, status, slug FROM members WHERE user_id = $1 OR LOWER(email) = $2 LIMIT 1',
        [row.id, normalizedEmail]
      );
      if (legacyMemRes.rows.length > 0) {
        memberDetails = legacyMemRes.rows[0];
      }
    } catch (_mErr) {
      // Non-fatal if members profile row is missing
    }

    const memberUser = {
      id: row.id,
      memberId: memberDetails?.id || null,
      email: row.email,
      fullName: row.full_name,
      role: ROLES.MEMBER,
      gymId: row.gym_id,
      gymName: row.gym_name || 'FiftyFifty Gym',
      gymSlug: row.gym_slug || '',
      memberSlug: memberDetails?.slug || '',
      planName: memberDetails?.current_plan_name || null,
      expiryDate: memberDetails?.expiry_date || null
    };

    const token = jwt.sign(
      {
        id: memberUser.id,
        email: memberUser.email,
        role: memberUser.role,
        gymId: memberUser.gymId,
        fullName: memberUser.fullName,
        tabId: reqTabId
      },
      secret,
      { expiresIn: '7d' }
    );

    return ApiResponse.success(res, { user: memberUser, token }, `Welcome, ${memberUser.fullName}!`);
  } catch (error) {
    console.error('[Member Login Error]:', error.message);
    return ApiResponse.error(res, 'Database error during authentication', 500);
  }
};

/**
 * Universal login endpoint (/api/auth/login).
 * If portal is specified, routes strictly to corresponding table.
 * If portal is omitted, checks super_admins first, then gym_owners, then members.
 */
const executeUserLogin = async (req, res, next) => {
  const { portal } = req.body || {};
  if (portal) {
    const normalizedPortal = String(portal).toUpperCase();
    if (normalizedPortal === 'SUPER_ADMIN' || normalizedPortal === 'SUPERADMIN') {
      return executeSuperAdminLogin(req, res, next);
    }
    if (normalizedPortal === 'GYM_ADMIN' || normalizedPortal === 'GYM_OWNER' || normalizedPortal === 'ADMIN') {
      return executeGymOwnerLogin(req, res, next);
    }
    if (normalizedPortal === 'MEMBER' || normalizedPortal === 'USER') {
      return executeMemberLogin(req, res, next);
    }
    return ApiResponse.error(res, 'Invalid portal specified', 400);
  }

  // If no portal is provided, detect target table by email or mobile number
  const { email, phone, identifier } = req.body || {};
  const rawIdentifier = (identifier || email || phone || '').trim();
  const normalizedEmail = rawIdentifier.toLowerCase();
  const digitsOnly = rawIdentifier.replace(/\D/g, '');
  const last10Digits = digitsOnly.length >= 10 ? digitsOnly.slice(-10) : digitsOnly;

  if (!rawIdentifier) {
    return ApiResponse.error(res, 'Email address or mobile number is required', 400);
  }

  try {
    const saCheck = await db.query('SELECT id FROM super_admins WHERE LOWER(email) = $1 LIMIT 1', [normalizedEmail]);
    if (saCheck.rows.length > 0) {
      return executeSuperAdminLogin(req, res, next);
    }

    const ownerCheck = await db.query(
      `SELECT go.id FROM gym_owners go
       LEFT JOIN gyms g ON g.id = go.gym_id
       WHERE LOWER(go.email) = $1 
          OR LOWER(COALESCE(go.phone, '')) = $1 
          OR LOWER(COALESCE(g.phone, '')) = $1 
          OR LOWER(COALESCE(g.business_contact, '')) = $1 
          OR ($2 <> '' AND (
              REGEXP_REPLACE(COALESCE(go.phone, ''), '[^0-9]', '', 'g') = $2
              OR REGEXP_REPLACE(COALESCE(g.phone, ''), '[^0-9]', '', 'g') = $2
              OR REGEXP_REPLACE(COALESCE(g.business_contact, ''), '[^0-9]', '', 'g') = $2
          ))
          OR ($3 <> '' AND (
              REGEXP_REPLACE(COALESCE(go.phone, ''), '[^0-9]', '', 'g') LIKE '%' || $3
              OR REGEXP_REPLACE(COALESCE(g.phone, ''), '[^0-9]', '', 'g') LIKE '%' || $3
              OR REGEXP_REPLACE(COALESCE(g.business_contact, ''), '[^0-9]', '', 'g') LIKE '%' || $3
          ))
       LIMIT 1`,
      [normalizedEmail, digitsOnly, last10Digits]
    );
    if (ownerCheck.rows.length > 0) {
      return executeGymOwnerLogin(req, res, next);
    }

    const memberCheck = await db.query(
      `SELECT id FROM members 
       WHERE LOWER(COALESCE(email, '')) = $1 
          OR LOWER(COALESCE(phone, '')) = $1 
          OR ($2 <> '' AND REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g') = $2)
          OR ($3 <> '' AND REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g') LIKE '%' || $3)
       LIMIT 1`,
      [normalizedEmail, digitsOnly, last10Digits]
    );
    if (memberCheck.rows.length > 0) {
      return executeMemberLogin(req, res, next);
    }

    const userCheck = await db.query(
      `SELECT id FROM users 
       WHERE (
         LOWER(email) = $1 
         OR LOWER(COALESCE(phone, '')) = $1 
         OR ($2 <> '' AND REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g') = $2)
         OR ($3 <> '' AND REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g') LIKE '%' || $3)
       ) AND role = $4 
       LIMIT 1`,
      [normalizedEmail, digitsOnly, last10Digits, ROLES.MEMBER]
    );
    if (userCheck.rows.length > 0) {
      return executeMemberLogin(req, res, next);
    }

    return ApiResponse.error(res, 'Invalid email or password', 401);
  } catch (_e) {
    console.error('[User Login DB Check Error]:', _e.message);
    const saEnvEmail = (process.env.SUPERADMIN_EMAIL || 'leopardxtechnology@gmail.com').toLowerCase().trim();
    if (process.env.NODE_ENV !== 'production' && normalizedEmail === saEnvEmail) {
      return executeSuperAdminLogin(req, res, next);
    }
    return ApiResponse.error(res, 'Database error during authentication', 500);
  }
};

/**
 * POST /api/auth/login
 * Universal login endpoint.
 */
router.post('/login', (req, res, next) => executeUserLogin(req, res, next));

/**
 * POST /api/auth/member/login
 * Dedicated Member login endpoint.
 */
router.post('/member/login', (req, res, next) => executeMemberLogin(req, res, next));

/**
 * POST /api/auth/superadmin/login
 * Dedicated Super Admin authentication endpoint.
 * Strictly queries super_admins table.
 */
router.post('/superadmin/login', (req, res, next) => executeSuperAdminLogin(req, res, next));

/**
 * POST /api/auth/admin/login
 * Dedicated Gym Admin / Gym Owner authentication endpoint.
 * Strictly queries gym_owners table.
 */
router.post('/admin/login', (req, res, next) => executeGymOwnerLogin(req, res, next));

/**
 * POST /api/auth/gym/login
 * Dedicated dynamic gym portal login endpoint.
 * Validates email, password, and gymSlug; enforces tenant authorization.
 */
router.post('/gym/login', (req, res, next) => executeGymOwnerLogin(req, res, next));

/**
 * POST /api/auth/setup-password
 * Allows Gym Owners to set their permanent password after temporary login.
 */
router.post('/setup-password', authenticate, async (req, res, next) => {
  try {
    const { newPassword } = req.body || {};

    if (!newPassword || newPassword.length < 8) {
      return ApiResponse.error(res, 'New password must be at least 8 characters long', 400);
    }

    const userId = req.user?.id;
    const userRole = req.user?.role;

    if (userRole === ROLES.GYM_OWNER) {
      const passwordHash = await bcrypt.hash(newPassword, 10);
      await db.query(`
        UPDATE gym_owners 
        SET password_hash = $1, must_change_password = false, updated_at = CURRENT_TIMESTAMP
        WHERE id = $2
      `, [passwordHash, userId]);

      return ApiResponse.success(res, { success: true }, 'Password has been set successfully. You can now use your new password.');
    } else if (userRole === ROLES.SUPER_ADMIN || userRole === ROLES.PLATFORM_ADMIN) {
      const passwordHash = await bcrypt.hash(newPassword, 10);
      await db.query(`
        UPDATE super_admins 
        SET password_hash = $1, updated_at = CURRENT_TIMESTAMP
        WHERE id = $2
      `, [passwordHash, userId]);

      return ApiResponse.success(res, { success: true }, 'Password has been updated successfully.');
    }

    return ApiResponse.error(res, 'Unauthorized to update password', 403);
  } catch (error) {
    next(error);
  }
});

// =============================================================================
// OTP-BASED FORGOT PASSWORD ENDPOINTS
// =============================================================================

/**
 * Helper handler for sending OTP.
 */
const handleSendOtp = async (req, res, next) => {
  try {
    const { email, gymSlug } = req.body || {};

    if (!email || !email.trim()) {
      return ApiResponse.error(res, 'Email address is required', 400);
    }

    const normalizedEmail = email.toLowerCase().trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return ApiResponse.error(res, 'Please provide a valid email address', 400);
    }

    const clientIp = req.ip || req.headers['x-forwarded-for'] || 'unknown';
    const result = await sendPasswordResetOtp({ email: normalizedEmail, clientIp, gymSlug });

    if (!result.success && result.rateLimited) {
      return ApiResponse.error(res, result.message, 429, { remainingSeconds: result.remainingSeconds });
    }

    return ApiResponse.success(res, {
      message: result.message
    }, result.message);
  } catch (error) {
    next(error);
  }
};

/**
 * Helper handler for verifying OTP.
 */
const handleVerifyOtp = async (req, res, next) => {
  try {
    const { email, otp } = req.body || {};

    if (!email || !email.trim()) {
      return ApiResponse.error(res, 'Email address is required', 400);
    }
    if (!otp || !otp.toString().trim()) {
      return ApiResponse.error(res, 'Verification code is required', 400);
    }

    const result = await verifyPasswordResetOtp({ email, otp });

    if (!result.success) {
      const statusCode = result.locked ? 429 : 400;
      return ApiResponse.error(res, result.message, statusCode);
    }

    return ApiResponse.success(res, {
      success: true,
      resetToken: result.resetToken
    }, 'Verification code confirmed successfully.');
  } catch (error) {
    next(error);
  }
};

/**
 * Helper handler for resetting password with verified OTP token.
 */
const handleResetPasswordWithOtp = async (req, res, next) => {
  try {
    const { email, resetToken, token, newPassword, password } = req.body || {};
    const effectiveToken = resetToken || token;
    const effectivePassword = newPassword || password;

    if (!email || !email.trim()) {
      return ApiResponse.error(res, 'Email address is required', 400);
    }
    if (!effectiveToken || !effectiveToken.trim()) {
      return ApiResponse.error(res, 'Verification token is required. Please verify your OTP again.', 400);
    }
    if (!effectivePassword || effectivePassword.length < 8) {
      return ApiResponse.error(res, 'New password must be at least 8 characters long', 400);
    }

    const result = await resetPasswordWithOtpToken({
      email: email.trim(),
      resetToken: effectiveToken.trim(),
      newPassword: effectivePassword
    });

    if (!result.success) {
      return ApiResponse.error(res, result.message, 400);
    }

    return ApiResponse.success(res, {
      success: true
    }, 'Password Reset Successfully!');
  } catch (error) {
    next(error);
  }
};

/**
 * Helper handler for sending Password Change OTP.
 */
const handleSendPasswordChangeOtp = async (req, res, next) => {
  try {
    const { email } = req.body || {};

    if (!email || !email.trim()) {
      return ApiResponse.error(res, 'Email address is required', 400);
    }

    const normalizedEmail = email.toLowerCase().trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return ApiResponse.error(res, 'Please provide a valid email address', 400);
    }

    const clientIp = req.ip || req.headers['x-forwarded-for'] || 'unknown';
    const result = await sendPasswordChangeOtp({ email: normalizedEmail, clientIp });

    if (!result.success && result.rateLimited) {
      return ApiResponse.error(res, result.message, 429, { remainingSeconds: result.remainingSeconds });
    }

    return ApiResponse.success(res, {
      message: result.message
    }, result.message);
  } catch (error) {
    if (error.statusCode) {
      return ApiResponse.error(res, error.message, error.statusCode, error.data);
    }
    next(error);
  }
};

/**
 * POST /api/auth/otp/send & aliases (/send-otp, /forgot-password, /gym/forgot-password, /member/forgot-password)
 * Step 1: Request 6-digit OTP code sent via Brevo for Forgot Password.
 * Replaces old reset link flow completely: NO password reset URLs or tokens are sent in emails.
 */
router.post('/otp/send', handleSendOtp);
router.post('/send-otp', handleSendOtp);
router.post('/forgot-password', handleSendOtp);
router.post('/gym/forgot-password', handleSendOtp);

/**
 * POST /api/auth/otp/send-password-change & /api/auth/send-password-change-otp
 * Request 6-digit OTP code sent via Brevo specifically for Password Change requests.
 */
router.post('/otp/send-password-change', handleSendPasswordChangeOtp);
router.post('/send-password-change-otp', handleSendPasswordChangeOtp);

/**
 * POST /api/auth/otp/verify & /api/auth/verify-otp
 * Step 2: Validate 6-digit OTP code and retrieve single-use resetToken.
 */
router.post('/otp/verify', handleVerifyOtp);
router.post('/verify-otp', handleVerifyOtp);

/**
 * POST /api/auth/otp/reset-password & /api/auth/reset-password-otp
 * Step 3: Set permanent new password using verified resetToken.
 */
router.post('/otp/reset-password', handleResetPasswordWithOtp);
router.post('/reset-password-otp', handleResetPasswordWithOtp);

/**
 * GET /api/auth/member/portal-details/:gymSlug/:memberSlug
 * Fetches branded gym and member profile details for dynamic member login & setup screens.
 */
router.get('/member/portal-details/:gymSlug/:memberSlug', async (req, res, next) => {
  try {
    const { gymSlug, memberSlug } = req.params;
    if (!gymSlug || !memberSlug) {
      return ApiResponse.error(res, 'Gym slug and member slug are required', 400);
    }

    const cleanGymSlug = gymSlug.toLowerCase().trim();
    const hyphenatedGymSlug = cleanGymSlug.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

    const gymResult = await db.query(`
      SELECT id, name, slug, logo_url, status
      FROM gyms
      WHERE LOWER(slug) = $1 OR LOWER(slug) = $2 OR id = $1
      LIMIT 1;
    `, [cleanGymSlug, hyphenatedGymSlug]);

    if (gymResult.rows.length === 0) {
      return ApiResponse.error(res, `Gym "${gymSlug}" was not found`, 404);
    }
    const gym = gymResult.rows[0];

    const cleanMemberSlug = memberSlug.toLowerCase().trim();
    const hyphenatedMemberSlug = cleanMemberSlug.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

    const memberResult = await db.query(`
      SELECT 
        m.id, m.full_name, m.email, m.phone, m.slug, m.status,
        m.current_plan_name, m.invitation_status,
        TO_CHAR(m.join_date, 'YYYY-MM-DD') AS join_date,
        TO_CHAR(m.expiry_date, 'YYYY-MM-DD') AS expiry_date,
        m.password_hash
      FROM members m
      WHERE m.gym_id = $1 AND (LOWER(m.slug) = $2 OR LOWER(m.slug) = $3 OR m.id = $2)
      LIMIT 1;
    `, [gym.id, cleanMemberSlug, hyphenatedMemberSlug]);

    if (memberResult.rows.length === 0) {
      return ApiResponse.error(res, `Member "${memberSlug}" was not found for this gym`, 404);
    }
    const member = memberResult.rows[0];

    return ApiResponse.success(res, {
      gym: {
        id: gym.id,
        name: gym.name,
        slug: gym.slug,
        logoUrl: gym.logo_url,
        status: gym.status
      },
      member: {
        id: member.id,
        fullName: member.full_name,
        name: member.full_name,
        slug: member.slug,
        email: member.email,
        plan: member.current_plan_name,
        joinDate: member.join_date,
        expiryDate: member.expiry_date,
        status: member.status,
        invitationStatus: member.invitation_status,
        hasSetPassword: !!(member.password_hash && !member.password_hash.startsWith('MUST_CHANGE_'))
      }
    }, 'Member portal details retrieved successfully');
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/auth/member/setup-password
 * Handles account activation and permanent password configuration from Brevo invitation link.
 */
router.post('/member/setup-password', async (req, res, next) => {
  try {
    const { token, newPassword } = req.body || {};

    if (!token || !token.trim()) {
      return ApiResponse.error(res, 'Activation token is required', 400);
    }
    if (!newPassword || newPassword.length < 8) {
      return ApiResponse.error(res, 'Password must be at least 8 characters long', 400);
    }

    const tokenHash = crypto.createHash('sha256').update(token.trim()).digest('hex');

    const tokenResult = await db.query(`
      SELECT 
        t.id AS token_id, t.user_id, t.expires_at, t.used_at,
        m.id AS member_id, m.email, m.full_name, m.slug AS member_slug, m.gym_id,
        g.slug AS gym_slug, g.name AS gym_name
      FROM password_reset_tokens t
      INNER JOIN members m ON m.id = t.user_id
      INNER JOIN gyms g ON g.id = m.gym_id
      WHERE t.token_hash = $1
      ORDER BY t.created_at DESC
      LIMIT 1;
    `, [tokenHash]);

    if (tokenResult.rows.length === 0) {
      return ApiResponse.error(res, 'Invalid or unrecognized activation link. Please contact your gym administrator.', 400);
    }

    const tokenRow = tokenResult.rows[0];

    if (tokenRow.used_at) {
      return ApiResponse.error(res, 'This activation link has already been used. Please log in with your password.', 400);
    }

    if (new Date(tokenRow.expires_at) < new Date()) {
      return ApiResponse.error(res, 'This activation link has expired. Please request a new invitation from your gym.', 400);
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);

    await db.query(`
      UPDATE members
      SET 
        password_hash = $1,
        must_change_password = false,
        invitation_status = 'accepted',
        status = 'active',
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $2
    `, [passwordHash, tokenRow.member_id]);

    await db.query(
      'UPDATE password_reset_tokens SET used_at = CURRENT_TIMESTAMP WHERE id = $1',
      [tokenRow.token_id]
    );

    return ApiResponse.success(res, {
      success: true,
      gymSlug: tokenRow.gym_slug,
      memberSlug: tokenRow.member_slug
    }, 'Your password has been successfully configured. You can now sign in.');
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/auth/member/forgot-password
 * Password reset request for Member. Dispatches secure 6-digit OTP via Brevo.
 */
router.post('/member/forgot-password', handleSendOtp);

/**
 * POST /api/auth/member/reset-password
 * Handles password reset for gym members.
 */
router.post('/member/reset-password', async (req, res, next) => {
  try {
    const { token, newPassword } = req.body || {};

    if (!token || !token.trim()) {
      return ApiResponse.error(res, 'Reset token is required', 400);
    }
    if (!newPassword || newPassword.length < 8) {
      return ApiResponse.error(res, 'Password must be at least 8 characters long', 400);
    }

    const tokenHash = crypto.createHash('sha256').update(token.trim()).digest('hex');

    const tokenResult = await db.query(`
      SELECT 
        t.id AS token_id, t.user_id, t.expires_at, t.used_at,
        m.id AS member_id, m.email, m.slug AS member_slug,
        g.slug AS gym_slug
      FROM password_reset_tokens t
      INNER JOIN members m ON m.id = t.user_id
      INNER JOIN gyms g ON g.id = m.gym_id
      WHERE t.token_hash = $1
      ORDER BY t.created_at DESC
      LIMIT 1;
    `, [tokenHash]);

    if (tokenResult.rows.length === 0) {
      return ApiResponse.error(res, 'Invalid or expired password reset link. Please request a new one.', 400);
    }

    const tokenRow = tokenResult.rows[0];

    if (tokenRow.used_at) {
      return ApiResponse.error(res, 'This password reset link has already been used. Please request a new one.', 400);
    }

    if (new Date(tokenRow.expires_at) < new Date()) {
      return ApiResponse.error(res, 'This password reset link has expired. Please request a new one.', 400);
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);

    await db.query(
      'UPDATE members SET password_hash = $1, must_change_password = false, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
      [passwordHash, tokenRow.member_id]
    );

    await db.query(
      'UPDATE password_reset_tokens SET used_at = CURRENT_TIMESTAMP WHERE id = $1',
      [tokenRow.token_id]
    );

    return ApiResponse.success(res, {
      success: true,
      gymSlug: tokenRow.gym_slug,
      memberSlug: tokenRow.member_slug
    }, 'Your password has been reset successfully. Please sign in with your new password.');
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/auth/verify-reset-token
 * Validates a reset token without consuming it.
 * Queries password_reset_tokens joined with super_admins, gym_owners, and members.
 */
router.get('/verify-reset-token', async (req, res, next) => {
  try {
    const { token } = req.query || {};

    if (!token || !token.trim()) {
      return ApiResponse.error(res, 'Reset token is required', 400);
    }

    const tokenHash = crypto.createHash('sha256').update(token.trim()).digest('hex');

    let row = null;
    try {
      const result = await db.query(`
        SELECT 
          t.id, t.user_id, t.expires_at, t.used_at,
          sa.id AS sa_id, sa.email AS sa_email,
          go.id AS go_id, go.email AS go_email, go.gym_id,
          g.slug AS gym_slug, g.name AS gym_name,
          m.id AS m_id, m.email AS m_email, m.slug AS m_slug,
          gm.slug AS m_gym_slug, gm.name AS m_gym_name
        FROM password_reset_tokens t
        LEFT JOIN super_admins sa ON sa.id = t.user_id
        LEFT JOIN gym_owners go ON go.id = t.user_id
        LEFT JOIN gyms g ON g.id = go.gym_id
        LEFT JOIN members m ON m.id = t.user_id
        LEFT JOIN gyms gm ON gm.id = m.gym_id
        WHERE t.token_hash = $1
        ORDER BY t.created_at DESC
        LIMIT 1;
      `, [tokenHash]);

      if (result.rows.length > 0) {
        row = result.rows[0];
      }
    } catch (dbErr) {
      console.warn('[verify-reset-token] DB query error:', dbErr.message);
    }

    if (!row) {
      const inMem = validateInMemoryToken(token.trim());
      if (inMem && inMem.valid) {
        return ApiResponse.success(res, {
          valid: true,
          email: inMem.data.email,
          userType: 'GYM_OWNER',
          gymSlug: inMem.data.gymSlug || '',
          gymName: inMem.data.gymName || ''
        }, 'Token is valid');
      } else if (inMem && inMem.reason === 'used') {
        return ApiResponse.error(res, 'This password setup link has already been used. Please request a new one.', 400);
      } else if (inMem && inMem.reason === 'expired') {
        return ApiResponse.error(res, 'This password setup link has expired. Please request a new one.', 400);
      }
      return ApiResponse.error(res, 'Invalid or unrecognized password setup token.', 400);
    }
    if (row.used_at) {
      return ApiResponse.error(res, 'This password setup link has already been used. Please request a new one.', 400);
    }

    if (new Date(row.expires_at) < new Date()) {
      return ApiResponse.error(res, 'This password setup link has expired. Please request a new one.', 400);
    }

    const userEmail = row.sa_email || row.go_email || row.m_email;
    let userType = 'SUPER_ADMIN';
    if (row.go_id) userType = 'GYM_OWNER';
    if (row.m_id) userType = 'MEMBER';

    return ApiResponse.success(res, {
      valid: true,
      email: userEmail,
      userType,
      gymSlug: row.gym_slug || row.m_gym_slug || '',
      memberSlug: row.m_slug || '',
      gymName: row.gym_name || row.m_gym_name || ''
    }, 'Token is valid');
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/auth/reset-password
 * Step B & C: Validate single-use token, hash new password with bcrypt, update respective user table, and invalidate token.
 */
router.post('/reset-password', async (req, res, next) => {
  try {
    const { token, newPassword } = req.body || {};

    if (!token || !token.trim()) {
      return ApiResponse.error(res, 'Reset token is required', 400);
    }
    if (!newPassword || newPassword.length < 8) {
      return ApiResponse.error(res, 'Password must be at least 8 characters long', 400);
    }

    const tokenHash = crypto.createHash('sha256').update(token.trim()).digest('hex');

    // 1. Query token joined with super_admins, gym_owners, and members
    let tokenRow = null;
    try {
      const tokenResult = await db.query(`
        SELECT 
          t.id, t.user_id, t.expires_at, t.used_at,
          sa.id AS sa_id, sa.email AS sa_email,
          go.id AS go_id, go.email AS go_email, go.gym_id,
          g.slug AS gym_slug, g.name AS gym_name,
          m.id AS m_id, m.email AS m_email, m.slug AS m_slug,
          gm.slug AS m_gym_slug, gm.name AS m_gym_name
        FROM password_reset_tokens t
        LEFT JOIN super_admins sa ON sa.id = t.user_id
        LEFT JOIN gym_owners go ON go.id = t.user_id
        LEFT JOIN gyms g ON g.id = go.gym_id
        LEFT JOIN members m ON m.id = t.user_id
        LEFT JOIN gyms gm ON gm.id = m.gym_id
        WHERE t.token_hash = $1
        ORDER BY t.created_at DESC
        LIMIT 1;
      `, [tokenHash]);

      if (tokenResult.rows.length > 0) {
        tokenRow = tokenResult.rows[0];
      }
    } catch (dbErr) {
      console.warn('[reset-password] DB query error:', dbErr.message);
    }

    if (!tokenRow) {
      const inMemRes = await consumeInMemoryToken(token.trim(), newPassword);
      if (inMemRes && inMemRes.success) {
        return ApiResponse.success(
          res,
          {
            success: true,
            userType: 'GYM_OWNER',
            gymSlug: inMemRes.gymSlug || '',
            memberSlug: ''
          },
          'Your password has been set successfully. Please sign in with your new password.'
        );
      } else if (inMemRes && inMemRes.reason === 'used') {
        return ApiResponse.error(res, 'This password setup link has already been used. Please request a new one.', 400);
      } else if (inMemRes && inMemRes.reason === 'expired') {
        return ApiResponse.error(res, 'This password setup link has expired. Please request a new one.', 400);
      }
      return ApiResponse.error(res, 'Invalid or expired password setup link. Please request a new one.', 400);
    }

    // Check single-use
    if (tokenRow.used_at) {
      return ApiResponse.error(res, 'This password setup link has already been used. Please request a new one.', 400);
    }

    // Check expiration
    if (new Date(tokenRow.expires_at) < new Date()) {
      return ApiResponse.error(res, 'This password setup link has expired. Please request a new one.', 400);
    }

    // 2. Hash new password with bcrypt
    const passwordHash = await bcrypt.hash(newPassword, 10);

    // 3. Update appropriate table based on user type
    if (tokenRow.sa_id) {
      await db.query(
        'UPDATE super_admins SET password_hash = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
        [passwordHash, tokenRow.user_id]
      );
      console.log(`[Auth] Super Admin password reset successfully for user ID ${tokenRow.user_id}`);
    } else if (tokenRow.go_id) {
      await db.query(
        'UPDATE gym_owners SET password_hash = $1, must_change_password = false, invitation_status = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $3',
        [passwordHash, 'accepted', tokenRow.user_id]
      );
      if (tokenRow.gym_id) {
        await db.query(
          'UPDATE gyms SET invitation_status = $1 WHERE id = $2',
          ['accepted', tokenRow.gym_id]
        );
      }
      console.log(`[Auth] Gym Owner password setup successfully for user ID ${tokenRow.user_id}`);
    } else if (tokenRow.m_id) {
      await db.query(
        'UPDATE members SET password_hash = $1, must_change_password = false, invitation_status = $2, status = $3, updated_at = CURRENT_TIMESTAMP WHERE id = $4',
        [passwordHash, 'accepted', 'active', tokenRow.user_id]
      );
      console.log(`[Auth] Member password setup/reset successfully for user ID ${tokenRow.user_id}`);
    }

    // 4. Invalidate the reset token immediately (single-use enforcement)
    await db.query(
      'UPDATE password_reset_tokens SET used_at = CURRENT_TIMESTAMP WHERE id = $1',
      [tokenRow.id]
    );

    return ApiResponse.success(
      res,
      {
        success: true,
        userType: tokenRow.sa_id ? 'SUPER_ADMIN' : (tokenRow.go_id ? 'GYM_OWNER' : 'MEMBER'),
        gymSlug: tokenRow.gym_slug || tokenRow.m_gym_slug || '',
        memberSlug: tokenRow.m_slug || ''
      },
      'Your password has been set successfully. Please sign in with your new password.'
    );
  } catch (error) {
    next(error);
  }
});

// In-memory OTP cache for instant lookup & fallback
const activeOtpStore = new Map();

/**
 * GET /api/auth/profile
 * Retrieves enriched profile details for the authenticated user (including gym information).
 */
router.get('/profile', authenticate, async (req, res, next) => {
  try {
    const userId = req.user.id;
    const userEmail = (req.user.email || '').toLowerCase().trim();

    // 1. Check gym_owners table
    const ownerRes = await db.query(`
      SELECT go.id, go.email, go.full_name AS "fullName", go.phone, go.role, go.status,
             go.invitation_status AS "invitationStatus",
             TO_CHAR(go.created_at, 'YYYY-MM-DD') AS "createdAt",
             g.id AS "gymId", g.name AS "gymName", g.slug AS "gymSlug", g.logo_url AS "gymLogoUrl",
             g.address AS "gymAddress", g.city AS "gymCity", g.state AS "gymState", g.postal_code AS "gymPostalCode",
             g.phone AS "gymPhone", g.email AS "gymEmail"
      FROM gym_owners go
      LEFT JOIN gyms g ON g.id = go.gym_id
      WHERE go.id = $1 OR LOWER(go.email) = $2
      LIMIT 1;
    `, [userId, userEmail]);

    if (ownerRes.rows.length > 0) {
      const owner = ownerRes.rows[0];
      return ApiResponse.success(res, {
        id: owner.id,
        email: owner.email,
        fullName: owner.fullName,
        phone: owner.phone,
        role: 'Gym Owner',
        status: owner.status,
        createdAt: owner.createdAt,
        gym: {
          id: owner.gymId,
          name: owner.gymName || 'FiftyFifty Gym',
          slug: owner.gymSlug,
          logoUrl: owner.gymLogoUrl,
          address: owner.gymAddress,
          city: owner.gymCity,
          state: owner.gymState,
          postalCode: owner.gymPostalCode,
          phone: owner.gymPhone,
          email: owner.gymEmail
        }
      }, 'Owner profile retrieved');
    }

    // Fallback to basic session user
    return ApiResponse.success(res, {
      id: req.user.id,
      email: req.user.email,
      fullName: req.user.fullName || 'Gym Owner',
      role: 'Gym Owner',
      gym: {
        id: req.user.gymId,
        name: req.user.gymName || 'FiftyFifty Gym'
      }
    }, 'User profile retrieved');
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/auth/send-password-otp
 * Generates and emails a 6-digit verification code to the authenticated owner's email.
 */
router.post('/send-password-otp', authenticate, async (req, res, next) => {
  try {
    const userId = req.user.id;
    let userEmail = (req.user.email || '').toLowerCase().trim();
    let recipientName = req.user.fullName || 'Gym Owner';

    // Verify user in gym_owners or users
    const ownerRes = await db.query(
      'SELECT id, email, full_name AS "fullName" FROM gym_owners WHERE id = $1 OR LOWER(email) = $2 LIMIT 1',
      [userId, userEmail]
    );

    if (ownerRes.rows.length > 0) {
      userEmail = ownerRes.rows[0].email;
      recipientName = ownerRes.rows[0].fullName || recipientName;
    }

    if (!userEmail) {
      return ApiResponse.error(res, 'No verified email address found for this account', 400);
    }

    // Rate limiting: 1 request every 30 seconds
    const rateLimitKey = `otp_rate_${userId}`;
    if (activeOtpStore.has(rateLimitKey)) {
      const remainingSeconds = Math.ceil((activeOtpStore.get(rateLimitKey) - Date.now()) / 1000);
      if (remainingSeconds > 0) {
        return ApiResponse.error(res, `Please wait ${remainingSeconds} seconds before requesting a new verification code`, 429);
      }
    }

    // Generate secure 6-digit numeric OTP
    const otp = Math.floor(100000 + crypto.randomInt(900000)).toString();
    const tokenHash = crypto.createHash('sha256').update(`${userId}:${otp}`).digest('hex');
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    // Store in database
    try {
      await db.query(
        'UPDATE password_reset_tokens SET used_at = CURRENT_TIMESTAMP WHERE user_id = $1 AND used_at IS NULL',
        [userId]
      );
      await db.query(
        'INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
        [userId, tokenHash, expiresAt]
      );
    } catch (dbErr) {
      console.warn('[OTP Notice] Token table write notice:', dbErr.message);
    }

    // Store in active in-memory cache
    activeOtpStore.set(`otp_${userId}`, {
      tokenHash,
      expiresAt: expiresAt.getTime(),
      email: userEmail
    });
    activeOtpStore.set(rateLimitKey, Date.now() + 30 * 1000);

    // Send transactional email via Brevo
    const emailResult = await sendPasswordChangeOtpEmail({
      to: userEmail,
      recipientName,
      otp,
      expiryMinutes: 10
    });

    const maskedEmail = userEmail.replace(/^(.)(.*)(@.*)$/, (_, a, b, c) => `${a}***${c}`);

    if (emailResult.success) {
      return ApiResponse.success(res, {
        sent: true,
        email: maskedEmail,
        expiresInSeconds: 600
      }, `Verification code sent to ${maskedEmail}`);
    } else {
      return ApiResponse.error(res, `Failed to dispatch email via Brevo: ${emailResult.error || emailResult.message || 'Delivery error'}`, 502);
    }
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/auth/change-password-with-otp
 * Validates the 6-digit OTP and updates the owner's password hash.
 */
router.post('/change-password-with-otp', authenticate, async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { otp, newPassword } = req.body || {};

    if (!otp || !String(otp).trim()) {
      return ApiResponse.error(res, 'Verification OTP is required', 400);
    }

    if (!newPassword || String(newPassword).length < 8) {
      return ApiResponse.error(res, 'New password must be at least 8 characters long', 400);
    }

    const cleanOtp = String(otp).trim();
    const tokenHash = crypto.createHash('sha256').update(`${userId}:${cleanOtp}`).digest('hex');

    // 1. Verify OTP in DB or in-memory store
    let isValid = false;

    // Check DB
    try {
      const tokenRes = await db.query(`
        SELECT id FROM password_reset_tokens 
        WHERE user_id = $1 AND token_hash = $2 AND used_at IS NULL AND expires_at > CURRENT_TIMESTAMP
        LIMIT 1;
      `, [userId, tokenHash]);

      if (tokenRes.rows.length > 0) {
        isValid = true;
        await db.query('UPDATE password_reset_tokens SET used_at = CURRENT_TIMESTAMP WHERE id = $1', [tokenRes.rows[0].id]);
      }
    } catch (_dbErr) {}

    // Check in-memory store fallback
    if (!isValid) {
      const memEntry = activeOtpStore.get(`otp_${userId}`);
      if (memEntry && memEntry.tokenHash === tokenHash && memEntry.expiresAt > Date.now()) {
        isValid = true;
        activeOtpStore.delete(`otp_${userId}`);
      }
    }

    if (!isValid) {
      return ApiResponse.error(res, 'Invalid or expired verification code. Please request a new one.', 400);
    }

    // 2. Hash new password
    const passwordHash = await bcrypt.hash(newPassword, 10);

    // 3. Update password in gym_owners and users
    try {
      await db.query(
        'UPDATE gym_owners SET password_hash = $1, must_change_password = false, updated_at = CURRENT_TIMESTAMP WHERE id = $2 OR LOWER(email) = LOWER($3)',
        [passwordHash, userId, req.user.email || '']
      );
      await db.query(
        'UPDATE users SET password_hash = $1, must_change_password = false, updated_at = CURRENT_TIMESTAMP WHERE id = $2 OR LOWER(email) = LOWER($3)',
        [passwordHash, userId, req.user.email || '']
      ).catch(() => {});
    } catch (updateErr) {
      console.error('[Password Update Error]:', updateErr.message);
      return ApiResponse.error(res, 'Failed to update password in database', 500);
    }

    activeOtpStore.delete(`otp_${userId}`);

    return ApiResponse.success(res, { updated: true }, 'Password has been updated successfully! Please use your new password next time you log in.');
  } catch (error) {
    next(error);
  }
});

router.get('/me', authenticate, (req, res) => {
  return ApiResponse.success(res, { user: req.user }, 'User profile retrieved');
});

export default router;
