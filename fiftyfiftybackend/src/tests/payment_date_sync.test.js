import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeDateToYMD, syncMemberPaymentDate, syncMemberReceiptNumber } from '../services/member.service.js';

/**
 * Creates a lightweight in-memory SQL mock for membership_receipts,
 * member_subscriptions, and payments to verify syncMemberPaymentDate
 * without mutating any live database records.
 */
function createMockDb(seed) {
  const state = {
    receipts: seed.receipts.map((r) => ({ ...r })),
    subscriptions: seed.subscriptions.map((s) => ({ ...s })),
    payments: seed.payments.map((p) => ({ ...p }))
  };

  const dbClient = {
    state,
    async query(sql, params = []) {
      const normalized = sql.replace(/\s+/g, ' ').trim();

      // SELECT from membership_receipts
      if (normalized.startsWith('SELECT id, payment_id AS "paymentId"')) {
        const [memberId, gymId, receiptNumber] = params;
        let rows = state.receipts.filter(
          (r) => r.member_id === memberId && (!gymId || r.gym_id === gymId)
        );
        if (normalized.includes('receipt_number =')) {
          rows = rows.filter((r) => r.receipt_number === receiptNumber);
        }
        rows.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
        return {
          rows: rows.slice(0, 1).map((r) => ({
            id: r.id,
            paymentId: r.payment_id,
            subscriptionId: r.membership_subscription_id,
            receiptNumber: r.receipt_number,
            paymentReference: r.payment_reference || null
          }))
        };
      }

      // UPDATE membership_receipts
      if (normalized.startsWith('UPDATE membership_receipts SET issued_date')) {
        const [newDate, receiptId, gymId] = params;
        for (const r of state.receipts) {
          if (r.id === receiptId && (!gymId || r.gym_id === gymId)) {
            r.issued_date = newDate;
          }
        }
        return { rows: [] };
      }

      if (normalized.startsWith('UPDATE membership_receipts SET receipt_number')) {
        const [newReceiptNo, nextPaymentRef, receiptId, gymId] = params;
        for (const r of state.receipts) {
          if (r.id === receiptId && (!gymId || r.gym_id === gymId)) {
            r.receipt_number = newReceiptNo;
            if (nextPaymentRef !== null && nextPaymentRef !== undefined) {
              r.payment_reference = nextPaymentRef;
            }
          }
        }
        return { rows: [] };
      }

      // SELECT from member_subscriptions
      if (normalized.startsWith('SELECT id FROM member_subscriptions')) {
        const [memberId, gymId, receiptNumber] = params;
        let rows = state.subscriptions.filter(
          (s) => s.member_id === memberId && (!gymId || s.gym_id === gymId)
        );
        if (normalized.includes('receipt_number =')) {
          rows = rows.filter((s) => s.receipt_number === receiptNumber);
        }
        rows.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
        return { rows: rows.slice(0, 1).map((s) => ({ id: s.id })) };
      }

      // UPDATE member_subscriptions
      if (normalized.startsWith('UPDATE member_subscriptions SET payment_date')) {
        const [newDate, subId, gymId] = params;
        for (const s of state.subscriptions) {
          if (s.id === subId && (!gymId || s.gym_id === gymId)) {
            s.payment_date = newDate;
          }
        }
        return { rows: [] };
      }

      if (normalized.startsWith('UPDATE member_subscriptions SET receipt_number')) {
        const [newReceiptNo, subId, gymId] = params;
        for (const s of state.subscriptions) {
          if (s.id === subId && (!gymId || s.gym_id === gymId)) {
            s.receipt_number = newReceiptNo;
          }
        }
        return { rows: [] };
      }

      // SELECT single payment by id
      if (normalized.startsWith('SELECT id, notes FROM payments WHERE id')) {
        const [payId, gymId] = params;
        const rows = state.payments.filter((p) => p.id === payId && (!gymId || p.gym_id === gymId));
        return { rows: rows.slice(0, 1).map((p) => ({ id: p.id, notes: p.notes })) };
      }

      // UPDATE payments notes
      if (normalized.startsWith('UPDATE payments SET notes')) {
        const [nextNotes, payId, gymId] = params;
        for (const p of state.payments) {
          if (p.id === payId && (!gymId || p.gym_id === gymId)) {
            p.notes = nextNotes;
          }
        }
        return { rows: [] };
      }

      // UPDATE payments
      if (normalized.startsWith('UPDATE payments SET date')) {
        const [newDate, payId, gymId] = params;
        const updated = [];
        for (const p of state.payments) {
          if (p.id === payId && (!gymId || p.gym_id === gymId)) {
            p.date = newDate;
            updated.push({ id: p.id });
          }
        }
        return { rows: updated };
      }

      // SELECT from payments
      if (normalized.startsWith('SELECT id FROM payments')) {
        if (normalized.includes('notes ILIKE')) {
          const [memberId, gymId, p1, p2, p3] = params;
          const cleanToken = String(p3 || '').replace(/%/g, '').toLowerCase();
          const rows = state.payments
            .filter(
              (p) =>
                p.member_id === memberId &&
                (!gymId || p.gym_id === gymId) &&
                String(p.notes || '').toLowerCase().includes(cleanToken)
            )
            .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
          return { rows: rows.slice(0, 1).map((p) => ({ id: p.id })) };
        }

        if (normalized.includes('member_id IS NULL')) {
          const [gymId, memberName] = params;
          const rows = state.payments
            .filter(
              (p) =>
                p.gym_id === gymId &&
                p.member_id == null &&
                String(p.member_name || '').trim().toLowerCase() === String(memberName).trim().toLowerCase()
            )
            .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
          return { rows: rows.slice(0, 1).map((p) => ({ id: p.id })) };
        }

        const [memberId, gymId] = params;
        const rows = state.payments
          .filter((p) => p.member_id === memberId && (!gymId || p.gym_id === gymId))
          .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
        return { rows: rows.slice(0, 1).map((p) => ({ id: p.id })) };
      }

      throw new Error(`Unexpected SQL in mock: ${normalized}`);
    }
  };

  return dbClient;
}

