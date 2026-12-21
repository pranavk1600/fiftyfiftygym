import { formatCurrency, formatDisplayReceiptNumber } from './formatters.js';

/**
 * Validates a 10-digit Indian mobile number (supports optional +91, 91, or leading 0).
 * Rejects empty values, 'N/A', repeated zeros ('0000000000'), and non-[6-9] prefixes.
 */
export const validateIndianWhatsAppPhone = (rawPhone) => {
  if (rawPhone === null || rawPhone === undefined) {
    return { valid: false, phone10: null, waPhone: null, displayPhone: '', error: 'WhatsApp number is required.' };
  }
  const trimmed = String(rawPhone).trim();
  if (!trimmed || trimmed.toUpperCase() === 'N/A') {
    return { valid: false, phone10: null, waPhone: null, displayPhone: '', error: 'WhatsApp number is required.' };
  }

  let digits = trimmed.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }

  if (!/^[6-9]\d{9}$/.test(digits)) {
    return {
      valid: false,
      phone10: null,
      waPhone: null,
      displayPhone: '',
      error: 'Enter a valid 10-digit Indian mobile number (starting with 6–9, with or without +91).'
    };
  }

  return {
    valid: true,
    phone10: digits,
    waPhone: `91${digits}`,
    displayPhone: `+91 ${digits}`,
    error: ''
  };
};

/**
 * Validates an email address format cleanly.
 */
export const validateEmailAddress = (rawEmail) => {
  const trimmed = String(rawEmail ?? '').trim().toLowerCase();
  if (!trimmed) {
    return { valid: false, email: null, error: 'Email address is required.' };
  }
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(trimmed)) {
    return { valid: false, email: null, error: 'Enter a valid email address.' };
  }
  return { valid: true, email: trimmed, error: '' };
};

/**
 * Builds the Membership Renewal confirmation WhatsApp message dynamically from DB/renewal response.
 */
export const buildRenewalWhatsAppMessage = (renewed, gymName = '5050 Fitness Club', payloadFallback = {}) => {
  const resolvedGym = String(renewed?.gymName || gymName || '5050 Fitness Club').trim() || '5050 Fitness Club';
  const memberName = String(renewed?.name || 'Member').trim();
  const idNo = String(renewed?.customMemberId || renewed?.id || '—').trim();
  const receiptNo = formatDisplayReceiptNumber(renewed?.receiptNumber || renewed?.receipt?.receiptNumber || idNo);
  const planName = renewed?.plan || payloadFallback?.plan || renewed?.membershipType || 'Gym Membership';
  const months = parseInt(renewed?.durationMonths || payloadFallback?.durationMonths || 1, 10) || 1;
  const startDate = formatFullIndianDate(renewed?.joinDate || payloadFallback?.startDate);
  const endDate = formatFullIndianDate(renewed?.expiryDate || payloadFallback?.expiryDate);
  const totalFee = formatIndianRupeeAmount(renewed?.totalAmount ?? payloadFallback?.totalAmount ?? 0);
  const receivedAmt = formatIndianRupeeAmount(renewed?.paidAmount ?? payloadFallback?.paidAmount ?? 0);
  const balanceDue = formatIndianRupeeAmount(renewed?.balanceAmount ?? payloadFallback?.balanceAmount ?? 0);

  let loginUrl = renewed?.loginUrl || '';
  if (loginUrl) {
    loginUrl = loginUrl.replace(/^https?:\/\/[^/]+/, 'https://leopardxgyms.vercel.app');
  }

  const lines = [
    `🔄 *MEMBERSHIP RENEWED — ${resolvedGym.toUpperCase()}*`,
    ``,
    `Hello *${memberName}*,`,
    `Greetings from *${resolvedGym}!*`,
    `Your gym membership has been successfully renewed. Here are your updated membership and payment details:`,
    ``,
    `*Membership Details*`,
    `Member ID: #${idNo}`,
    `Receipt Number: ${receiptNo}`,
    `Member Name: ${memberName}`,
    `Membership Plan: ${planName} (${months} ${months === 1 ? 'Month' : 'Months'})`,
    `Start Date: ${startDate}`,
    `End Date: ${endDate}`,
    ``,
    `*Payment Details*`,
    `Total Amount: ${totalFee}`,
    `Received Amount: ${receivedAmt}`,
    `Balance Due: ${balanceDue}`
  ];

  if (loginUrl) {
    lines.push(``, `📲 *Member Login Portal:*`, `${loginUrl}`);
  }

  lines.push(``, `Thank you for staying with *${resolvedGym}*! Stay Fit. Stay Healthy! 💪`);
  return lines.join('\n');
};

