/**
 * Member Service
 * Encapsulates calculation, sequential ID generation, and formatting for gym members.
 */

import db from '../config/db.js';

/**
 * Calculates membership end date from start date and duration in months (or days).
 * @param {string|Date} startDate - Format YYYY-MM-DD
 * @param {number} durationMonths - e.g. 1, 3, 6, 12
 * @returns {string} Format YYYY-MM-DD
 */
export const calculateEndDate = (startDate, durationMonths = 1) => {
  const start = startDate ? new Date(startDate) : new Date();
  if (isNaN(start.getTime())) {
    return new Date().toISOString().split('T')[0];
  }

  const months = parseInt(durationMonths, 10) || 1;
  const end = new Date(start);
  end.setMonth(end.getMonth() + months);

  // Handle day overflow (e.g. Jan 31 + 1 month)
  if (end.getDate() !== start.getDate()) {
    end.setDate(0);
  }

  return end.toISOString().split('T')[0];
};

/**
 * Auto-generates the next sequential numeric Member ID for a given gym (e.g. 59842, 59843...).
 * Strictly numeric, incremented by 1 from the highest existing ID in that gym.
 * Falls back to 1001 if no prior numeric IDs exist.
 * @param {string} gymId
 * @returns {Promise<string>}
 */
export const getNextCustomMemberId = async (gymId) => {
  try {
    const res = await db.query(
      `SELECT id FROM members WHERE gym_id = $1`,
      [gymId]
    );

    if (res.rows.length > 0) {
      const numbers = res.rows
        .map((r) => {
          if (!r.id) return null;
          if (/^\d+$/.test(String(r.id).trim())) {
            return parseInt(String(r.id).trim(), 10);
          }
          const m = String(r.id).match(/\d+/);
          return m ? parseInt(m[0], 10) : null;
        })
        .filter((n) => n !== null && !isNaN(n) && n > 0);

      if (numbers.length > 0) {
        const highest = Math.max(...numbers);
        return String(highest + 1);
      }
    }
  } catch (_e) {
    // Database fallback
  }

  return '1001';
};

/**
 * Auto-generates the next sequential receipt number.
 * Checks both `members` (for the gym) and `membership_receipts` (globally unique)
 * so renewals never collide with existing receipt numbers.
 * @param {string} gymId
 * @param {object} dbClient
 * @returns {Promise<string>}
 */
export const getNextReceiptNumber = async (gymId, dbClient = db) => {
  const numbers = [];

  try {
    const memRes = await dbClient.query(
      `SELECT id, receipt_number FROM members WHERE gym_id = $1`,
      [gymId]
    );
    for (const r of memRes.rows) {
      for (const raw of [r.id, r.receipt_number]) {
        if (raw && /^\d+$/.test(String(raw).trim())) {
          const n = parseInt(String(raw).trim(), 10);
          if (n > 0 && n < 2147483647) numbers.push(n);
        }
      }
    }
  } catch (_e) {
    // Fallback below
  }

  try {
    const rcpRes = await dbClient.query(
      `SELECT receipt_number FROM membership_receipts WHERE gym_id = $1 AND receipt_number ~ '^[0-9]+$'`,
      [gymId]
    );
    for (const r of rcpRes.rows) {
      const n = parseInt(String(r.receipt_number).trim(), 10);
      if (n > 0 && n < 2147483647) numbers.push(n);
    }
  } catch (_e) {
    // Fallback
  }

  if (numbers.length > 0) {
    let candidate = Math.max(...numbers) + 1;
    // Ensure global uniqueness on membership_receipts.receipt_number
    for (let attempt = 0; attempt < 20; attempt++) {
      try {
        const exists = await dbClient.query(
          `SELECT 1 FROM membership_receipts WHERE receipt_number = $1 LIMIT 1`,
          [String(candidate)]
        );
        if (exists.rows.length === 0) break;
        candidate += 1;
      } catch (_e) {
        break;
      }
    }
    return String(candidate);
  }

  return getNextCustomMemberId(gymId);
};