test('normalizeDateToYMD handles DD-MM-YYYY, YYYY-MM-DD, ISO timestamps, and invalid dates', () => {
  assert.equal(normalizeDateToYMD('15-12-2026'), '2026-12-15');
  assert.equal(normalizeDateToYMD('15/12/2026'), '2026-12-15');
  assert.equal(normalizeDateToYMD('2026-12-15'), '2026-12-15');
  assert.equal(normalizeDateToYMD('2026-12-15T10:30:00.000Z'), '2026-12-15');
  assert.equal(normalizeDateToYMD('31-02-2026'), null);
  assert.equal(normalizeDateToYMD(''), null);
  assert.equal(normalizeDateToYMD(null), null);
});

test('syncMemberPaymentDate updates matching payment, receipt, and subscription while preserving amount/mode/status', async () => {
  const mockDb = createMockDb({
    receipts: [
      {
        id: 'rcp-2152',
        receipt_number: '2152',
        gym_id: 'gym-1',
        member_id: '2152',
        membership_subscription_id: 'sub-2152',
        payment_id: 'pay-2152',
        issued_date: '2026-11-01',
        created_at: '2026-11-01T10:00:00Z'
      }
    ],
    subscriptions: [
      {
        id: 'sub-2152',
        gym_id: 'gym-1',
        member_id: '2152',
        receipt_number: '2152',
        payment_date: '2026-11-01',
        start_date: '2026-11-01',
        end_date: '2026-12-01',
        created_at: '2026-11-01T10:00:00Z'
      }
    ],
    payments: [
      {
        id: 'pay-2152',
        gym_id: 'gym-1',
        member_id: '2152',
        member_name: 'Member 2152',
        amount: 1500,
        mode: 'UPI',
        status: 'paid',
        date: '2026-11-01',
        notes: 'Registration payment (Receipt #2152)',
        created_at: '2026-11-01T10:00:00Z'
      }
    ]
  });

  const res = await syncMemberPaymentDate({
    dbClient: mockDb,
    gymId: 'gym-1',
    memberId: '2152',
    memberName: 'Member 2152',
    paymentDate: '15-12-2026',
    receiptNumber: '2152'
  });

  assert.equal(res.normalizedDate, '2026-12-15');
  assert.equal(res.updatedPaymentId, 'pay-2152');
  assert.equal(res.updatedReceiptId, 'rcp-2152');
  assert.equal(res.updatedSubscriptionId, 'sub-2152');

  assert.equal(mockDb.state.payments.length, 1);
  assert.equal(mockDb.state.payments[0].date, '2026-12-15');
  assert.equal(mockDb.state.payments[0].amount, 1500);
  assert.equal(mockDb.state.payments[0].mode, 'UPI');
  assert.equal(mockDb.state.payments[0].status, 'paid');
  assert.equal(mockDb.state.receipts[0].issued_date, '2026-12-15');
  assert.equal(mockDb.state.subscriptions[0].payment_date, '2026-12-15');
  assert.equal(mockDb.state.subscriptions[0].start_date, '2026-11-01');
});