/**
 * Normalizes a phone number for WhatsApp URLs (defaults valid 10-digit Indian numbers to 91...).
 * Explicitly rejects placeholder/zero numbers such as '0000000000' or 'N/A'.
 */
export const normalizeWhatsAppPhone = (phone) => {
  const indian = validateIndianWhatsAppPhone(phone);
  if (indian.valid) return indian.waPhone;
  if (!phone) return null;
  const digits = String(phone).replace(/\D/g, '');
  if (digits.length <= 10 || /^0+$/.test(digits)) return null;
  return digits;
};

/**
 * Formats an ISO YYYY-MM-DD (or date value) as DD-MM-YYYY without UTC/local off-by-one drift.
 */
export const formatFullIndianDate = (dateValue) => {
  if (!dateValue) return '—';
  const raw = String(dateValue).trim();
  const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[3]}-${isoMatch[2]}-${isoMatch[1]}`;
  }
  const ddmmyyyyMatch = raw.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (ddmmyyyyMatch) return raw;

  const date = new Date(raw);
  if (isNaN(date.getTime())) return raw;
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = String(date.getFullYear());
  return `${day}-${month}-${year}`;
};

/**
 * Formats Indian Rupee currency cleanly (supports integer and fractional rupees).
 */
export const formatIndianRupeeAmount = (amount) => {
  const num = Number(amount || 0);
  if (!Number.isFinite(num)) return formatCurrency(0);
  const rounded = Math.round(num * 100) / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: Number.isInteger(rounded) ? 0 : 2,
    maximumFractionDigits: 2
  }).format(rounded);
};

/**
 * Computes days remaining until expiryDate (preserved for dashboard/filter badges).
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
 * Detects member expiry and payment balance state for filter chips & labels.
 */
export const detectReminderContext = (member) => {
  const daysLeft = getMemberDaysLeft(member);
  const statusNorm = String(member?.status || '').toLowerCase();
  const isExpired = statusNorm === 'expired' || (daysLeft !== null && daysLeft < 0);
  const isExpiringSoon = !isExpired && (statusNorm === 'expiring_soon' || (daysLeft !== null && daysLeft >= 0 && daysLeft <= 5));
  const balance = parseFloat(member?.balanceAmount || 0);
  const hasBalanceDue = Number.isFinite(balance) && balance > 0;

  let type = 'GENERAL';
  let label = 'Paid';

  if (hasBalanceDue) {
    type = 'PAYMENT_REMINDER';
    label = `Due ${formatIndianRupeeAmount(balance)}`;
  } else if (isExpired) {
    type = 'EXPIRED';
    label = 'Plan Expired';
  } else if (isExpiringSoon) {
    type = 'EXPIRING_SOON';
    label = daysLeft === 0 ? 'Expires Today' : `Expires in ${daysLeft}d`;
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
 * Builds the Professional Payment Reminder WhatsApp message strictly from dynamic member data.
 * Returns null if Balance Due is ₹0 or less so reminders are never generated for paid members.
 */
export const buildPaymentReminderMessage = (member, gymName = '5050 Fitness Club', language = 'en') => {
  const balanceNum = parseFloat(member?.balanceAmount || 0);
  if (!Number.isFinite(balanceNum) || balanceNum <= 0) {
    return null;
  }

  const lang = language === 'hi' || language === 'mr' ? language : 'en';
  const resolvedGym = String(member?.gymName || gymName || '5050 Fitness Club').trim() || '5050 Fitness Club';
  const memberName = String(member?.name || 'Member').trim();
  const memberId = String(member?.customMemberId || member?.id || '—').trim();
  const months = parseInt(member?.durationMonths || 1, 10) || 1;
  const planName =
    member?.plan ||
    member?.membershipType ||
    `${months} ${months === 1 ? 'Month' : 'Months'}`;

  const startDate = member?.joinDate ? formatFullIndianDate(member.joinDate) : null;
  const endDate = member?.expiryDate ? formatFullIndianDate(member.expiryDate) : null;
  const validityStr =
    startDate && endDate
      ? (lang === 'hi' ? `${startDate} से ${endDate}` : lang === 'mr' ? `${startDate} ते ${endDate}` : `${startDate} to ${endDate}`)
      : endDate
        ? (lang === 'hi' ? `${endDate} तक वैध` : lang === 'mr' ? `${endDate} पर्यंत वैध` : `Valid until ${endDate}`)
        : startDate
          ? (lang === 'hi' ? `${startDate} से` : lang === 'mr' ? `${startDate} पासून` : `From ${startDate}`)
          : (lang === 'hi' ? 'सक्रिय मेंबरशिप के अनुसार' : lang === 'mr' ? 'सक्रिय मेंबरशिपनुसार' : 'As per active membership');

  const totalNum = parseFloat(member?.totalAmount || 0);
  const receivedNum = parseFloat(member?.paidAmount ?? member?.receivedAmount ?? 0);

  const totalFormatted = formatIndianRupeeAmount(Number.isFinite(totalNum) ? totalNum : balanceNum);
  const receivedFormatted = formatIndianRupeeAmount(Number.isFinite(receivedNum) ? receivedNum : 0);
  const balanceFormatted = formatIndianRupeeAmount(balanceNum);

  if (lang === 'hi') {
    return [
      `नमस्ते *${memberName}*,`,
      ``,
      `*${resolvedGym}* की ओर से शुभकामनाएँ!`,
      ``,
      `यह आपके लंबित मेंबरशिप भुगतान के संबंध में एक विनम्र रिमाइंडर है।`,
      ``,
      `हमारे रिकॉर्ड के अनुसार, निम्नलिखित राशि वर्तमान में बकाया है:`,
      ``,
      `*मेंबरशिप विवरण*`,
      `मेंबर आईडी: #${memberId}`,
      `सदस्य का नाम: ${memberName}`,
      `मेंबरशिप प्लान: ${planName}`,
      `मेंबरशिप वैधता: ${validityStr}`,
      ``,
      `*भुगतान विवरण*`,
      `कुल मेंबरशिप शुल्क: ${totalFormatted}`,
      `प्राप्त राशि: ${receivedFormatted}`,
      `*बकाया राशि: ${balanceFormatted}*`,
      ``,
      `कृपया अपनी सुविधा के अनुसार जल्द से जल्द बकाया राशि का भुगतान करें।`,
      ``,
      `यदि आप पहले ही भुगतान कर चुके हैं, तो कृपया इस रिमाइंडर को अनदेखा करें या भुगतान की पुष्टि हमारे साथ साझा करें।`,
      ``,
      `किसी भी प्रश्न या सहायता के लिए कृपया ${resolvedGym} से संपर्क करें।`,
      ``,
      `आपके सहयोग और निरंतर समर्थन के लिए धन्यवाद।`,
      ``,
      `*सादर,*`,
      `*${resolvedGym}*`,
      `स्वस्थ रहें। फिट रहें!`
    ].join('\n');
  }

  if (lang === 'mr') {
    return [
      `नमस्कार *${memberName}*,`,
      ``,
      `*${resolvedGym}* कडून शुभेच्छा!`,
      ``,
      `तुमच्या प्रलंबित मेंबरशिप शुल्काबाबत ही एक नम्र आठवण आहे.`,
      ``,
      `आमच्या नोंदींनुसार, खालील रक्कम सध्या बाकी आहे:`,
      ``,
      `*मेंबरशिप तपशील*`,
      `मेंबर आयडी: #${memberId}`,
      `सदस्याचे नाव: ${memberName}`,
      `मेंबरशिप प्लॅन: ${planName}`,
      `मेंबरशिप वैधता: ${validityStr}`,
      ``,
      `*पेमेंट तपशील*`,
      `एकूण मेंबरशिप शुल्क: ${totalFormatted}`,
      `मिळालेली रक्कम: ${receivedFormatted}`,
      `*बाकी रक्कम: ${balanceFormatted}*`,
      ``,
      `कृपया तुमच्या सोयीनुसार लवकरात लवकर बाकी रक्कम भरावी ही विनंती.`,
      ``,
      `जर तुम्ही आधीच पेमेंट केले असेल, तर कृपया या आठवणीकडे दुर्लक्ष करा किंवा पेमेंटची पावती आमच्यासोबत शेअर करा.`,
      ``,
      `कोणत्याही प्रश्नांसाठी किंवा मदतीसाठी कृपया ${resolvedGym} शी संपर्क साधा.`,
      ``,
      `तुमच्या सहकार्याबद्दल आणि सततच्या पाठिंब्याबद्दल धन्यवाद.`,
      ``,
      `*आपला नम्र,*`,
      `*${resolvedGym}*`,
      `निरोगी राहा. फिट राहा!`
    ].join('\n');
  }

  return [
    `Hello *${memberName}*,`,
    ``,
    `Greetings from *${resolvedGym}!*`,
    ``,
    `This is a gentle reminder regarding your pending membership payment.`,
    ``,
    `Our records indicate that the following amount is currently outstanding:`,
    ``,
    `*Membership Details*`,
    `Member ID: #${memberId}`,
    `Member Name: ${memberName}`,
    `Membership Plan: ${planName}`,
    `Membership Validity: ${validityStr}`,
    ``,
    `*Payment Details*`,
    `Total Membership Fee: ${totalFormatted}`,
    `Amount Received: ${receivedFormatted}`,
    `*Pending Balance: ${balanceFormatted}*`,
    ``,
    `We kindly request you to clear the outstanding balance at your earliest convenience.`,
    ``,
    `If you have already made the payment, kindly ignore this reminder or share your payment confirmation with us.`,
    ``,
    `For any queries or assistance, please contact ${resolvedGym}.`,
    ``,
    `Thank you for your cooperation and continued support.`,
    ``,
    `*Regards,*`,
    `*${resolvedGym}*`,
    `Stay Fit. Stay Healthy!`
  ].join('\n');
};