/**
 * Computes effective member status and daysLeft from expiry_date.
 * @param {object} row
 * @returns {{ status: string, daysLeft: number }}
 */
export const computeEffectiveMemberStatus = (row) => {
  const rawStatus = String(row.status || 'active').toLowerCase();
  const expiryRaw = row.expiryDate || row.expiry_date;

  if (rawStatus === 'inactive' || rawStatus === 'suspended') {
    return { status: rawStatus, daysLeft: 0 };
  }

  if (!expiryRaw) {
    return { status: rawStatus, daysLeft: 0 };
  }

  const expiryStr = String(expiryRaw).split('T')[0];
  const todayStr = new Date().toISOString().split('T')[0];

  const expiryMs = new Date(`${expiryStr}T00:00:00Z`).getTime();
  const todayMs = new Date(`${todayStr}T00:00:00Z`).getTime();

  if (isNaN(expiryMs) || isNaN(todayMs)) {
    return { status: rawStatus, daysLeft: 0 };
  }

  const diffDays = Math.ceil((expiryMs - todayMs) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) {
    return { status: 'expired', daysLeft: 0 };
  }
  if (diffDays <= 5) {
    return { status: 'expiring_soon', daysLeft: diffDays };
  }
  return { status: 'active', daysLeft: diffDays };
};

/**
 * Lightweight DB sync to mark past-due members and subscriptions as expired.
 * @param {string} gymId
 */
export const syncExpiredStatusesForGym = async (gymId) => {
  if (!gymId) return;
  try {
    await db.query(
      `UPDATE members
       SET status = 'expired', updated_at = CURRENT_TIMESTAMP
       WHERE gym_id = $1
         AND expiry_date IS NOT NULL
         AND expiry_date < CURRENT_DATE
         AND LOWER(COALESCE(status, 'active')) NOT IN ('expired', 'inactive', 'suspended')`,
      [gymId]
    );
    await db.query(
      `UPDATE member_subscriptions
       SET status = 'EXPIRED', updated_at = CURRENT_TIMESTAMP
       WHERE gym_id = $1
         AND end_date < CURRENT_DATE
         AND UPPER(COALESCE(status, 'ACTIVE')) = 'ACTIVE'`,
      [gymId]
    );
  } catch (_e) {
    // Non-fatal if columns or tables not yet migrated
  }
};

/**
 * Formats a member row to ensure all Excel alignment fields are present with sensible defaults.
 * @param {object} row
 * @returns {object}
 */
export const formatMemberResponse = (row) => {
  const total = parseFloat(row.totalAmount || row.total_amount || 0);
  const paid = parseFloat(row.paidAmount || row.paid_amount || total);
  const balance = row.balanceAmount !== undefined && row.balanceAmount !== null
    ? parseFloat(row.balanceAmount)
    : (row.balance_amount !== undefined && row.balance_amount !== null ? parseFloat(row.balance_amount) : Math.max(0, total - paid));

  // Determine customMemberId: pure number format
  let customId = row.customMemberId || row.custom_member_id;
  if (!customId && row.id) {
    if (/^\d+$/.test(String(row.id).trim())) {
      customId = String(row.id).trim();
    } else {
      const numMatch = String(row.id).match(/\d+/);
      customId = numMatch ? numMatch[0] : row.id;
    }
  }

  const receiptNo = row.receiptNumber || row.receipt_number || customId || (row.id ? String(row.id).replace(/\D/g, '') : '');
  const { status: effectiveStatus, daysLeft } = computeEffectiveMemberStatus(row);

  return {
    id: row.id,
    customMemberId: customId || '1001',
    name: row.name || row.full_name || '',
    paymentDate: row.paymentDate || row.payment_date || row.joinDate || row.join_date || new Date().toISOString().split('T')[0],
    joinDate: row.joinDate || row.join_date || new Date().toISOString().split('T')[0],
    firstJoinDate: row.firstJoinDate || row.first_join_date || row.joinDate || row.join_date || new Date().toISOString().split('T')[0],
    expiryDate: row.expiryDate || row.expiry_date || null,
    durationMonths: parseInt(row.durationMonths || row.duration_months || 1, 10),
    membershipType: row.membershipType || row.membership_type || row.plan || row.current_plan_name || 'Gym + cardio',
    totalAmount: total,
    paidAmount: paid,
    balanceAmount: balance,
    receiptNumber: receiptNo,
    phone: row.phone || '',
    email: row.email || '',
    slug: row.slug || '',
    plan: row.plan || row.current_plan_name || 'Gym + cardio',
    planId: row.planId || row.current_plan_id || null,
    status: effectiveStatus,
    daysLeft,
    planCount: row.planCount !== undefined ? parseInt(row.planCount, 10) : (row.plan_count !== undefined ? parseInt(row.plan_count, 10) : undefined),
    visits: row.visits || row.total_visits || 0,
    invitationStatus: row.invitationStatus || row.invitation_status || 'pending',
    invitationSentAt: row.invitationSentAt || row.invitation_sent_at || null,
    createdAt: row.createdAt || row.created_at || new Date().toISOString()
  };
};

