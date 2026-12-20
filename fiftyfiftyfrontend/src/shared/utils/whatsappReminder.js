import { formatCurrency, formatExcelDate } from './formatters.js';

/**
 * Normalizes a phone number for WhatsApp Web (defaults 10-digit numbers to India +91).
 * @param {string} phone
 * @returns {string|null}
 */
export const normalizeWhatsAppPhone = (phone) => {
  if (!phone) return null;
  const digits = String(phone).replace(/\D/g, '');
  if (digits.length < 10) return null;
  return digits.length === 10 ? `91${digits}` : digits;
};

/**
 * Computes days remaining until expiryDate (0 if expired/today, null if no expiryDate).
 * @param {object} member
 * @returns {number|null}
 */
export const getMemberDaysLeft = (member) => {
  if (!member?.expiryDate) return null;
  if (member.daysLeft !== undefined && member.daysLeft !== null && member.status !== 'expired') {
    return parseInt(member.daysLeft, 10);
  }
  const expiryStr = String(member.expiryDate).split('T')[0];
  const todayStr = new Date().toISOString().split('T')[0];
  const expMs = new Date(`${expiryStr}T00:00:00Z`).getTime();
  const todayMs = new Date(`${todayStr}T00:00:00Z`).getTime();
  if (isNaN(expMs) || isNaN(todayMs)) return null;
  return Math.ceil((expMs - todayMs) / (1000 * 60 * 60 * 24));
};

/**
 * Detects the most relevant reminder type for a member.
 * @param {object} member
 * @returns {{ type: string, label: string, isExpiringSoon: boolean, isExpired: boolean, hasBalanceDue: boolean, daysLeft: number|null }}
 */
export const detectReminderContext = (member) => {
  const daysLeft = getMemberDaysLeft(member);
  const statusNorm = String(member?.status || '').toLowerCase();
  const isExpired = statusNorm === 'expired' || (daysLeft !== null && daysLeft < 0);
  const isExpiringSoon = !isExpired && (statusNorm === 'expiring_soon' || (daysLeft !== null && daysLeft >= 0 && daysLeft <= 5));
  const balance = parseFloat(member?.balanceAmount || 0);
  const hasBalanceDue = balance > 0;

  let type = 'GENERAL';
  let label = 'Membership Update';

  if (isExpired && hasBalanceDue) {
    type = 'COMBINED_EXPIRED_BALANCE';
    label = 'Expired + Balance Due';
  } else if (isExpiringSoon && hasBalanceDue) {
    type = 'COMBINED_EXPIRING_BALANCE';
    label = `Expiring (${daysLeft === 0 ? 'Today' : `${daysLeft}d`}) + Due`;
  } else if (isExpired) {
    type = 'EXPIRED';
    label = 'Plan Expired';
  } else if (isExpiringSoon) {
    type = 'EXPIRING_SOON';
    label = daysLeft === 0 ? 'Expires Today' : `Expires in ${daysLeft}d`;
  } else if (hasBalanceDue) {
    type = 'BALANCE_DUE';
    label = `Due ${formatCurrency(balance)}`;
  }

  return {
    type,
    label,
    isExpiringSoon,
    isExpired,
    hasBalanceDue,
    daysLeft
  };
};

/**
 * Builds a pre-filled WhatsApp message tailored to the member's status & dues.
 */