/**
 * Backward-compatible alias returning the professional payment reminder (or '' if balance <= 0).
 */
export const buildWhatsAppReminderMessage = (member, gymName = '5050 Fitness Club') => {
  return buildPaymentReminderMessage(member, gymName) || '';
};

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
 * - Mobile/tablet: universal deep link (`https://wa.me/<phone>?text=...`) that opens native WhatsApp.
 * - Desktop: WhatsApp Web compose link (`https://web.whatsapp.com/send?phone=<phone>&text=...`).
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

export const buildWhatsAppWebUrl = (phone, message, forceMobile = isMobileDevice()) =>
  buildWhatsAppUrl(phone, message, forceMobile);

/**
 * Launches WhatsApp strictly in a NEW browser tab without ever navigating away from or replacing
 * the current LeopardX Gyms tab. Severs `window.opener` for `noopener` security while still
 * accurately detecting genuine browser popup blocks.
 */
export const openWhatsAppChat = (phone, message, forceMobile = isMobileDevice()) => {
  const url = buildWhatsAppUrl(phone, message, forceMobile);
  if (!url || !isTrustedWhatsAppUrl(url)) {
    return { ok: false, blocked: false, error: 'Valid 10-digit Indian WhatsApp number is required.' };
  }

  if (typeof window !== 'undefined') {
    const newTab = window.open(url, '_blank');
    if (newTab) {
      try {
        newTab.opener = null;
      } catch (_e) {
        // Cross-origin or read-only opener protection
      }
      return { ok: true, blocked: false, url };
    }

    return {
      ok: false,
      blocked: true,
      url,
      error: 'Pop-up was blocked by your browser. Please allow pop-ups for this site so WhatsApp opens in a new tab.'
    };
  }

  return { ok: true, blocked: false, url };
};

/**
 * Opens WhatsApp with the payment reminder message only when Balance Due > ₹0 and phone is valid.
 */
export const openWhatsAppReminder = (member, gymName = '5050 Fitness Club') => {
  const message = buildPaymentReminderMessage(member, gymName);
  if (!message) {
    return { ok: false, error: 'No pending balance due. Payment reminder is not required.' };
  }
  const result = openWhatsAppChat(member?.phone, message);
  if (!result.ok) return result;
  return { ...result, message };
};