/**
 * PostgreSQL ORDER BY clause for queries aliased as `members m`.
 * Sorts members strictly by numeric Member ID ascending (1, 2, 3, ..., 100, ..., 2116),
 * falling back cleanly for prefixed or non-numeric IDs without raising cast errors.
 */
export const MEMBER_NUMERIC_ORDER_BY_SQL = `
  ORDER BY
    CASE
      WHEN NULLIF(TRIM(m.custom_member_id), '') ~ '^[0-9]+$' THEN 0
      WHEN NULLIF((REGEXP_MATCH(COALESCE(NULLIF(TRIM(m.custom_member_id), ''), m.id), '([0-9]+)$'))[1], '') IS NOT NULL THEN 1
      ELSE 2
    END ASC,
    CASE
      WHEN NULLIF(TRIM(m.custom_member_id), '') ~ '^[0-9]+$' THEN TRIM(m.custom_member_id)::numeric
      ELSE NULLIF((REGEXP_MATCH(COALESCE(NULLIF(TRIM(m.custom_member_id), ''), m.id), '([0-9]+)$'))[1], '')::numeric
    END ASC NULLS LAST,
    LOWER(COALESCE(NULLIF(TRIM(m.custom_member_id), ''), m.id)) ASC,
    m.created_at ASC,
    m.id ASC
`;

/**
 * PostgreSQL ORDER BY clause for unmigrated fallback queries without `custom_member_id`.
 */
export const MEMBER_FALLBACK_ORDER_BY_SQL = `
  ORDER BY
    CASE
      WHEN TRIM(id) ~ '^[0-9]+$' THEN 0
      WHEN NULLIF((REGEXP_MATCH(TRIM(id), '([0-9]+)$'))[1], '') IS NOT NULL THEN 1
      ELSE 2
    END ASC,
    CASE
      WHEN TRIM(id) ~ '^[0-9]+$' THEN TRIM(id)::numeric
      ELSE NULLIF((REGEXP_MATCH(TRIM(id), '([0-9]+)$'))[1], '')::numeric
    END ASC NULLS LAST,
    LOWER(TRIM(id)) ASC,
    created_at ASC,
    id ASC
`;

const parseMemberSortKey = (member) => {
  const customRaw = member?.customMemberId ?? member?.custom_member_id ?? '';
  const idRaw = member?.id ?? '';
  const customTrim = String(customRaw).trim();
  const primary = customTrim || String(idRaw).trim();

  if (/^\d+$/.test(customTrim)) {
    return { bucket: 0, num: BigInt(customTrim), raw: primary };
  }
  const trailingMatch = primary.match(/(\d+)$/);
  if (trailingMatch) {
    return { bucket: 1, num: BigInt(trailingMatch[1]), raw: primary };
  }
  return { bucket: 2, num: null, raw: primary };
};