export const buildWhatsAppReminderMessage = (member, gymName = 'FiftyFifty Gym', overrideType = null) => {
  const ctx = detectReminderContext(member);
  const type = overrideType || ctx.type;
  const resolvedGym = (gymName || 'FiftyFifty Gym').toUpperCase();
  const memberName = member?.name || 'Member';
  const idNo = member?.customMemberId || member?.id || '—';
  const planName = member?.plan || member?.membershipType || 'Gym Membership';
  const expiryStr = formatExcelDate(member?.expiryDate);
  const total = formatCurrency(member?.totalAmount || 0);
  const paid = formatCurrency(member?.paidAmount || 0);
  const balance = formatCurrency(member?.balanceAmount || 0);
  const receiptNo = member?.receiptNumber ? `#${member.receiptNumber}` : `#${idNo}`;

  const daysText =
    ctx.daysLeft === 0
      ? '*today*'
      : ctx.daysLeft === 1
        ? 'in *1 day*'
        : `in *${ctx.daysLeft ?? 5} days*`;

  if (type === 'COMBINED_EXPIRED_BALANCE') {
    return [
      `⚠️ *MEMBERSHIP & PAYMENT REMINDER — ${resolvedGym}*`,
      ``,
      `Hello *${memberName}* (ID: #${idNo}),`,
      `Your *${planName}* plan expired on *${expiryStr}* and you also have a pending fee balance.`,
      ``,
      `📋 *DETAILS:*`,
      `• *Last Plan:* ${planName}`,
      `• *Expired On:* ${expiryStr}`,
      `• *Receipt #:* ${receiptNo}`,
      `• *Total Fee:* ${total}`,
      `• *Paid:* ${paid}`,
      `• *Pending Balance:* *${balance}*`,
      ``,
      `Please visit the gym desk to clear your pending balance and renew your membership so you can continue your workouts uninterrupted! 💪`
    ].join('\n');
  }

  if (type === 'COMBINED_EXPIRING_BALANCE') {
    return [
      `⏳ *EXPIRY & BALANCE REMINDER — ${resolvedGym}*`,
      ``,
      `Hello *${memberName}* (ID: #${idNo}),`,
      `Your *${planName}* membership is expiring ${daysText} (on *${expiryStr}*), and there is a pending fee balance on your account.`,
      ``,
      `📋 *SUMMARY:*`,
      `• *Plan:* ${planName}`,
      `• *Expiry Date:* ${expiryStr}`,
      `• *Receipt #:* ${receiptNo}`,
      `• *Pending Balance:* *${balance}* (out of ${total})`,
      ``,
      `Please clear your due amount and renew before *${expiryStr}* to keep your gym access active! 💪`
    ].join('\n');
  }

  if (type === 'EXPIRING_SOON') {
    return [
      `⏳ *PLAN EXPIRY REMINDER — ${resolvedGym}*`,
      ``,
      `Hello *${memberName}* (ID: #${idNo}),`,
      `Just a friendly reminder that your *${planName}* membership is expiring ${daysText} (on *${expiryStr}*).`,
      ``,
      `📋 *CURRENT PLAN:*`,
      `• *Plan:* ${planName}`,
      `• *Expiry Date:* ${expiryStr}`,
      ``,
      `Renew before *${expiryStr}* at the gym reception desk to continue your fitness routine without any break! 💪🔥`
    ].join('\n');
  }

  if (type === 'EXPIRED') {
    return [
      `🔄 *WE MISS YOU AT ${resolvedGym}!*`,
      ``,
      `Hello *${memberName}* (ID: #${idNo}),`,
      `Your *${planName}* membership expired on *${expiryStr}*.`,
      ``,
      `📋 *PREVIOUS PLAN:*`,
      `• *Plan:* ${planName}`,
      `• *Expired On:* ${expiryStr}`,
      ``,
      `Come back and renew your plan at the gym desk today to get back on track with your fitness goals! 💪🔥`
    ].join('\n');
  }

  if (type === 'BALANCE_DUE') {
    return [
      `💳 *PAYMENT BALANCE REMINDER — ${resolvedGym}*`,
      ``,
      `Hello *${memberName}* (ID: #${idNo}),`,
      `This is a gentle reminder regarding your pending membership fee balance at *${gymName}*.`,
      ``,
      `💰 *BILLING SUMMARY:*`,
      `• *Plan:* ${planName}`,
      `• *Receipt #:* ${receiptNo}`,
      `• *Total Fee:* ${total}`,
      `• *Amount Paid:* ${paid}`,
      `• *Balance Due:* *${balance}*`,
      ``,
      `Kindly clear the remaining *${balance}* at your earliest convenience via UPI or Cash at the gym desk. Thank you! 🙏`
    ].join('\n');
  }

  return [
    `🏋️‍♂️ *${resolvedGym}*`,
    ``,
    `Hello *${memberName}* (ID: #${idNo}),`,
    `Here are your current membership details:`,
    `• *Plan:* ${planName}`,
    `• *Valid Until:* ${expiryStr}`,
    `• *Balance Due:* ${balance}`,
    ``,
    `Let us know if you need any assistance at the gym desk! 💪`
  ].join('\n');
};

