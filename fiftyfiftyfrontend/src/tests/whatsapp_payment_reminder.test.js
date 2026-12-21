import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatDisplayReceiptNumber } from '../shared/utils/formatters.js';
import {
  buildPaymentReminderMessage,
  buildRenewalWhatsAppMessage,
  buildWhatsAppUrl,
  openWhatsAppChat,
  openWhatsAppReminder,
  validateEmailAddress,
  validateIndianWhatsAppPhone
} from '../shared/utils/whatsappReminder.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const srcDir = path.resolve(__dirname, '..');

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

console.log('\n==============================================================');
console.log('Frontend Professional WhatsApp Payment Reminder Tests');
console.log('==============================================================\n');

test('Scenario 1: Generates exact dynamic payment reminder for ₹1,500 pending', () => {
  const member = {
    id: '5050_1',
    customMemberId: '1',
    name: 'Mahadevi Shinde',
    plan: '3 Months',
    joinDate: '2026-10-01',
    expiryDate: '2026-12-31',
    totalAmount: 2500,
    paidAmount: 1000,
    balanceAmount: 1500,
    phone: '9876543210'
  };

  const msg = buildPaymentReminderMessage(member, '5050 Fitness Club');
  assert.ok(msg, 'Reminder message should be generated');
  assert.ok(msg.includes('Hello *Mahadevi Shinde*,'));
  assert.ok(msg.includes('Greetings from *5050 Fitness Club!*'));
  assert.ok(msg.includes('Member ID: #1'));
  assert.ok(msg.includes('Member Name: Mahadevi Shinde'));
  assert.ok(msg.includes('Membership Plan: 3 Months'));
  assert.ok(msg.includes('Membership Validity: 01-10-2026 to 31-12-2026'));
  assert.ok(msg.includes('Total Membership Fee: ₹2,500'));
  assert.ok(msg.includes('Amount Received: ₹1,000'));
  assert.ok(msg.includes('*Pending Balance: ₹1,500*'));
  assert.ok(msg.includes('Stay Fit. Stay Healthy!'));
});

test('Scenario 2: Generates dynamic payment reminder for ₹500 pending', () => {
  const member = {
    id: '5050_2087',
    customMemberId: '2087',
    name: 'Kausthabh Londhe',
    plan: '1 Month',
    joinDate: '2026-11-01',
    expiryDate: '2026-11-30',
    totalAmount: 1200,
    paidAmount: 700,
    balanceAmount: 500,
    phone: '+91 9823456789'
  };

  const msg = buildPaymentReminderMessage(member, '5050 Fitness Club');
  assert.ok(msg.includes('Member ID: #2087'));
  assert.ok(msg.includes('Total Membership Fee: ₹1,200'));
  assert.ok(msg.includes('Amount Received: ₹700'));
  assert.ok(msg.includes('*Pending Balance: ₹500*'));
});

test('Scenario 3: Never generates or opens WhatsApp reminder when Balance Due is ₹0', () => {
  const paidMember = {
    id: '5050_3',
    customMemberId: '3',
    name: 'Sandeep Sathe',
    plan: '3 Months',
    joinDate: '2026-10-10',
    expiryDate: '2027-01-09',
    totalAmount: 2500,
    paidAmount: 2500,
    balanceAmount: 0,
    phone: '9876543210'
  };

  assert.equal(buildPaymentReminderMessage(paidMember, '5050 Fitness Club'), null);
  const res = openWhatsAppReminder(paidMember, '5050 Fitness Club');
  assert.equal(res.ok, false);
});

test('Scenarios 4 & 5: Validates missing vs saved Indian WhatsApp numbers and desktop/mobile URLs', () => {
  assert.equal(validateIndianWhatsAppPhone('N/A').valid, false);
  assert.equal(validateIndianWhatsAppPhone('0000000000').valid, false);
  assert.equal(validateIndianWhatsAppPhone('').valid, false);
  assert.equal(validateIndianWhatsAppPhone('4123456789').valid, false);

  const validPlain = validateIndianWhatsAppPhone('9876543210');
  assert.equal(validPlain.valid, true);
  assert.equal(validPlain.phone10, '9876543210');
  assert.equal(validPlain.displayPhone, '+91 9876543210');

  const validPrefix = validateIndianWhatsAppPhone('+91 98765 43210');
  assert.equal(validPrefix.valid, true);
  assert.equal(validPrefix.phone10, '9876543210');

  const desktopUrl = buildWhatsAppUrl('+91 9876543210', 'Test', false);
  assert.ok(desktopUrl.startsWith('https://web.whatsapp.com/send?phone=919876543210'));

  const mobileUrl = buildWhatsAppUrl('9876543210', 'Test', true);
  assert.ok(mobileUrl.startsWith('https://wa.me/919876543210?text='));
});