test('syncMemberPaymentDate updates only the edited receipt/payment when a member has multiple receipts', async () => {
  const mockDb = createMockDb({
    receipts: [
      {
        id: 'rcp-1',
        receipt_number: '2152',
        gym_id: 'gym-1',
        member_id: '2152',
        membership_subscription_id: 'sub-1',
        payment_id: 'pay-1',
        issued_date: '2026-10-05',
        created_at: '2026-10-05T10:00:00Z'
      },
      {
        id: 'rcp-2',
        receipt_number: '2199',
        gym_id: 'gym-1',
        member_id: '2152',
        membership_subscription_id: 'sub-2',
        payment_id: 'pay-2',
        issued_date: '2026-11-05',
        created_at: '2026-11-05T10:00:00Z'
      }
    ],
    subscriptions: [
      {
        id: 'sub-1',
        gym_id: 'gym-1',
        member_id: '2152',
        receipt_number: '2152',
        payment_date: '2026-10-05',
        created_at: '2026-10-05T10:00:00Z'
      },
      {
        id: 'sub-2',
        gym_id: 'gym-1',
        member_id: '2152',
        receipt_number: '2199',
        payment_date: '2026-11-05',
        created_at: '2026-11-05T10:00:00Z'
      }
    ],
    payments: [
      {
        id: 'pay-1',
        gym_id: 'gym-1',
        member_id: '2152',
        member_name: 'Member 2152',
        amount: 1200,
        mode: 'Cash',
        status: 'paid',
        date: '2026-10-05',
        notes: 'Registration payment (Receipt #2152)',
        created_at: '2026-10-05T10:00:00Z'
      },
      {
        id: 'pay-2',
        gym_id: 'gym-1',
        member_id: '2152',
        member_name: 'Member 2152',
        amount: 2000,
        mode: 'UPI',
        status: 'paid',
        date: '2026-11-05',
        notes: 'Plan renewal (Receipt #2199)',
        created_at: '2026-11-05T10:00:00Z'
      },
      {
        id: 'pay-other-gym',
        gym_id: 'gym-2',
        member_id: '2152',
        member_name: 'Other Gym Member',
        amount: 999,
        mode: 'Cash',
        status: 'paid',
        date: '2026-11-05',
        notes: 'Receipt #2199',
        created_at: '2026-11-05T10:00:00Z'
      }
    ]
  });

  const res = await syncMemberPaymentDate({
    dbClient: mockDb,
    gymId: 'gym-1',
    memberId: '2152',
    memberName: 'Member 2152',
    paymentDate: '2026-12-15',
    receiptNumber: '2199'
  });

  assert.equal(res.updatedPaymentId, 'pay-2');
  assert.equal(res.updatedReceiptId, 'rcp-2');
  assert.equal(res.updatedSubscriptionId, 'sub-2');

  // Historical payment & other gym payment remain untouched
  assert.equal(mockDb.state.payments.find((p) => p.id === 'pay-1').date, '2026-10-05');
  assert.equal(mockDb.state.payments.find((p) => p.id === 'pay-2').date, '2026-12-15');
  assert.equal(mockDb.state.payments.find((p) => p.id === 'pay-other-gym').date, '2026-11-05');
  assert.equal(mockDb.state.receipts.find((r) => r.id === 'rcp-1').issued_date, '2026-10-05');
  assert.equal(mockDb.state.receipts.find((r) => r.id === 'rcp-2').issued_date, '2026-12-15');
});

test('syncMemberReceiptNumber updates receipt_number across receipts, subscriptions, and payment notes without altering Member ID', async () => {
  const mockDb = createMockDb({
    receipts: [
      {
        id: 'rcp-2171',
        receipt_number: '2171',
        gym_id: 'gym-1',
        member_id: '2171',
        membership_subscription_id: 'sub-2171',
        payment_id: 'pay-2171',
        payment_reference: 'REG-2171',
        issued_date: '2026-12-15',
        created_at: '2026-12-15T10:00:00Z'
      }
    ],
    subscriptions: [
      {
        id: 'sub-2171',
        gym_id: 'gym-1',
        member_id: '2171',
        receipt_number: '2171',
        payment_date: '2026-12-15',
        created_at: '2026-12-15T10:00:00Z'
      }
    ],
    payments: [
      {
        id: 'pay-2171',
        gym_id: 'gym-1',
        member_id: '2171',
        member_name: 'Vijay bhosale',
        amount: 2800,
        mode: 'UPI',
        status: 'paid',
        date: '2026-12-15',
        notes: 'Registration payment (Receipt #2171)',
        created_at: '2026-12-15T10:00:00Z'
      }
    ]
  });

  const res = await syncMemberReceiptNumber({
    dbClient: mockDb,
    gymId: 'gym-1',
    memberId: '2171',
    oldReceiptNumber: '2171',
    newReceiptNumber: '1600'
  });

  assert.equal(res.updatedReceiptId, 'rcp-2171');
  assert.equal(res.updatedSubscriptionId, 'sub-2171');
  assert.equal(res.updatedPaymentId, 'pay-2171');

  assert.equal(mockDb.state.receipts[0].receipt_number, '1600');
  assert.equal(mockDb.state.receipts[0].payment_reference, 'REG-1600');
  assert.equal(mockDb.state.receipts[0].member_id, '2171');
  assert.equal(mockDb.state.subscriptions[0].receipt_number, '1600');
  assert.equal(mockDb.state.payments[0].notes, 'Registration payment (Receipt #1600)');
  assert.equal(mockDb.state.payments[0].amount, 2800);
});
