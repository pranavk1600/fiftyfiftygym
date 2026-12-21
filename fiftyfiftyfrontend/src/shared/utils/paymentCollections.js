/**
 * Payment Collection Utilities
 * Pure helpers for filtering and summing successful payment transactions
 * by transaction date (today, selected month/year, and selected year).
 */

export const COLLECTION_MONTH_OPTIONS = [
  { value: '01', label: 'January' },
  { value: '02', label: 'February' },
  { value: '03', label: 'March' },
  { value: '04', label: 'April' },
  { value: '05', label: 'May' },
  { value: '06', label: 'June' },
  { value: '07', label: 'July' },
  { value: '08', label: 'August' },
  { value: '09', label: 'September' },
  { value: '10', label: 'October' },
  { value: '11', label: 'November' },
  { value: '12', label: 'December' }
];

export const COLLECTION_YEAR_OPTIONS = Array.from(
  { length: 2050 - 2023 + 1 },
  (_, idx) => {
    const year = String(2023 + idx);
    return { value: year, label: year };
  }
);

const SUCCESSFUL_PAYMENT_STATUSES = new Set(['paid', 'completed', 'success', 'succeeded']);

/**
 * Extracts a normalized YYYY-MM-DD string from a payment's transaction date.
 * Avoids timezone shifts on ISO date strings. Returns null if missing/invalid.
 */
export const extractPaymentDateYMD = (payment) => {
  const raw = payment?.date ?? payment?.paymentDate ?? payment?.payment_date;
  if (!raw) return null;

  const str = String(raw).trim();
  const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }

  const dmyMatch = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmyMatch) {
    const dd = dmyMatch[1].padStart(2, '0');
    const mm = dmyMatch[2].padStart(2, '0');
    return `${dmyMatch[3]}-${mm}-${dd}`;
  }

  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toLocaleDateString('en-CA');
  }
  return null;
};

/**
 * Returns true only for valid, non-deleted, successful payment transactions.
 * Excludes failed, cancelled, pending, partial, and deleted test records.
 */
export const isSuccessfulPayment = (payment) => {
  if (!payment || typeof payment !== 'object') return false;
  if (payment.isDeleted || payment.is_deleted || payment.deletedAt || payment.deleted_at) {
    return false;
  }

  const statusNorm = String(payment.status || '').trim().toLowerCase();
  if (!SUCCESSFUL_PAYMENT_STATUSES.has(statusNorm)) {
    return false;
  }

  const amount = Number(payment.amount);
  return Number.isFinite(amount) && amount > 0;
};

/**
 * Deduplicates payment records by id (when an id is present) while preserving
 * records without an id.
 */
const dedupePaymentsById = (payments = []) => {
  const seenIds = new Set();
  const unique = [];
  for (const p of payments) {
    if (!p) continue;
    const id = p.id != null ? String(p.id).trim() : '';
    if (id) {
      if (seenIds.has(id)) continue;
      seenIds.add(id);
    }
    unique.push(p);
  }
  return unique;
};

/**
 * Sums successful payment transactions for a specific YYYY-MM-DD date (Today's Collections).
 */
export const calculateTodayCollections = (payments = [], todayStr = new Date().toLocaleDateString('en-CA')) => {
  return dedupePaymentsById(payments)
    .filter((p) => isSuccessfulPayment(p) && extractPaymentDateYMD(p) === todayStr)
    .reduce((sum, p) => sum + Number(p.amount), 0);
};

/**
 * Filters payment records by transaction month ('01'..'12') and year ('2023'..'2050'),
 * excluding deleted records and deduplicating by id.
 */
export const filterPaymentsByMonthYear = (payments = [], month, year) => {
  const targetPrefix = `${String(year)}-${String(month).padStart(2, '0')}`;
  return dedupePaymentsById(payments).filter((p) => {
    if (!p || p.isDeleted || p.is_deleted || p.deletedAt || p.deleted_at) {
      return false;
    }
    const ymd = extractPaymentDateYMD(p);
    return Boolean(ymd && ymd.startsWith(targetPrefix));
  });
};

/**
 * Sums successful payment transactions for a selected month ('01'..'12') and year ('2023'..'2050').
 */
export const calculateMonthlyCollections = (payments = [], month, year) => {
  return filterPaymentsByMonthYear(payments, month, year)
    .filter((p) => isSuccessfulPayment(p))
    .reduce((sum, p) => sum + Number(p.amount), 0);
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RECEIPT_ID_PATTERN = /^(RCP|REC)-/i;

/**
 * Returns the Member ID (e.g. '2117') associated with a payment record.
 * Never returns a UUID or receipt number; falls back to '—' when unavailable.
 */
export const getDisplayMemberId = (payment) => {
  const raw = payment?.customMemberId ?? payment?.custom_member_id ?? payment?.memberCustomId;
  if (raw == null) return '—';
  const trimmed = String(raw).trim();
  if (!trimmed || UUID_PATTERN.test(trimmed) || RECEIPT_ID_PATTERN.test(trimmed)) {
    return '—';
  }
  return trimmed;
};

/**
 * Sums successful payment transactions for a selected calendar year ('2023'..'2050').
 */
export const calculateYearlyCollections = (payments = [], year) => {
  const targetPrefix = `${String(year)}-`;
  return dedupePaymentsById(payments)
    .filter((p) => {
      if (!isSuccessfulPayment(p)) return false;
      const ymd = extractPaymentDateYMD(p);
      return Boolean(ymd && ymd.startsWith(targetPrefix));
    })
    .reduce((sum, p) => sum + Number(p.amount), 0);
};