test('UI wiring removes Invite button, hides WhatsApp for ₹0 balance, and integrates AddWhatsAppNumberModal + live verification', () => {
  const colsCode = fs.readFileSync(
    path.join(srcDir, 'screens/owner/members/components/memberTableColumns.jsx'),
    'utf8'
  );
  assert.equal(colsCode.includes('Invite'), false, 'Invite button removed from Members table columns');
  assert.ok(colsCode.includes('hasPendingBalance'), 'WhatsApp button strictly gated by pending balance');

  const screenCode = fs.readFileSync(
    path.join(srcDir, 'screens/owner/members/MemberManagementScreen.jsx'),
    'utf8'
  );
  assert.equal(screenCode.includes('handleResendInvitation(m)'), false, 'Invite button removed from mobile cards too');
  assert.ok(screenCode.includes('/payment-reminder'), 'Fetches live recalculated DB balance before reminder');
  assert.ok(screenCode.includes('/whatsapp-number'), 'Persists explicitly saved WhatsApp number to DB');
  assert.ok(screenCode.includes('AddWhatsAppNumberModal'), 'Integrates AddWhatsAppNumberModal popup');

  const modalCode = fs.readFileSync(
    path.join(srcDir, 'screens/owner/members/components/AddWhatsAppNumberModal.jsx'),
    'utf8'
  );
  assert.ok(modalCode.includes('title="Add WhatsApp Number"'));
  assert.ok(modalCode.includes('Member Name'));
  assert.ok(modalCode.includes('Member ID'));
  assert.ok(modalCode.includes('WhatsApp Number'));
  assert.ok(modalCode.includes('Cancel'));
  assert.ok(modalCode.includes('Save & Continue'));
});

test('All WhatsApp actions open strictly in a NEW browser tab (_blank) and never replace current tab', () => {
  // Mock browser window to verify _blank, opener=null, no location.assign, and popup-block handling
  const openCalls = [];
  let locationAssignCalled = false;
  const mockTab = { opener: 'should-be-cleared' };

  globalThis.window = {
    open(url, target, features) {
      openCalls.push({ url, target, features });
      return mockTab;
    },
    location: {
      assign() {
        locationAssignCalled = true;
      }
    }
  };

  try {
    // Desktop opens web.whatsapp.com in _blank and severs opener
    const deskRes = openWhatsAppChat('9876543210', 'Hello Payment', false);
    assert.equal(deskRes.ok, true);
    assert.equal(deskRes.blocked, false);
    assert.equal(openCalls.length, 1);
    assert.equal(openCalls[0].target, '_blank');
    assert.ok(openCalls[0].url.startsWith('https://web.whatsapp.com/send?phone=919876543210'));
    assert.equal(mockTab.opener, null);
    assert.equal(locationAssignCalled, false);

    // Mobile also opens in _blank instead of replacing Tab 1 via location.assign
    const mobTab = { opener: 'x' };
    globalThis.window.open = (url, target) => {
      openCalls.push({ url, target });
      return mobTab;
    };
    const mobRes = openWhatsAppChat('9876543210', 'Hello Mobile', true);
    assert.equal(mobRes.ok, true);
    assert.equal(openCalls.length, 2);
    assert.equal(openCalls[1].target, '_blank');
    assert.ok(openCalls[1].url.startsWith('https://wa.me/919876543210'));
    assert.equal(mobTab.opener, null);
    assert.equal(locationAssignCalled, false);

    // Popup blocker returning null returns blocked: true without navigating current tab
    globalThis.window.open = () => null;
    const blockedRes = openWhatsAppChat('9876543210', 'Blocked Test', false);
    assert.equal(blockedRes.ok, false);
    assert.equal(blockedRes.blocked, true);
    assert.equal(locationAssignCalled, false);
  } finally {
    delete globalThis.window;
  }

  // Verify zero remaining location.assign or same-tab WhatsApp redirects across codebase
  const reminderCode = fs.readFileSync(path.join(srcDir, 'shared/utils/whatsappReminder.js'), 'utf8');
  assert.equal(reminderCode.includes('location.assign'), false, 'whatsappReminder must never overwrite current tab');

  const inquiryUtilCode = fs.readFileSync(path.join(srcDir, 'shared/utils/whatsappInquiry.js'), 'utf8');
  assert.ok(inquiryUtilCode.includes('openWhatsAppChat('), 'Inquiries route through unified new-tab openWhatsAppChat');

  const screenCode = fs.readFileSync(
    path.join(srcDir, 'screens/owner/members/MemberManagementScreen.jsx'),
    'utf8'
  );
  assert.equal(screenCode.includes('web.whatsapp.com'), false, 'New Member & Renewal use unified openWhatsAppChat');
});