/**
/**
 * Detects whether the current browser is running on a mobile or tablet device
 * (including iPadOS Safari reporting a Macintosh user agent with touch points).
 */
export const isMobileDevice = () => {
  if (typeof navigator === 'undefined') return false;
  if (navigator.userAgentData?.mobile === true) return true;
  const ua = navigator.userAgent || '';
  if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua)) {
    return true;
  }
  return navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1;
};

/**
 * Validates that a constructed WhatsApp launch URL uses a sanctioned HTTPS host.
 */
const isTrustedWhatsAppUrl = (url) =>
  typeof url === 'string' &&
  (url.startsWith('https://wa.me/') || url.startsWith('https://web.whatsapp.com/send?'));

/**
 * Builds a device-appropriate WhatsApp URL:
 * - Mobile/tablet: universal deep link (`https://wa.me/<phone>?text=...`) that hands off directly to the native WhatsApp app.
 * - Desktop: direct WhatsApp Web compose link (`https://web.whatsapp.com/send?phone=<phone>&text=...`).
 */
export const buildWhatsAppUrl = (phone, message, forceMobile = isMobileDevice()) => {
  const cleanPhone = normalizeWhatsAppPhone(phone);
  if (!cleanPhone) return null;
  const encodedText = encodeURIComponent(message || '');
  if (forceMobile) {
    return `https://wa.me/${cleanPhone}?text=${encodedText}`;
  }
  return `https://web.whatsapp.com/send?phone=${cleanPhone}&text=${encodedText}`;
};

/**
 * Backward-compatible alias for building a WhatsApp launch URL.
 */
export const buildWhatsAppWebUrl = (phone, message, forceMobile = isMobileDevice()) =>
  buildWhatsAppUrl(phone, message, forceMobile);

/**
 * Opens a WhatsApp conversation safely across desktop and mobile browsers:
 * - Desktop: opens WhatsApp Web in a new tab with `noopener,noreferrer`.
 * - Mobile: uses top-level navigation (`window.location.assign`) so the OS intercepts the universal link
 *   without triggering async popup blockers or stranding blank tabs.
 */
export const openWhatsAppChat = (phone, message, forceMobile = isMobileDevice()) => {
  const url = buildWhatsAppUrl(phone, message, forceMobile);
  if (!url || !isTrustedWhatsAppUrl(url)) {
    return { ok: false, error: 'Valid 10-digit phone number is required to send a WhatsApp message.' };
  }

  if (typeof window !== 'undefined') {
    if (forceMobile) {
      window.location.assign(url);
    } else {
      const opened = window.open(url, '_blank', 'noopener,noreferrer');
      if (!opened && window.location?.assign) {
        // Fallback if desktop popup blocker prevented opening a new tab
        window.location.assign(url);
      }
    }
  }

  return { ok: true, url };
};

/**
 * Opens WhatsApp with the pre-filled reminder message for a member.
 */
export const openWhatsAppReminder = (member, gymName = 'FiftyFifty Gym', overrideType = null) => {
  const message = buildWhatsAppReminderMessage(member, gymName, overrideType);
  const result = openWhatsAppChat(member?.phone, message);
  if (!result.ok) return result;
  return { ...result, message };
};
