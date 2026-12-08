import { formatCurrency, formatExcelDate } from './formatters';
import { buildWhatsAppWebUrl, normalizeWhatsAppPhone } from './whatsappReminder';

export const INQUIRY_STATUS_META = {
  NEW: { label: 'New', color: '#2563EB', bg: 'rgba(37, 99, 235, 0.12)', border: 'rgba(37, 99, 235, 0.25)' },
  FOLLOW_UP: { label: 'Follow-Up', color: '#D97706', bg: 'rgba(245, 158, 11, 0.12)', border: 'rgba(245, 158, 11, 0.3)' },
  TRIAL_BOOKED: { label: 'Trial Booked', color: '#7C3AED', bg: 'rgba(124, 58, 237, 0.12)', border: 'rgba(124, 58, 237, 0.25)' },
  INTERESTED: { label: 'Interested', color: '#FF6B00', bg: 'rgba(255, 107, 0, 0.12)', border: 'rgba(255, 107, 0, 0.25)' },
  CONVERTED: { label: 'Converted', color: '#16A34A', bg: 'rgba(22, 163, 74, 0.12)', border: 'rgba(22, 163, 74, 0.25)' },
  LOST: { label: 'Lost', color: '#64748B', bg: 'rgba(100, 116, 139, 0.12)', border: 'rgba(100, 116, 139, 0.25)' }
};

export const FALLBACK_INQUIRY_TEMPLATES = {
  NEW: {
    templateKey: 'NEW',
    title: 'Welcome / First Inquiry',
    body: '🏋️‍♂️ *WELCOME TO {{gymName}}!*\n\nHi *{{name}}*,\nThank you for visiting and inquiring with us on {{lastInquiryDate}}!\n{{planLine}}\nWe would love to help you get started on your fitness journey. Feel free to reply here or visit our desk anytime! 💪🔥'
  },
  FOLLOW_UP: {
    templateKey: 'FOLLOW_UP',
    title: 'Follow-Up Reminder',
    body: '👋 *FOLLOW-UP FROM {{gymName}}*\n\nHi *{{name}}*,\nJust checking in in case it slipped your mind! You had inquired with us on *{{lastInquiryDate}}*{{planClause}}.\n\nLet us know if you have any questions or would like to start this week — our trainers are ready to help you reach your goals! 💪'
  },
  TRIAL_BOOKED: {
    templateKey: 'TRIAL_BOOKED',
    title: 'Trial Session Reminder',
    body: '📅 *TRIAL WORKOUT REMINDER — {{gymName}}*\n\nHi *{{name}}*,\nWe are excited to host you for your trial session at *{{gymName}}*!\nPlease carry clean sports shoes and a water bottle. Reply here to confirm your preferred time slot! 🏋️‍♂️🔥'
  },
  INTERESTED: {
    templateKey: 'INTERESTED',
    title: 'Interested / Plan Follow-Up',
    body: '⭐ *SPECIAL FOLLOW-UP — {{gymName}}*\n\nHi *{{name}}*,\nThank you for showing interest{{planClause}} at *{{gymName}}*.\nWe have slots open this week and can help you pick the best membership plan for your routine. Would you like to lock in your start date? 💪'
  },
  LOST: {
    templateKey: 'LOST',
    title: 'Re-Engagement Check-In',
    body: '💪 *WE WOULD LOVE TO SEE YOU AT {{gymName}}*\n\nHi *{{name}}*,\nHope you are doing great! Whenever you are ready to kick-start your workouts again, our doors are always open at *{{gymName}}*.\nReply anytime if you would like to check our latest membership plans! 🔥'
  },
  ALL_PLANS: {
    templateKey: 'ALL_PLANS',
    title: 'Share All Membership Plans',
    body: '📋 *MEMBERSHIP PLANS — {{gymName}}*\n\nHi *{{name}}*,\nHere are our current membership plans at *{{gymName}}*:\n\n{{plansList}}\n\nVisit our reception desk or reply here to join or book a trial session! 💪🔥'
  }
};

/**
 * Formats active gym plans into a clean WhatsApp bullet list.
 */
export const formatPlansListForWhatsApp = (plans = []) => {
  const activePlans = (plans || []).filter((p) => !p.status || String(p.status).toLowerCase() === 'active');
  if (activePlans.length === 0) {
    return '• Contact our gym desk for our latest membership packages.';
  }
  return activePlans
    .map((p) => {
      const days = p.duration_days || p.durationDays;
      const durationText = p.duration_label || p.durationLabel || (days ? `${days} Days` : '');
      const priceText = formatCurrency(p.price || 0);
      const features = Array.isArray(p.features) && p.features.length > 0 ? ` (${p.features.slice(0, 3).join(', ')})` : '';
      return `• *${p.name}*${durationText ? ` (${durationText})` : ''} — *${priceText}*${features}`;
    })
    .join('\n');
};

/**
 * Resolves the default template key for an inquiry status.
 */
export const getDefaultTemplateKeyForStatus = (status) => {
  const s = String(status || 'NEW').toUpperCase();
  if (s === 'CONVERTED') return 'ALL_PLANS';
  return FALLBACK_INQUIRY_TEMPLATES[s] ? s : 'FOLLOW_UP';
};

/**
 * Renders an inquiry WhatsApp message from a template body and context.
 */
export const renderInquiryWhatsAppMessage = ({
  templateBody,
  inquiry,
  gymName = 'FiftyFifty Gym',
  plans = []
}) => {
  const resolvedGym = (gymName || 'FiftyFifty Gym').trim();
  const name = inquiry?.name || 'there';
  const planName = inquiry?.interestedPlanName || '';
  const lastDate = inquiry?.lastInquiryDate ? formatExcelDate(inquiry.lastInquiryDate) : 'recently';
  const planLine = planName ? `You showed interest in our *${planName}* plan.\n` : '';
  const planClause = planName ? ` regarding *${planName}*` : '';
  const plansList = formatPlansListForWhatsApp(plans);

  return String(templateBody || '')
    .replace(/\{\{gymName\}\}/g, resolvedGym)
    .replace(/\{\{name\}\}/g, name)
    .replace(/\{\{planName\}\}/g, planName || 'our membership plans')
    .replace(/\{\{lastInquiryDate\}\}/g, lastDate)
    .replace(/\{\{planLine\}\}/g, planLine)
    .replace(/\{\{planClause\}\}/g, planClause)
    .replace(/\{\{plansList\}\}/g, plansList);
};

export const openInquiryWhatsAppChat = (phone, message) => {
  if (!normalizeWhatsAppPhone(phone)) {
    return { ok: false, error: 'Valid 10-digit phone number is required to send WhatsApp message.' };
  }
  const url = buildWhatsAppWebUrl(phone, message);
  window.open(url, '_blank', 'noopener,noreferrer');
  return { ok: true, url };
};