/**
 * Validates and normalizes an Indian 10-digit mobile number (supporting +91 / 91 / leading 0).
 * Rejects placeholders like 'N/A', '0000000000', or non-[6-9] starting numbers.
 */
export const normalizeIndianMobileNumber = (rawPhone) => {
  if (rawPhone === null || rawPhone === undefined) {
    return { valid: false, phone10: null, e164: null, error: 'WhatsApp number is required.' };
  }
  const rawStr = String(rawPhone).trim();
  if (!rawStr || rawStr.toUpperCase() === 'N/A') {
    return { valid: false, phone10: null, e164: null, error: 'WhatsApp number is required.' };
  }

  let digits = rawStr.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }

  if (!/^[6-9]\d{9}$/.test(digits)) {
    return {
      valid: false,
      phone10: null,
      e164: null,
      error: 'Enter a valid 10-digit Indian mobile number (starting with 6–9, with or without +91).'
    };
  }

  return {
    valid: true,
    phone10: digits,
    e164: `+91${digits}`,
    waPhone: `91${digits}`,
    error: ''
  };
};

/**
 * Recalculates a member's live Total Fee, Amount Received, and Pending Balance
 * combining the member/subscription record and any unlinked extra paid payments.
 */
export const recalculateMemberPaymentSummary = (memberRow = {}, latestSub = null, extraPaidAmount = 0) => {
  const totalAmountRaw = parseFloat(
    memberRow.totalAmount ?? memberRow.total_amount ?? latestSub?.totalAmount ?? latestSub?.total_amount ?? 0
  );
  const basePaidRaw = parseFloat(
    memberRow.paidAmount ?? memberRow.paid_amount ?? latestSub?.paidAmount ?? latestSub?.amount_paid ?? 0
  );
  const storedBalanceRaw = parseFloat(
    memberRow.balanceAmount ?? memberRow.balance_amount ?? latestSub?.balanceAmount ?? latestSub?.balance_amount ?? 0
  );

  const totalAmount = Number.isFinite(totalAmountRaw) ? Math.max(0, Math.round(totalAmountRaw * 100) / 100) : 0;
  const basePaid = Number.isFinite(basePaidRaw) ? Math.max(0, Math.round(basePaidRaw * 100) / 100) : 0;
  const extraPaid = Math.max(0, Math.round((parseFloat(extraPaidAmount || 0) || 0) * 100) / 100);
  const receivedAmount = Math.round((basePaid + extraPaid) * 100) / 100;

  let balanceDue;
  if (totalAmount > 0) {
    balanceDue = Math.max(0, Math.round((totalAmount - receivedAmount) * 100) / 100);
  } else {
    const safeStoredBal = Number.isFinite(storedBalanceRaw) ? Math.max(0, storedBalanceRaw) : 0;
    balanceDue = Math.max(0, Math.round((safeStoredBal - extraPaid) * 100) / 100);
  }

  return {
    totalAmount,
    paidAmount: receivedAmount,
    receivedAmount,
    balanceAmount: balanceDue,
    balanceDue,
    hasPendingBalance: balanceDue > 0
  };
};

/**
 * Comparator matching PostgreSQL numeric Member ID ascending order.
 */
export const compareMembersByIdAsc = (a, b) => {
  const ka = parseMemberSortKey(a);
  const kb = parseMemberSortKey(b);
  if (ka.bucket !== kb.bucket) return ka.bucket - kb.bucket;
  if (ka.num !== null && kb.num !== null && ka.num !== kb.num) {
    return ka.num < kb.num ? -1 : 1;
  }
  const rawCmp = ka.raw.toLowerCase().localeCompare(kb.raw.toLowerCase());
  if (rawCmp !== 0) return rawCmp;
  return String(a?.id ?? '').localeCompare(String(b?.id ?? ''));
};
