import React, { useState, useEffect, useMemo } from 'react';
import { Receipt, Plus, Printer, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '../../../shared/components/Button/Button';
import { Table } from '../../../shared/components/Table/Table';
import { Badge } from '../../../shared/components/Badge/Badge';
import { Modal } from '../../../shared/components/Modal/Modal';
import { Input } from '../../../shared/components/Input/Input';
import { formatCurrency, formatDate, formatDisplayReceiptNumber } from '../../../shared/utils/formatters';
import {
  COLLECTION_MONTH_OPTIONS,
  COLLECTION_YEAR_OPTIONS,
  calculateMonthlyCollections,
  calculateTodayCollections,
  calculateYearlyCollections,
  filterPaymentsByMonthYear,
  getDisplayMemberId
} from '../../../shared/utils/paymentCollections';
import { useToast } from '../../../context/ToastContext';
import { useAuth } from '../../../context/AuthContext';
import { apiClient } from '../../../shared/services/apiClient';

export const PaymentManagementScreen = () => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [selectedReceipt, setSelectedReceipt] = useState(null);
  const [isRecordModalOpen, setIsRecordModalOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [modeFilter, setModeFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [plans, setPlans] = useState([]);
  const [currentPage, setCurrentPage] = useState(1);
  const PAGE_SIZE = 25;

  const todayStr = new Date().toLocaleDateString('en-CA');
  const [selectedMonth, setSelectedMonth] = useState(() => todayStr.substring(5, 7));
  const [selectedMonthYear, setSelectedMonthYear] = useState(() => todayStr.substring(0, 4));
  const [selectedYearlyYear, setSelectedYearlyYear] = useState(() => todayStr.substring(0, 4));

  const [paymentForm, setPaymentForm] = useState({
    memberName: '',
    amount: '',
    mode: 'UPI',
    plan: 'General Membership',
    status: 'paid'
  });

  const [payments, setPayments] = useState([]);

  const fetchPayments = async () => {
    try {
      setLoading(true);
      const res = await apiClient.get('/payments');
      const data = res.data?.data || res.data || res;
      setPayments(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Failed to fetch payments:', err);
      setPayments([]);
    } finally {
      setLoading(false);
    }
  };

  const fetchPlans = async () => {
    try {
      const res = await apiClient.get('/plans');
      const data = res.data?.data || res.data || res;
      if (Array.isArray(data) && data.length > 0) {
        setPlans(data);
        setPaymentForm((prev) => ({ ...prev, plan: data[0].name }));
      }
    } catch (_e) {
      setPlans([]);
    }
  };

  useEffect(() => {
    fetchPayments();
    fetchPlans();
  }, []);

  const handleRecordPayment = async (e) => {
    e.preventDefault();
    if (!paymentForm.memberName || !paymentForm.amount) {
      showToast('Please enter member name and payment amount', 'warning');
      return;
    }

    try {
      const res = await apiClient.post('/payments', {
        memberName: paymentForm.memberName.trim(),
        amount: Number(paymentForm.amount),
        mode: paymentForm.mode,
        plan: paymentForm.plan,
        status: paymentForm.status
      });

      const saved = res.data?.data || res.data || res;
      setPayments((prev) => [saved, ...prev]);
      setIsRecordModalOpen(false);
      setPaymentForm({
        memberName: '',
        amount: '',
        mode: 'UPI',
        plan: plans[0]?.name || 'General Membership',
        status: 'paid'
      });
      showToast(`Payment of ₹${saved.amount || paymentForm.amount} recorded for ${saved.memberName || paymentForm.memberName}`, 'success');
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to record payment', 'error');
    }
  };

  const columns = [
    {
      header: 'Member ID',
      key: 'customMemberId',
      render: (p) => {
        const displayId = getDisplayMemberId(p);
        return (
          <span style={{ fontWeight: 600, color: displayId === '—' ? 'var(--text-muted)' : 'var(--text-primary)' }}>
            {displayId}
          </span>
        );
      }
    },
    {
      header: 'Member',
      key: 'memberName',
      render: (p) => <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{p.memberName}</span>
    },
    {
      header: 'Amount Paid',
      key: 'amount',
      render: (p) => (
        <span style={{ fontWeight: 700, color: 'var(--brand-accent)' }}>
          {formatCurrency(p.amount)}
        </span>
      )
    },
    {
      header: 'Payment Mode',
      key: 'mode',
      render: (p) => (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.85rem' }}>
          <Badge status="info">{p.mode}</Badge>
        </span>
      )
    },
    {
      header: 'Date',
      key: 'date',
      render: (p) => formatDate(p.date)
    },
    {
      header: 'Status',
      key: 'status',
      render: (p) => <Badge status={p.status} />
    },
    {
      header: 'Receipt',
      key: 'actions',
      render: (p) => (
        <button
          className="btn btn-secondary btn-sm"
          onClick={() => setSelectedReceipt(p)}
          title="Print or view receipt"
        >
          <Receipt size={14} />
          <span>Receipt</span>
        </button>
      )
    }
  ];

  const periodPayments = useMemo(
    () => filterPaymentsByMonthYear(payments, selectedMonth, selectedMonthYear),
    [payments, selectedMonth, selectedMonthYear]
  );

  const filteredPayments = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return periodPayments.filter((p) => {
      const matchesSearch =
        !term ||
        String(p.memberName || '').toLowerCase().includes(term) ||
        String(getDisplayMemberId(p) || '').toLowerCase().includes(term) ||
        String(p.receiptNumber || '').toLowerCase().includes(term) ||
        formatDisplayReceiptNumber(p.receiptNumber || '').toLowerCase().includes(term) ||
        String(p.id || '').toLowerCase().includes(term) ||
        formatDisplayReceiptNumber(p.id).toLowerCase().includes(term);
      const matchesMode = modeFilter === 'ALL' || p.mode === modeFilter;
      return matchesSearch && matchesMode;
    });
  }, [periodPayments, searchTerm, modeFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredPayments.length / PAGE_SIZE));

  // Reset pagination to page 1 when month, year, search, or mode filter changes
  useEffect(() => {
    setCurrentPage(1);
  }, [selectedMonth, selectedMonthYear, searchTerm, modeFilter]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedPayments = useMemo(() => {
    const startIdx = (currentPage - 1) * PAGE_SIZE;
    return filteredPayments.slice(startIdx, startIdx + PAGE_SIZE);
  }, [filteredPayments, currentPage]);

  const selectedMonthLabel =
    COLLECTION_MONTH_OPTIONS.find((m) => m.value === selectedMonth)?.label || selectedMonth;

  const todayCollections = useMemo(
    () => calculateTodayCollections(payments, todayStr),
    [payments, todayStr]
  );

  const monthCollections = useMemo(
    () => calculateMonthlyCollections(payments, selectedMonth, selectedMonthYear),
    [payments, selectedMonth, selectedMonthYear]
  );

  const yearlyCollections = useMemo(
    () => calculateYearlyCollections(payments, selectedYearlyYear),
    [payments, selectedYearlyYear]
  );

  return (
    <div className="animate-fade-in">
      {/* Top Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 28, flexWrap: 'wrap', gap: 16 }}>
        <div>
          <h1 style={{ fontSize: '1.85rem', marginBottom: 4, color: 'var(--text-primary)' }}>Payment Management</h1>
          <p style={{ color: 'var(--text-secondary)' }}>
            Track collections, record cash/UPI transactions, and issue receipts
          </p>
        </div>
        <Button onClick={() => setIsRecordModalOpen(true)}>
          <Plus size={18} />
          <span>Record New Payment</span>
        </Button>
      </div>

      {/* Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: 20, marginBottom: 28 }}>
        <div style={{
          background: 'var(--bg-surface)',
          padding: 24,
          borderRadius: 'var(--radius-lg)',
          border: '1px solid var(--border-subtle)',
          boxShadow: 'var(--shadow-sm)',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between'
        }}>
          <div style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', fontWeight: 500 }}>Today's Collections</div>
          <div style={{ fontSize: '1.75rem', fontWeight: 800, color: 'var(--text-primary)', marginTop: 8 }}>
            {formatCurrency(todayCollections)}
          </div>
        </div>

        <div style={{
          background: 'var(--bg-surface)',
          padding: 24,
          borderRadius: 'var(--radius-lg)',
          border: '1px solid var(--border-subtle)',
          boxShadow: 'var(--shadow-sm)',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', fontWeight: 500 }}>Monthly Collections</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <select
                className="input-control"
                aria-label="Select month for Monthly Collections"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                style={{
                  width: 'auto',
                  minWidth: '100px',
                  height: '30px',
                  padding: '2px 8px',
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  borderRadius: 'var(--radius-md, 8px)'
                }}
              >
                {COLLECTION_MONTH_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <select
                className="input-control"
                aria-label="Select year for Monthly Collections"
                value={selectedMonthYear}
                onChange={(e) => setSelectedMonthYear(e.target.value)}
                style={{
                  width: 'auto',
                  minWidth: '72px',
                  height: '30px',
                  padding: '2px 8px',
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  borderRadius: 'var(--radius-md, 8px)'
                }}
              >
                {COLLECTION_YEAR_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 800, color: 'var(--brand-accent)', marginTop: 8 }}>
            {formatCurrency(monthCollections)}
          </div>
        </div>

        <div style={{
          background: 'var(--bg-surface)',
          padding: 24,
          borderRadius: 'var(--radius-lg)',
          border: '1px solid var(--border-subtle)',
          boxShadow: 'var(--shadow-sm)',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', fontWeight: 500 }}>Yearly Collections</span>
            <select
              className="input-control"
              aria-label="Select year for Yearly Collections"
              value={selectedYearlyYear}
              onChange={(e) => setSelectedYearlyYear(e.target.value)}
              style={{
                width: 'auto',
                minWidth: '76px',
                height: '30px',
                padding: '2px 8px',
                fontSize: '0.78rem',
                fontWeight: 600,
                cursor: 'pointer',
                borderRadius: 'var(--radius-md, 8px)'
              }}
            >
              {COLLECTION_YEAR_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 800, color: 'var(--brand-accent)', marginTop: 8 }}>
            {formatCurrency(yearlyCollections)}
          </div>
        </div>
      </div>

      {/* Search and Filters Bar */}
      <div style={{
        display: 'flex',
        gap: 16,
        marginBottom: 20,
        flexWrap: 'wrap',
        background: 'var(--bg-surface)',
        padding: '16px 20px',
        borderRadius: 'var(--radius-lg)',
        border: '1px solid var(--border-subtle)',
        boxShadow: 'var(--shadow-sm)'
      }}>
        <div style={{ position: 'relative', flex: 1, minWidth: 'min(100%, 220px)' }}>
          <input
            type="text"
            className="input-control"
            placeholder="Search payments by member name, member ID, or receipt number..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', fontWeight: 500 }}>Payment Mode:</span>
          <select
            className="input-control"
            style={{ width: 'auto', padding: '10px 16px' }}
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value)}
          >
            <option value="ALL">All Modes</option>
            <option value="UPI">UPI</option>
            <option value="CASH">Cash</option>
            <option value="ONLINE">Online</option>
            <option value="CARD">Card</option>
          </select>
        </div>
      </div>

      <Table
        columns={columns}
        data={paginatedPayments}
        emptyMessage={
          loading
            ? 'Loading payment records...'
            : payments.length === 0
              ? "No payment records available. Click 'Record New Payment' to issue a receipt."
              : periodPayments.length === 0
                ? `No payment records found for ${selectedMonthLabel} ${selectedMonthYear}.`
                : `No payment records found for ${selectedMonthLabel} ${selectedMonthYear} matching your search or mode filter.`
        }
      />

      {filteredPayments.length > PAGE_SIZE && (
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
          marginTop: 16,
          padding: '12px 16px',
          background: 'var(--bg-surface)',
          borderRadius: 'var(--radius-lg)',
          border: '1px solid var(--border-subtle)'
        }}>
          <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
            Showing {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, filteredPayments.length)} of {filteredPayments.length} payments ({selectedMonthLabel} {selectedMonthYear})
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Button
              variant="secondary"
              size="sm"
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft size={15} />
              <span>Prev</span>
            </Button>
            <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)', padding: '0 6px' }}>
              Page {currentPage} of {totalPages}
            </span>
            <Button
              variant="secondary"
              size="sm"
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            >
              <span>Next</span>
              <ChevronRight size={15} />
            </Button>
          </div>
        </div>
      )}

      {/* Record Payment Modal */}
      <Modal
        isOpen={isRecordModalOpen}
        onClose={() => setIsRecordModalOpen(false)}
        title="Record New Fee Payment"
        footer={
          <div style={{ display: 'flex', gap: 10 }}>
            <Button variant="secondary" onClick={() => setIsRecordModalOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleRecordPayment}>
              Save Payment
            </Button>
          </div>
        }
      >
        <form onSubmit={handleRecordPayment}>
          <Input
            label="Member Full Name"
            placeholder="e.g. Full Name"
            value={paymentForm.memberName}
            onChange={(e) => setPaymentForm({ ...paymentForm, memberName: e.target.value })}
            required
          />
          <Input
            label="Amount Paid (INR ₹)"
            type="number"
            placeholder="e.g. 4500"
            value={paymentForm.amount}
            onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
            required
          />
          <div className="input-group">
            <label className="input-label">Payment Method *</label>
            <select
              className="input-control"
              value={paymentForm.mode}
              onChange={(e) => setPaymentForm({ ...paymentForm, mode: e.target.value })}
            >
              <option value="UPI">UPI (Google Pay, PhonePe, Paytm)</option>
              <option value="CASH">Cash Payment</option>
              <option value="ONLINE">Online Net Banking</option>
              <option value="CARD">Debit / Credit Card</option>
            </select>
          </div>
          <div className="input-group">
            <label className="input-label">Membership Plan</label>
            {plans.length > 0 ? (
              <select
                className="input-control"
                value={paymentForm.plan}
                onChange={(e) => setPaymentForm({ ...paymentForm, plan: e.target.value })}
              >
                {plans.map((p) => (
                  <option key={p.id} value={p.name}>
                    {p.name} (₹{p.price})
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                className="input-control"
                placeholder="e.g. Quarterly Pro or Standard Plan"
                value={paymentForm.plan}
                onChange={(e) => setPaymentForm({ ...paymentForm, plan: e.target.value })}
              />
            )}
          </div>
          <div className="input-group">
            <label className="input-label">Payment Status</label>
            <select
              className="input-control"
              value={paymentForm.status}
              onChange={(e) => setPaymentForm({ ...paymentForm, status: e.target.value })}
            >
              <option value="paid">Fully Paid</option>
              <option value="partial">Partial Payment (Balance Due)</option>
            </select>
          </div>
        </form>
      </Modal>

      {/* Printable Receipt Modal */}
      <Modal
        isOpen={Boolean(selectedReceipt)}
        onClose={() => setSelectedReceipt(null)}
        title="Official Payment Receipt"
        footer={
          <Button onClick={() => window.print()}>
            <Printer size={16} />
            <span>Print Receipt</span>
          </Button>
        }
      >
        {selectedReceipt && (
          <div style={{
            padding: 20,
            border: '1px dashed var(--border-subtle)',
            borderRadius: 'var(--radius-lg)',
            background: 'var(--bg-surface-elevated)'
          }}>
            <div style={{ textAlign: 'center', marginBottom: 20 }}>
              <h2 style={{ fontSize: '1.35rem', color: 'var(--text-primary)' }}>
                {(user?.gymName || user?.gym?.name || 'GYM').toUpperCase()}
              </h2>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Official Payment Acknowledgment & Tax Invoice</p>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12, fontSize: '0.9rem' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Receipt Number:</span>
              <strong style={{ fontFamily: 'monospace', color: 'var(--text-primary)' }}>
                {formatDisplayReceiptNumber(selectedReceipt.receiptNumber || selectedReceipt.id)}
              </strong>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12, fontSize: '0.9rem' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Member Name:</span>
              <strong style={{ color: 'var(--text-primary)' }}>{selectedReceipt.memberName}</strong>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12, fontSize: '0.9rem' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Plan Description:</span>
              <span style={{ color: 'var(--text-primary)', fontWeight: 500 }}>{selectedReceipt.plan}</span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12, fontSize: '0.9rem' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Payment Mode:</span>
              <Badge status="info">{selectedReceipt.mode}</Badge>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12, fontSize: '0.9rem' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Date:</span>
              <span style={{ color: 'var(--text-primary)' }}>{formatDate(selectedReceipt.date)}</span>
            </div>

            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginTop: 18,
              paddingTop: 16,
              borderTop: '1px solid var(--border-subtle)',
              fontSize: '1.15rem'
            }}>
              <strong style={{ color: 'var(--text-primary)' }}>Total Amount Paid:</strong>
              <strong style={{ color: 'var(--brand-accent)', fontSize: '1.3rem' }}>
                {formatCurrency(selectedReceipt.amount)}
              </strong>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default PaymentManagementScreen;