test('Membership Renewal contact details, validation, message builder, and non-duplicate retry wiring', () => {
  assert.equal(validateEmailAddress('member@example.com').valid, true);
  assert.equal(validateEmailAddress('bad-email').valid, false);
  assert.equal(validateEmailAddress('').valid, false);

  const renewalMsg = buildRenewalWhatsAppMessage(
    {
      id: '5050_1',
      customMemberId: '1',
      name: 'Mahadevi Shinde',
      plan: '3 Months',
      durationMonths: 3,
      joinDate: '2026-10-01',
      expiryDate: '2026-12-31',
      totalAmount: 2500,
      paidAmount: 2000,
      balanceAmount: 500,
      receiptNumber: '4401'
    },
    '5050 Fitness Club'
  );
  assert.ok(renewalMsg.includes('Member ID: #1'));
  assert.ok(renewalMsg.includes('Receipt Number: 4401'));
  assert.ok(renewalMsg.includes('Member Name: Mahadevi Shinde'));
  assert.ok(renewalMsg.includes('Start Date: 01-10-2026'));
  assert.ok(renewalMsg.includes('End Date: 31-12-2026'));
  assert.ok(renewalMsg.includes('Total Amount: ₹2,500'));
  assert.ok(renewalMsg.includes('Received Amount: ₹2,000'));
  assert.ok(renewalMsg.includes('Balance Due: ₹500'));

  const renewModalCode = fs.readFileSync(
    path.join(srcDir, 'screens/owner/members/components/RenewPlanModal.jsx'),
    'utf8'
  );
  assert.ok(renewModalCode.includes('MEMBER CONTACT DETAILS'));
  assert.ok(renewModalCode.includes('Send Renewal Summary on WhatsApp'));
  assert.ok(renewModalCode.includes('Send Payment Receipt to Email'));
  assert.ok(renewModalCode.includes('validateIndianWhatsAppPhone'));
  assert.ok(renewModalCode.includes('validateEmailAddress'));

  const screenCode = fs.readFileSync(
    path.join(srcDir, 'screens/owner/members/MemberManagementScreen.jsx'),
    'utf8'
  );
  assert.ok(screenCode.includes('buildRenewalWhatsAppMessage'));
  assert.ok(screenCode.includes('/receipts/${effectiveReceiptId}/resend'), 'Retries failed email without creating duplicate receipt');
});

test('formatDisplayReceiptNumber removes # and 5050- across Popup, PDF download, WhatsApp, and History views', () => {
  assert.equal(formatDisplayReceiptNumber('5050-4391'), '4391');
  assert.equal(formatDisplayReceiptNumber('#5050-4391'), '4391');
  assert.equal(formatDisplayReceiptNumber('4391'), '4391');
  assert.equal(formatDisplayReceiptNumber('#3182'), '3182');
  assert.equal(formatDisplayReceiptNumber('5050-3088-34'), '3088');
  assert.equal(formatDisplayReceiptNumber(''), '');

  const renewalMsg = buildRenewalWhatsAppMessage(
    {
      id: '5050_2115',
      customMemberId: '2115',
      name: 'rohit raykar',
      plan: '1 Month',
      receiptNumber: '5050-4391'
    },
    '5050 Fitness Club'
  );
  assert.ok(renewalMsg.includes('Receipt Number: 4391'));
  assert.equal(renewalMsg.includes('#5050-4391'), false);
  assert.equal(renewalMsg.includes('5050-4391'), false);

  const modalCode = fs.readFileSync(
    path.join(srcDir, 'screens/owner/members/components/ReceiptViewerModal.jsx'),
    'utf8'
  );
  assert.ok(modalCode.includes('`Receipt: ${formatDisplayReceiptNumber(selectedReceipt.receiptNumber)}`'));
  assert.equal(modalCode.includes('#${selectedReceipt.receiptNumber}'), false);
  assert.equal(modalCode.includes('#${rcp.receiptNumber}'), false);

  const dlCode = fs.readFileSync(path.join(srcDir, 'shared/utils/receiptDownload.js'), 'utf8');
  assert.ok(dlCode.includes('formatDisplayReceiptNumber(receipt.receiptNumber)'));
});

console.log(`\nFrontend WhatsApp payment reminder tests passed: ${passed}/${passed}\n`);
