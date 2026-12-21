import { formatCurrency, formatExcelDate } from './formatters.js';
import { normalizeWhatsAppPhone, openWhatsAppChat } from './whatsappReminder.js';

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

export const LOCALIZED_INQUIRY_TEMPLATES = {
  en: {
    NEW: FALLBACK_INQUIRY_TEMPLATES.NEW.body,
    FOLLOW_UP: FALLBACK_INQUIRY_TEMPLATES.FOLLOW_UP.body,
    TRIAL_BOOKED: FALLBACK_INQUIRY_TEMPLATES.TRIAL_BOOKED.body,
    INTERESTED: FALLBACK_INQUIRY_TEMPLATES.INTERESTED.body,
    LOST: FALLBACK_INQUIRY_TEMPLATES.LOST.body,
    ALL_PLANS: FALLBACK_INQUIRY_TEMPLATES.ALL_PLANS.body
  },
  hi: {
    NEW: '🏋️‍♂️ *{{gymName}} में आपका स्वागत है!*\n\nनमस्ते *{{name}}*,\n{{lastInquiryDate}} को हमसे संपर्क करने और विज़िट करने के लिए धन्यवाद!\n{{planLine}}\nहम आपकी फिटनेस यात्रा शुरू करने में आपकी मदद करने के लिए उत्साहित हैं। कृपया यहाँ रिप्लाई करें या किसी भी समय हमारे रिसेप्शन डेस्क पर पधारें! 💪🔥',
    FOLLOW_UP: '👋 *{{gymName}} की ओर से फ़ॉलो-अप*\n\nनमस्ते *{{name}}*,\nबस एक छोटा-सा रिमाइंडर! आपने *{{lastInquiryDate}}* को हमारे यहाँ पूछताछ की थी{{planClause}}।\n\nयदि आपके कोई प्रश्न हैं या आप इस सप्ताह शुरू करना चाहते हैं तो हमें बताएं — हमारे ट्रेनर्स आपके लक्ष्य प्राप्त करने में आपकी मदद के लिए तैयार हैं! 💪',
    TRIAL_BOOKED: '📅 *ट्रायल वर्कआउट रिमाइंडर — {{gymName}}*\n\nनमस्ते *{{name}}*,\n*{{gymName}}* में आपके ट्रायल सेशन के लिए हम आपका स्वागत करने के लिए उत्साहित हैं!\nकृपया साफ स्पोर्ट्स शूज़ और पानी की बोतल साथ लाएं। अपना पसंदीदा समय स्लॉट कन्फर्म करने के लिए यहाँ रिप्लाई करें! 🏋️‍♂️🔥',
    INTERESTED: '⭐ *विशेष फ़ॉलो-अप — {{gymName}}*\n\nनमस्ते *{{name}}*,\n*{{gymName}}* में रुचि दिखाने के लिए धन्यवाद{{planClause}}।\nइस सप्ताह हमारे पास स्लॉट उपलब्ध हैं और हम आपकी दिनचर्या के अनुसार सबसे बेहतर मेंबरशिप प्लान चुनने में आपकी मदद कर सकते हैं। क्या आप अपनी शुरू करने की तारीख तय करना चाहेंगे? 💪',
    LOST: '💪 *हम आपको {{gymName}} में देखकर बहुत खुश होंगे*\n\nनमस्ते *{{name}}*,\nआशा है आप स्वस्थ और खुश होंगे! जब भी आप फिर से अपना वर्कआउट शुरू करने के लिए तैयार हों, *{{gymName}}* के दरवाज़े आपके लिए हमेशा खुले हैं।\nहमारे नवीनतम मेंबरशिप प्लान देखने के लिए कभी भी रिप्लाई करें! 🔥',
    ALL_PLANS: '📋 *मेंबरशिप प्लान्स — {{gymName}}*\n\nनमस्ते *{{name}}*,\n*{{gymName}}* के हमारे वर्तमान मेंबरशिप प्लान्स इस प्रकार हैं:\n\n{{plansList}}\n\nजॉइन करने या ट्रायल सेशन बुक करने के लिए हमारे रिसेप्शन डेस्क पर आएं या यहाँ रिप्लाई करें! 💪🔥'
  },
  mr: {
    NEW: '🏋️‍♂️ *{{gymName}} मध्ये आपले स्वागत आहे!*\n\nनमस्कार *{{name}}*,\n{{lastInquiryDate}} रोजी आमच्याशी संपर्क साधल्याबद्दल आणि भेट दिल्याबद्दल धन्यवाद!\n{{planLine}}\nतुमचा फिटनेस प्रवास सुरू करण्यासाठी आम्ही तुम्हाला मदत करण्यास उत्सुक आहोत. कृपया येथे रिप्लाय करा किंवा कधीही आमच्या रिसेप्शन डेस्कला भेट द्या! 💪🔥',
    FOLLOW_UP: '👋 *{{gymName}} कडून फॉलो-अप*\n\nनमस्कार *{{name}}*,\nएक छोटीशी आठवण! तुम्ही *{{lastInquiryDate}}* रोजी आमच्याकडे चौकशी केली होती{{planClause}}.\n\nतुम्हाला काही प्रश्न असतील किंवा या आठवड्यात सुरुवात करायची असेल तर आम्हाला नक्की कळवा — आमचे ट्रेनर्स तुमचे ध्येय गाठण्यात मदत करण्यासाठी सज्ज आहेत! 💪',
    TRIAL_BOOKED: '📅 *ट्रायल वर्कआउट रिमाइंडर — {{gymName}}*\n\nनमस्कार *{{name}}*,\n*{{gymName}}* येथे तुमच्या ट्रायल सेशनसाठी आम्ही तुमचे स्वागत करण्यास उत्सुक आहोत!\nकृपया स्वच्छ स्पोर्ट्स शूज आणि पाण्याची बाटली सोबत आणा. तुमचा सोयीचा वेळ निश्चित करण्यासाठी येथे रिप्लाय करा! 🏋️‍♂️🔥',
    INTERESTED: '⭐ *विशेष फॉलो-अप — {{gymName}}*\n\nनमस्कार *{{name}}*,\n*{{gymName}}* मध्ये स्वारस्य दाखवल्याबद्दल धन्यवाद{{planClause}}.\nया आठवड्यात आमचे स्लॉट्स उपलब्ध आहेत आणि तुमच्या दिनचर्येनुसार सर्वोत्तम मेंबरशिप प्लॅन निवडण्यात आम्ही तुम्हाला मदत करू शकतो. तुम्ही तुमची सुरुवातीची तारीख निश्चित करू इच्छिता का? 💪',
    LOST: '💪 *तुम्हाला {{gymName}} मध्ये पाहून आम्हाला खूप आनंद होईल*\n\nनमस्कार *{{name}}*,\nआशा आहे तुम्ही मजेत असाल! जेव्हा केव्हा तुम्ही तुमचा वर्कआउट पुन्हा सुरू करण्यासाठी तयार असाल, तेव्हा *{{gymName}}* चे दरवाजे तुमच्यासाठी नेहमीच खुले आहेत.\nआमचे नवीनतम मेंबरशिप प्लॅन्स पाहण्यासाठी कधीही रिप्लाय करा! 🔥',
    ALL_PLANS: '📋 *मेंबरशिप प्लॅन्स — {{gymName}}*\n\nनमस्कार *{{name}}*,\n*{{gymName}}* मधील आमचे सध्याचे मेंबरशिप प्लॅन्स खालीलप्रमाणे आहेत:\n\n{{plansList}}\n\nजॉइन करण्यासाठी किंवा ट्रायल सेशन बुक करण्यासाठी आमच्या रिसेप्शन डेस्कला भेट द्या किंवा येथे रिप्लाय करा! 💪🔥'
  }
};

