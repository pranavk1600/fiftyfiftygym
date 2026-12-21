import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  normalizeIndianMobileNumber,
  recalculateMemberPaymentSummary
} from '../services/member.service.js';
import { formatDisplayReceiptNumber } from '../utils/receiptHelper.js';
import { generateMembershipReceiptPdf } from '../services/pdf.service.js';
import { renderMemberRenewalHtml, renderMemberRenewalText } from '../services/email.service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendSrc = path.resolve(__dirname, '..');

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

console.log('\n==============================================================');
console.log('Backend Professional WhatsApp Payment Reminder Tests');
console.log('==============================================================\n');

test('Validates 10-digit Indian mobile numbers with and without +91 prefix', () => {
  const plain = normalizeIndianMobileNumber('9876543210');
  assert.equal(plain.valid, true);
  assert.equal(plain.phone10, '9876543210');
  assert.equal(plain.e164, '+919876543210');

  const withCode = normalizeIndianMobileNumber('+91 98765-43210');
  assert.equal(withCode.valid, true);
  assert.equal(withCode.phone10, '9876543210');

  const withLeadingZero = normalizeIndianMobileNumber('09123456789');
  assert.equal(withLeadingZero.valid, true);
  assert.equal(withLeadingZero.phone10, '9123456789');

  assert.equal(normalizeIndianMobileNumber('N/A').valid, false);
  assert.equal(normalizeIndianMobileNumber('0000000000').valid, false);
  assert.equal(normalizeIndianMobileNumber('5123456789').valid, false);
  assert.equal(normalizeIndianMobileNumber('12345').valid, false);
  assert.equal(normalizeIndianMobileNumber('').valid, false);
});

test('Scenario 1: Recalculates ₹1,500 pending balance accurately', () => {
  const summary = recalculateMemberPaymentSummary(
    { totalAmount: '2500.00', paidAmount: '1000.00', balanceAmount: '1500.00' },
    null,
    0
  );
  assert.equal(summary.totalAmount, 2500);
  assert.equal(summary.receivedAmount, 1000);
  assert.equal(summary.balanceDue, 1500);
  assert.equal(summary.hasPendingBalance, true);
});

test('Scenario 2: Recalculates ₹500 pending balance accurately', () => {
  const summary = recalculateMemberPaymentSummary(
    { totalAmount: '1200.00', paidAmount: '700.00', balanceAmount: '500.00' },
    null,
    0
  );
  assert.equal(summary.totalAmount, 1200);
  assert.equal(summary.receivedAmount, 700);
  assert.equal(summary.balanceDue, 500);
  assert.equal(summary.hasPendingBalance, true);
});

test('Scenario 3: Returns ₹0 balance and blocks pending flag for fully paid members', () => {
  const summary = recalculateMemberPaymentSummary(
    { totalAmount: '2500.00', paidAmount: '2500.00', balanceAmount: '0.00' },
    null,
    0
  );
  assert.equal(summary.balanceDue, 0);
  assert.equal(summary.hasPendingBalance, false);
});

test('Scenario 6: Recalculates using latest extra payment and blocks outdated reminder once settled', () => {
  const staleMember = { totalAmount: '2500.00', paidAmount: '1000.00', balanceAmount: '1500.00' };
  const afterPartial = recalculateMemberPaymentSummary(staleMember, null, 1000);
  assert.equal(afterPartial.receivedAmount, 2000);
  assert.equal(afterPartial.balanceDue, 500);
  assert.equal(afterPartial.hasPendingBalance, true);

  const afterCleared = recalculateMemberPaymentSummary(staleMember, null, 1500);
  assert.equal(afterCleared.receivedAmount, 2500);
  assert.equal(afterCleared.balanceDue, 0);
  assert.equal(afterCleared.hasPendingBalance, false);
});

