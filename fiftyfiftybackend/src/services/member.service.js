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
