import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FALLBACK_INQUIRY_TEMPLATES,
  LOCALIZED_INQUIRY_TEMPLATES,
  renderInquiryWhatsAppMessage
} from '../shared/utils/whatsappInquiry.js';
import { buildPaymentReminderMessage } from '../shared/utils/whatsappReminder.js';
import {
  copyImageFileToClipboard,
  formatAttachmentSize,
  validateGymPhotoFile
} from '../shared/utils/whatsappAttachment.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const srcDir = path.resolve(__dirname, '..');

let passed = 0;
let total = 0;

function test(name, fn) {
  total++;
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

console.log('\n======================================================');
console.log('Frontend WhatsApp Multi-Language Translation Tests');
console.log('======================================================\n');

const sampleInquiry = {
  name: 'Rohan Sharma',
  phone: '9876543210',
  interestedPlanName: 'Quarterly Pro',
  lastInquiryDate: '2026-12-21',
  status: 'NEW'
};

const samplePlans = [
  { name: 'Monthly Fit', durationDays: 30, price: 1500, status: 'active' },
  { name: 'Quarterly Pro', durationDays: 90, price: 4000, status: 'active' }
];

const gymName = '5050 Fitness Club';
const templateKeys = ['NEW', 'FOLLOW_UP', 'TRIAL_BOOKED', 'INTERESTED', 'LOST', 'ALL_PLANS'];

test('All 6 inquiry templates exist in English, Hindi, and Marathi', () => {
  for (const lang of ['en', 'hi', 'mr']) {
    for (const key of templateKeys) {
      assert.ok(
        typeof LOCALIZED_INQUIRY_TEMPLATES[lang]?.[key] === 'string' &&
          LOCALIZED_INQUIRY_TEMPLATES[lang][key].length > 20,
        `Missing ${lang} translation for ${key}`
      );
    }
  }
});

test('All 6 inquiry templates translate cleanly into English, Hindi, and Marathi while preserving variables, bold, and emojis', () => {
  for (const key of templateKeys) {
    const enMsg = renderInquiryWhatsAppMessage({
      templateBody: FALLBACK_INQUIRY_TEMPLATES[key].body,
      templateKey: key,
      language: 'en',
      inquiry: sampleInquiry,
      gymName,
      plans: samplePlans
    });
    const hiMsg = renderInquiryWhatsAppMessage({
      templateBody: FALLBACK_INQUIRY_TEMPLATES[key].body,
      templateKey: key,
      language: 'hi',
      inquiry: sampleInquiry,
      gymName,
      plans: samplePlans
    });
    const mrMsg = renderInquiryWhatsAppMessage({
      templateBody: FALLBACK_INQUIRY_TEMPLATES[key].body,
      templateKey: key,
      language: 'mr',
      inquiry: sampleInquiry,
      gymName,
      plans: samplePlans
    });

    for (const [lang, msg] of [['en', enMsg], ['hi', hiMsg], ['mr', mrMsg]]) {
      assert.ok(msg.includes('*Rohan Sharma*'), `${lang} ${key} preserves member name in bold`);
      assert.ok(msg.includes('5050 Fitness Club'), `${lang} ${key} preserves gym name`);
      assert.equal(msg.includes('{{'), false, `${lang} ${key} has no unresolved placeholders`);
      if (key === 'NEW' || key === 'FOLLOW_UP' || key === 'INTERESTED') {
        assert.ok(msg.includes('*Quarterly Pro*'), `${lang} ${key} preserves plan name`);
      }
      if (key === 'ALL_PLANS') {
        assert.ok(msg.includes('*Monthly Fit*'), `${lang} ${key} includes plans list`);
      }
    }

    assert.ok(hiMsg.includes('नमस्ते'), `Hindi ${key} uses Hindi greeting`);
    assert.ok(mrMsg.includes('नमस्कार'), `Marathi ${key} uses Marathi greeting`);
    assert.notEqual(hiMsg, enMsg, `Hindi ${key} differs from English`);
    assert.notEqual(mrMsg, enMsg, `Marathi ${key} differs from English`);
    assert.notEqual(hiMsg, mrMsg, `Marathi ${key} differs from Hindi`);
  }
});

test('Payment reminder translates cleanly into English, Hindi, and Marathi while preserving amounts, IDs, and names', () => {
  const member = {
    id: 'm1',
    customMemberId: '2117',
    name: 'Aniket Patil',
    plan: 'Quarterly Pro',
    joinDate: '2026-10-01',
    expiryDate: '2026-12-31',
    totalAmount: 4000,
    paidAmount: 2500,
    balanceAmount: 1500
  };

  const en = buildPaymentReminderMessage(member, gymName, 'en');
  const hi = buildPaymentReminderMessage(member, gymName, 'hi');
  const mr = buildPaymentReminderMessage(member, gymName, 'mr');

  for (const msg of [en, hi, mr]) {
    assert.ok(msg.includes('*Aniket Patil*'));
    assert.ok(msg.includes('5050 Fitness Club'));
    assert.ok(msg.includes('#2117'));
    assert.ok(msg.includes('Quarterly Pro'));
    assert.ok(msg.includes('₹1,500'));
  }

  assert.ok(hi.includes('बकाया राशि'));
  assert.ok(mr.includes('बाकी रक्कम'));
});

test('InquiryWhatsAppModal and WhatsAppReminderModal integrate WhatsAppLanguageSelector', () => {
  const inquiryModalCode = fs.readFileSync(
    path.join(srcDir, 'screens/owner/inquiries/components/InquiryWhatsAppModal.jsx'),
    'utf8'
  );
  assert.ok(inquiryModalCode.includes('WhatsAppLanguageSelector'), 'Inquiry modal renders language selector');
  assert.ok(inquiryModalCode.includes("useState('en')"), 'Inquiry modal defaults to English');
  assert.ok(inquiryModalCode.includes('openInquiryWhatsAppChat(inquiry.phone, messageText)'), 'Sends exact preview text');

  const reminderModalCode = fs.readFileSync(
    path.join(srcDir, 'screens/owner/members/components/WhatsAppReminderModal.jsx'),
    'utf8'
  );
  assert.ok(reminderModalCode.includes('WhatsAppLanguageSelector'), 'Reminder modal renders language selector');
  assert.ok(reminderModalCode.includes("useState('en')"), 'Reminder modal defaults to English');
});

test('validateGymPhotoFile accepts JPG, JPEG, PNG, and WEBP gym photos/banners and rejects invalid or oversized files', () => {
  assert.deepEqual(validateGymPhotoFile({ name: 'gym-floor.jpg', type: 'image/jpeg', size: 204800 }), { valid: true, error: '' });
  assert.deepEqual(validateGymPhotoFile({ name: 'promo-flex.jpeg', type: 'image/jpeg', size: 512000 }), { valid: true, error: '' });
  assert.deepEqual(validateGymPhotoFile({ name: 'offer-banner.png', type: 'image/png', size: 1024000 }), { valid: true, error: '' });
  assert.deepEqual(validateGymPhotoFile({ name: 'summer-flex.webp', type: 'image/webp', size: 409600 }), { valid: true, error: '' });

  const invalidExt = validateGymPhotoFile({ name: 'brochure.pdf', type: 'application/pdf', size: 1024 });
  assert.equal(invalidExt.valid, false);
  assert.ok(invalidExt.error.includes('JPG, JPEG, PNG, or WEBP'));

  const oversized = validateGymPhotoFile({ name: 'huge-flex.png', type: 'image/png', size: 11 * 1024 * 1024 });
  assert.equal(oversized.valid, false);
  assert.ok(oversized.error.includes('10 MB'));

  assert.equal(formatAttachmentSize(500), '500 B');
  assert.equal(formatAttachmentSize(2048), '2.0 KB');
  assert.equal(formatAttachmentSize(2 * 1024 * 1024), '2.0 MB');
});

test('InquiryWhatsAppModal integrates optional Gym Photo attachment with user-assisted WhatsApp workflow', () => {
  const inquiryModalCode = fs.readFileSync(
    path.join(srcDir, 'screens/owner/inquiries/components/InquiryWhatsAppModal.jsx'),
    'utf8'
  );
  assert.ok(inquiryModalCode.includes('WhatsAppPhotoAttachment'), 'Renders WhatsAppPhotoAttachment');
  assert.ok(inquiryModalCode.includes('handleSelectPhoto'), 'Supports selecting/replacing photo');
  assert.ok(inquiryModalCode.includes('handleRemovePhoto'), 'Supports removing photo');
  assert.ok(inquiryModalCode.includes('copyImageFileToClipboard'), 'Prepares image via clipboard for user-assisted attach');
  assert.ok(inquiryModalCode.includes('downloadGymPhotoForAttachment'), 'Falls back to temporary download if clipboard fails');
  assert.ok(inquiryModalCode.includes('Paste your gym photo using Ctrl+V in WhatsApp Web.'), 'Shows exact Ctrl+V instruction on clipboard success');
  assert.ok(inquiryModalCode.includes('isPhotoEnabled'), 'Keeps text-only flow when attachment is disabled');

  const attachmentComponentCode = fs.readFileSync(
    path.join(srcDir, 'shared/components/WhatsAppPhotoAttachment/WhatsAppPhotoAttachment.jsx'),
    'utf8'
  );
  assert.ok(attachmentComponentCode.includes('Attach Gym Photo (Optional)'), 'Displays Attach Gym Photo (Optional)');
  assert.ok(attachmentComponentCode.includes('Send Gym Photo with Message'), 'Displays Send Gym Photo with Message toggle');
  assert.ok(attachmentComponentCode.includes('Upload Photo'), 'Displays Upload Photo button');
  assert.ok(attachmentComponentCode.includes('Remove Photo'), 'Displays Remove Photo button');
});

test('copyImageFileToClipboard writes image/png Blob via ClipboardItem and reports failure honestly', async () => {
  const origNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const origClip = Object.getOwnPropertyDescriptor(globalThis, 'ClipboardItem');
  const writtenItems = [];

  try {
    class MockClipboardItem {
      constructor(data) {
        this.data = data;
      }
    }
    Object.defineProperty(globalThis, 'ClipboardItem', { configurable: true, value: MockClipboardItem });
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        clipboard: {
          write: async (items) => {
            writtenItems.push(items);
          }
        }
      }
    });

    const pngBlob = new Blob(['fake-png'], { type: 'image/png' });
    const okRes = await copyImageFileToClipboard(pngBlob, pngBlob);
    assert.equal(okRes.copied, true);
    assert.equal(writtenItems.length, 1);
    assert.equal(writtenItems[0][0].data['image/png'], pngBlob);

    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        clipboard: {
          write: async () => {
            throw new Error('NotAllowedError');
          }
        }
      }
    });
    const failRes = await copyImageFileToClipboard(pngBlob, pngBlob);
    assert.equal(failRes.copied, false);
  } finally {
    if (origNav) Object.defineProperty(globalThis, 'navigator', origNav);
    else delete globalThis.navigator;
    if (origClip) Object.defineProperty(globalThis, 'ClipboardItem', origClip);
    else delete globalThis.ClipboardItem;
  }
});

console.log(`\nFrontend WhatsApp Translation tests passed: ${passed}/${total}\n`);