test('Backend routes expose gym-scoped /payment-reminder and /whatsapp-number endpoints cleanly', () => {
  const routeCode = fs.readFileSync(path.join(backendSrc, 'routes', 'members.routes.js'), 'utf8');
  assert.ok(routeCode.includes("router.get('/:id/payment-reminder'"));
  assert.ok(routeCode.includes("router.patch('/:id/whatsapp-number'"));
  assert.ok(routeCode.includes('WHERE m.id = $1 AND m.gym_id = $2'));
  assert.ok(routeCode.includes('WHERE id = $2 AND gym_id = $3'));
  assert.ok(routeCode.includes('DUPLICATE_PHONE'));
});

test('POST /:id/renew validates & preserves contact details without creating duplicate member records', () => {
  const routeCode = fs.readFileSync(path.join(backendSrc, 'routes', 'members.routes.js'), 'utf8');
  const renewStart = routeCode.indexOf("router.post('/:id/renew'");
  const renewSection = routeCode.slice(renewStart, routeCode.indexOf("router.post('/:id/resend-invitation'"));

  assert.ok(renewSection.includes('normalizeIndianMobileNumber'), 'Renew validates Indian mobile numbers');
  assert.ok(renewSection.includes('let updatedPhone = existing.phone;'), 'Preserves existing phone if not updated');
  assert.ok(renewSection.includes('let updatedEmail = existing.email;'), 'Preserves existing email if not updated');
  assert.ok(renewSection.includes('DUPLICATE_EMAIL'), 'Checks duplicate email in gym');
  assert.ok(renewSection.includes('UPDATE members'), 'Updates existing member instead of inserting duplicate');
  assert.ok(renewSection.includes('sendMemberRenewalEmail'), 'Dispatches renewal email with receipt PDF');
});

test('formatDisplayReceiptNumber strips # and 5050- across PDF generation and email templates', async () => {
  assert.equal(formatDisplayReceiptNumber('5050-4391'), '4391');
  assert.equal(formatDisplayReceiptNumber('#5050-4391'), '4391');
  assert.equal(formatDisplayReceiptNumber('4391'), '4391');
  assert.equal(formatDisplayReceiptNumber('#3182'), '3182');
  assert.equal(formatDisplayReceiptNumber('5050-3088-34'), '3088');

  const pdfBuf = await generateMembershipReceiptPdf({
    gym: { name: '5050 Fitness Club' },
    member: { id: '5050_2115', name: 'rohit raykar' },
    plan: { name: '1 Month', price: 1200 },
    receipt: {
      receiptNumber: '5050-4391',
      issuedDate: '2026-11-17',
      joinDate: '2026-11-16',
      expiryDate: '2026-12-15',
      amount: 1200,
      paymentStatus: 'PAID',
      receiptType: 'PAYMENT_RECEIPT'
    }
  });
  assert.ok(Buffer.isBuffer(pdfBuf) && pdfBuf.slice(0, 5).toString('utf8') === '%PDF-');

  const renewalHtml = renderMemberRenewalHtml({
    gymName: '5050 Fitness Club',
    memberName: 'rohit raykar',
    idNo: '2115',
    planName: '1 Month',
    receiptNumber: '5050-4391'
  });
  assert.ok(renewalHtml.includes('>4391<'), 'Email HTML displays 4391 without # or 5050-');
  assert.ok(renewalHtml.includes('4391.pdf'), 'Email HTML references 4391.pdf');
  assert.equal(renewalHtml.includes('5050-4391'), false);

  const renewalText = renderMemberRenewalText({
    gymName: '5050 Fitness Club',
    memberName: 'rohit raykar',
    idNo: '2115',
    planName: '1 Month',
    receiptNumber: '5050-4391'
  });
  assert.ok(renewalText.includes('Receipt Number: 4391'));
  assert.equal(renewalText.includes('5050-4391'), false);
});

let passed = 0;
for (const { name, fn } of tests) {
  await fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

console.log(`\nBackend WhatsApp payment reminder tests passed: ${passed}/${tests.length}\n`);