/**
 * Formats active gym plans into a clean WhatsApp bullet list.
 */
export const formatPlansListForWhatsApp = (plans = [], language = 'en') => {
  const activePlans = (plans || []).filter((p) => !p.status || String(p.status).toLowerCase() === 'active');
  if (activePlans.length === 0) {
    if (language === 'hi') return '• हमारे नवीनतम मेंबरशिप पैकेज के लिए जिम डेस्क पर संपर्क करें।';
    if (language === 'mr') return '• आमच्या नवीनतम मेंबरशिप पॅकेजेससाठी जिम डेस्कशी संपर्क साधा.';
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
 * Resolves the template body for a given templateKey and language ('en' | 'hi' | 'mr').
 */
export const getLocalizedInquiryTemplateBody = (templateKey, language = 'en', customEnglishBody = '') => {
  const lang = LOCALIZED_INQUIRY_TEMPLATES[language] ? language : 'en';
  if (lang === 'en' && customEnglishBody) {
    return customEnglishBody;
  }
  return (
    LOCALIZED_INQUIRY_TEMPLATES[lang]?.[templateKey] ||
    LOCALIZED_INQUIRY_TEMPLATES.en?.[templateKey] ||
    customEnglishBody ||
    ''
  );
};

/**
 * Renders an inquiry WhatsApp message from a template body (or templateKey + language) and context.
 */
export const renderInquiryWhatsAppMessage = ({
  templateBody,
  templateKey,
  language = 'en',
  inquiry,
  gymName = 'FiftyFifty Gym',
  plans = []
}) => {
  const lang = LOCALIZED_INQUIRY_TEMPLATES[language] ? language : 'en';
  const resolvedGym = (gymName || 'FiftyFifty Gym').trim();
  const name = inquiry?.name || (lang === 'hi' ? 'मित्र' : lang === 'mr' ? 'मित्र' : 'there');
  const planName = inquiry?.interestedPlanName || '';
  const fallbackRecent = lang === 'hi' ? 'हाल ही में' : lang === 'mr' ? 'नुकतेच' : 'recently';
  const lastDate = inquiry?.lastInquiryDate ? formatExcelDate(inquiry.lastInquiryDate) : fallbackRecent;

  let planLine = '';
  let planClause = '';
  if (planName) {
    if (lang === 'hi') {
      planLine = `आपने हमारे *${planName}* प्लान में रुचि दिखाई थी।\n`;
      planClause = ` (*${planName}* प्लान के संबंध में)`;
    } else if (lang === 'mr') {
      planLine = `तुम्ही आमच्या *${planName}* प्लॅनमध्ये स्वारस्य दाखवले होते.\n`;
      planClause = ` (*${planName}* प्लॅनबाबत)`;
    } else {
      planLine = `You showed interest in our *${planName}* plan.\n`;
      planClause = ` regarding *${planName}*`;
    }
  }

  const plansList = formatPlansListForWhatsApp(plans, lang);
  const effectiveBody = templateKey
    ? getLocalizedInquiryTemplateBody(templateKey, lang, templateBody)
    : (templateBody || '');

  const defaultPlanFallback =
    lang === 'hi'
      ? 'हमारे मेंबरशिप प्लान्स'
      : lang === 'mr'
        ? 'आमचे मेंबरशिप प्लॅन्स'
        : 'our membership plans';

  return String(effectiveBody)
    .replace(/\{\{gymName\}\}/g, resolvedGym)
    .replace(/\{\{name\}\}/g, name)
    .replace(/\{\{planName\}\}/g, planName || defaultPlanFallback)
    .replace(/\{\{lastInquiryDate\}\}/g, lastDate)
    .replace(/\{\{planLine\}\}/g, planLine)
    .replace(/\{\{planClause\}\}/g, planClause)
    .replace(/\{\{plansList\}\}/g, plansList);
};

export const openInquiryWhatsAppChat = (phone, message) => {
  if (!normalizeWhatsAppPhone(phone)) {
    return { ok: false, error: 'Valid 10-digit phone number is required to send WhatsApp message.' };
  }
  return openWhatsAppChat(phone, message);
};
