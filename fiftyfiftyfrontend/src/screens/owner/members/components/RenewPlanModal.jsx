import React, { useState, useEffect } from 'react';
import { RotateCcw, RefreshCw, User, Calendar, CreditCard, AlertTriangle, Lock } from 'lucide-react';
import { Modal } from '../../../../shared/components/Modal/Modal';
import { Button } from '../../../../shared/components/Button/Button';
import { Badge } from '../../../../shared/components/Badge/Badge';
import { PlanSelectDropdown } from './PlanSelectDropdown';
import { formatCurrency, formatExcelDate } from '../../../../shared/utils/formatters';

export const RenewPlanModal = ({
  isOpen,
  onClose,
  onSubmit,
  member,
  isSubmitting,
  plans = []
}) => {
  const getToday = () => new Date().toISOString().split('T')[0];

  const addDays = (dateStr, days) => {
    const d = new Date(`${dateStr}T00:00:00Z`);
    if (isNaN(d.getTime())) return getToday();
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().split('T')[0];
  };

  const calculateEndDate = (startDateStr, months = 1) => {
    const start = startDateStr ? new Date(`${startDateStr}T00:00:00Z`) : new Date();
    if (isNaN(start.getTime())) return getToday();
    const d = new Date(start);
    d.setUTCMonth(d.getUTCMonth() + parseInt(months || 1, 10));
    if (d.getUTCDate() !== start.getUTCDate()) {
      d.setUTCDate(0);
    }
    return d.toISOString().split('T')[0];
  };

  const getMonthsFromPlan = (planObj) => {
    if (!planObj) return 1;
    const days = planObj.duration_days || planObj.durationDays || 30;
    if (days >= 360) return 12;
    if (days >= 180) return 6;
    if (days >= 90) return 3;
    if (days >= 60) return 2;
    return Math.max(1, Math.round(days / 30));
  };

  const [form, setForm] = useState({
    plan: '',
    membershipType: 'Gym + cardio',
    durationMonths: 1,
    paymentDate: getToday(),
    startDate: getToday(),
    expiryDate: calculateEndDate(getToday(), 1),
    totalAmount: 1200,
    paidAmount: 1200,
    balanceAmount: 0,
    mode: 'UPI',
    notes: '',
    sendEmail: true,
    openWhatsApp: true
  });

  const [errors, setErrors] = useState({});
  const [stackAfterExpiry, setStackAfterExpiry] = useState(false);

  const todayStr = getToday();
  const hasActiveFutureExpiry = Boolean(member?.expiryDate && member.expiryDate >= todayStr);
  const previousBalance = parseFloat(member?.balanceAmount || 0);

  useEffect(() => {
    if (!isOpen || !member) return;

    const defaultStart = hasActiveFutureExpiry ? addDays(member.expiryDate, 1) : getToday();
    setStackAfterExpiry(hasActiveFutureExpiry);

    const matchedPlan =
      plans.find((p) => p.name === member.plan || p.name === member.membershipType) || plans[0];

    const months = matchedPlan ? getMonthsFromPlan(matchedPlan) : parseInt(member.durationMonths || 1, 10);
    const price = matchedPlan?.price ? parseFloat(matchedPlan.price) : parseFloat(member.totalAmount || 1200);
    const planName = matchedPlan?.name || member.plan || member.membershipType || '';

    setForm({
      plan: planName,
      membershipType: planName || 'Gym + cardio',
      durationMonths: months,
      paymentDate: getToday(),
      startDate: defaultStart,
      expiryDate: calculateEndDate(defaultStart, months),
      totalAmount: price,
      paidAmount: price,
      balanceAmount: 0,
      mode: 'UPI',
      notes: '',
      sendEmail: Boolean(member.email),
      openWhatsApp: Boolean(member.phone)
    });
    setErrors({});
  }, [isOpen, member, plans]);

  if (!member) return null;

  const handleToggleStartMode = (useStacked) => {
    setStackAfterExpiry(useStacked);
    const newStart = useStacked && hasActiveFutureExpiry ? addDays(member.expiryDate, 1) : getToday();
    setForm((prev) => ({
      ...prev,
      startDate: newStart,
      expiryDate: calculateEndDate(newStart, prev.durationMonths)
    }));
  };

  const handlePlanSelect = (selectedPlanObj) => {
    const planName = selectedPlanObj?.name || '';
    const months = selectedPlanObj?.durationMonths || 1;
    const price = selectedPlanObj?.price !== undefined ? parseFloat(selectedPlanObj.price) : 1200;

    setForm((prev) => ({
      ...prev,
      plan: planName,
      membershipType: planName,
      durationMonths: months,
      expiryDate: calculateEndDate(prev.startDate, months),
      totalAmount: price,
      paidAmount: price,
      balanceAmount: 0
    }));
    setErrors({});
  };

  const handleStartDateChange = (date) => {
    setForm((prev) => ({
      ...prev,
      startDate: date,
      expiryDate: calculateEndDate(date, prev.durationMonths)
    }));
  };

  const handleTotalChange = (val) => {
    const total = parseFloat(val) || 0;
    const paid = parseFloat(form.paidAmount) || 0;
    setForm((prev) => ({
      ...prev,
      totalAmount: val,
      balanceAmount: Math.max(0, total - paid)
    }));
  };

  const handlePaidChange = (val) => {
    const total = parseFloat(form.totalAmount) || 0;
    const paid = parseFloat(val) || 0;
    setForm((prev) => ({
      ...prev,
      paidAmount: val,
      balanceAmount: Math.max(0, total - paid)
    }));
  };

  const validate = () => {
    const newErrors = {};
    const total = parseFloat(form.totalAmount);
    const paid = parseFloat(form.paidAmount);
    if (!form.plan) newErrors.plan = 'Please select a membership plan';
    if (isNaN(total) || total < 0) newErrors.totalAmount = 'Total fee must be ₹0 or greater';
    if (isNaN(paid) || paid < 0) newErrors.paidAmount = 'Received amount must be ₹0 or greater';
    else if (paid > total) newErrors.paidAmount = 'Received amount cannot exceed total fee';
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!validate()) return;
    onSubmit(member.id, {
      plan: form.plan,
      membershipType: form.membershipType,
      durationMonths: form.durationMonths,
      paymentDate: form.paymentDate,
      startDate: form.startDate,
      expiryDate: form.expiryDate,
      totalAmount: parseFloat(form.totalAmount) || 0,
      paidAmount: parseFloat(form.paidAmount) || 0,
      balanceAmount: parseFloat(form.balanceAmount) || 0,
      mode: form.mode,
      notes: form.notes,
      sendEmail: form.sendEmail,
      openWhatsApp: form.openWhatsApp
    });
  };

  const initial = (member.name || 'M').charAt(0).toUpperCase();

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        if (!isSubmitting) onClose();
      }}
      title={`Renew / Assign New Plan`}
      maxWidth={680}
      footer={
        <div style={{ display: 'flex', gap: 10, width: '100%', justifyContent: 'flex-end', alignItems: 'center' }}>
          <Button
            variant="secondary"
            size="sm"
            onClick={onClose}
            disabled={isSubmitting}
            style={{ padding: '6px 14px', height: '36px', borderRadius: '8px' }}
          >
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={isSubmitting}>
            {isSubmitting ? (
              <>
                <RefreshCw size={16} className="spin" />
                <span>Renewing Plan...</span>
              </>
            ) : (
              <>
                <RotateCcw size={16} />
                <span>Confirm Renewal & Generate Receipt</span>
              </>
            )}
          </Button>
        </div>
      }
    >
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        {/* Existing Member Identity Card */}
        <div
          style={{
            padding: '14px 18px',
            borderRadius: '12px',
            background: 'var(--bg-surface-elevated, #F8FAFC)',
            border: '1px solid var(--border-subtle, #E2E8F0)',
            display: 'flex',
            flexDirection: 'column',
            gap: 10
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: '50%',
                  background: 'rgba(255, 107, 0, 0.14)',
                  color: 'var(--brand-primary)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 800,
                  fontSize: '1rem',
                  flexShrink: 0
                }}
              >
                {initial}
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: '1rem' }}>
                    {member.name}
                  </span>
                  <span className="badge-excel-id">ID: #{member.customMemberId || member.id}</span>
                </div>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                  {member.phone}{member.email ? ` • ${member.email}` : ''}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
              <Badge status={member.status} />
              <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                Previous: <strong>{member.plan || member.membershipType}</strong> (Ended {formatExcelDate(member.expiryDate)})
              </span>
            </div>
          </div>

          {previousBalance > 0 && (
            <div
              style={{
                padding: '9px 12px',
                borderRadius: 8,
                background: 'rgba(245, 158, 11, 0.12)',
                border: '1px solid rgba(245, 158, 11, 0.35)',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: '0.82rem',
                color: '#B45309'
              }}
            >
              <AlertTriangle size={16} style={{ flexShrink: 0 }} />
              <span>
                <strong>Pending Balance Notice:</strong> Previous plan had <strong>{formatCurrency(previousBalance)}</strong> balance due (preserved in Plan History).
              </span>
            </div>
          )}
        </div>

        {/* Section 1: New Plan & Validity */}
        <div className="modal-form-card">
          <div className="modal-card-header" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Calendar size={16} className="modal-card-icon" />
              <span>New Plan & Validity</span>
            </div>
            {hasActiveFutureExpiry && (
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  onClick={() => handleToggleStartMode(true)}
                  style={{
                    fontSize: '0.72rem',
                    padding: '4px 9px',
                    borderRadius: 6,
                    cursor: 'pointer',
                    border: stackAfterExpiry ? '1px solid var(--brand-primary)' : '1px solid var(--border-subtle)',
                    background: stackAfterExpiry ? 'rgba(255, 107, 0, 0.12)' : 'transparent',
                    color: stackAfterExpiry ? 'var(--brand-primary)' : 'var(--text-secondary)',
                    fontWeight: 600
                  }}
                >
                  Stack after expiry ({formatExcelDate(member.expiryDate)})
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleStartMode(false)}
                  style={{
                    fontSize: '0.72rem',
                    padding: '4px 9px',
                    borderRadius: 6,
                    cursor: 'pointer',
                    border: !stackAfterExpiry ? '1px solid var(--brand-primary)' : '1px solid var(--border-subtle)',
                    background: !stackAfterExpiry ? 'rgba(255, 107, 0, 0.12)' : 'transparent',
                    color: !stackAfterExpiry ? 'var(--brand-primary)' : 'var(--text-secondary)',
                    fontWeight: 600
                  }}
                >
                  Start today
                </button>
              </div>
            )}
          </div>

          <div className="input-group" style={{ marginBottom: 14 }}>
            <label className="input-label">
              Select Membership Plan <span className="label-required">*</span>
            </label>
            <PlanSelectDropdown
              plans={plans}
              selectedPlanName={form.plan}
              selectedMonths={form.durationMonths}
              onSelectPlan={handlePlanSelect}
              disabled={isSubmitting}
            />
            {errors.plan && <span className="form-error-text">{errors.plan}</span>}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 150px), 1fr))', gap: 12 }}>
            <div className="input-group">
              <label className="input-label" htmlFor="renew-pay-date">Payment Date</label>
              <input
                id="renew-pay-date"
                type="date"
                className="input-control"
                value={form.paymentDate}
                onChange={(e) => setForm({ ...form, paymentDate: e.target.value })}
                disabled={isSubmitting}
                style={{ height: '42px', fontSize: '0.86rem' }}
              />
            </div>

            <div className="input-group">
              <label className="input-label" htmlFor="renew-start-date">Start Date</label>
              <input
                id="renew-start-date"
                type="date"
                className="input-control"
                value={form.startDate}
                onChange={(e) => handleStartDateChange(e.target.value)}
                disabled={isSubmitting}
                style={{ height: '42px', fontSize: '0.86rem' }}
              />
            </div>

            <div className="input-group">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                <label className="input-label" htmlFor="renew-end-date" style={{ marginBottom: 0 }}>
                  End Date
                </label>
                <span className="auto-calc-badge">Auto</span>
              </div>
              <input
                id="renew-end-date"
                type="date"
                className="input-control"
                value={form.expiryDate}
                onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
                disabled={isSubmitting}
                style={{
                  height: '42px',
                  fontSize: '0.86rem',
                  backgroundColor: 'var(--bg-surface-elevated, #F8FAFC)',
                  fontWeight: 600
                }}
              />
            </div>
          </div>
        </div>

        {/* Section 2: Billing & Payment Mode */}
        <div className="modal-form-card">
          <div className="modal-card-header">
            <CreditCard size={16} className="modal-card-icon" />
            <span>Billing & Payment</span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 130px), 1fr))', gap: 12, marginBottom: 14 }}>
            <div className="input-group">
              <label className="input-label" htmlFor="renew-total">
                Total Fee (₹) <span className="label-required">*</span>
              </label>
              <input
                id="renew-total"
                type="number"
                min="0"
                className={`input-control ${errors.totalAmount ? 'input-error is-invalid' : ''}`}
                value={form.totalAmount}
                onChange={(e) => handleTotalChange(e.target.value)}
                disabled={isSubmitting}
                style={{ height: '42px', fontWeight: 600 }}
              />
              {errors.totalAmount && <span className="form-error-text">{errors.totalAmount}</span>}
            </div>

            <div className="input-group">
              <label className="input-label" htmlFor="renew-paid">
                Received (₹) <span className="label-required">*</span>
              </label>
              <input
                id="renew-paid"
                type="number"
                min="0"
                className={`input-control ${errors.paidAmount ? 'input-error is-invalid' : ''}`}
                value={form.paidAmount}
                onChange={(e) => handlePaidChange(e.target.value)}
                disabled={isSubmitting}
                style={{ height: '42px', fontWeight: 600, color: 'var(--color-success, #16A34A)' }}
              />
              {errors.paidAmount && <span className="form-error-text">{errors.paidAmount}</span>}
            </div>

            <div className="input-group">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                <label className="input-label" htmlFor="renew-balance" style={{ marginBottom: 0 }}>
                  Balance Due
                </label>
                {parseFloat(form.balanceAmount) > 0 && <span className="due-pill">Due</span>}
              </div>
              <div style={{ position: 'relative' }}>
                <input
                  id="renew-balance"
                  type="text"
                  className="input-control"
                  value={`₹${form.balanceAmount}`}
                  readOnly
                  disabled
                  style={{
                    height: '42px',
                    backgroundColor: parseFloat(form.balanceAmount) > 0 ? '#FEE2E2' : 'var(--bg-surface-elevated, #F8FAFC)',
                    color: parseFloat(form.balanceAmount) > 0 ? '#991B1B' : '#166534',
                    fontWeight: 700
                  }}
                />
                <Lock
                  size={13}
                  style={{
                    position: 'absolute',
                    right: 10,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--text-muted)'
                  }}
                />
              </div>
            </div>

            <div className="input-group">
              <label className="input-label" htmlFor="renew-mode">Payment Mode</label>
              <select
                id="renew-mode"
                className="input-control"
                value={form.mode}
                onChange={(e) => setForm({ ...form, mode: e.target.value })}
                disabled={isSubmitting}
                style={{ height: '42px' }}
              >
                <option value="UPI">UPI</option>
                <option value="Cash">Cash</option>
                <option value="Card">Card</option>
                <option value="Bank Transfer">Bank Transfer</option>
              </select>
            </div>
          </div>

          <div className="input-group" style={{ marginBottom: 12 }}>
            <label className="input-label" htmlFor="renew-notes">Notes (Optional)</label>
            <input
              id="renew-notes"
              type="text"
              className="input-control"
              placeholder="e.g., Returning after 1 month break, paid via GPay"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              disabled={isSubmitting}
            />
          </div>

          <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', fontSize: '0.84rem', color: 'var(--text-secondary)', paddingTop: 4 }}>
            {member.email && (
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={form.sendEmail}
                  onChange={(e) => setForm({ ...form, sendEmail: e.target.checked })}
                  disabled={isSubmitting}
                  style={{ accentColor: 'var(--brand-primary)' }}
                />
                <span>Send renewal email & PDF receipt to <strong>{member.email}</strong></span>
              </label>
            )}
            {member.phone && (
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={form.openWhatsApp}
                  onChange={(e) => setForm({ ...form, openWhatsApp: e.target.checked })}
                  disabled={isSubmitting}
                  style={{ accentColor: 'var(--brand-primary)' }}
                />
                <span>Open WhatsApp renewal summary</span>
              </label>
            )}
          </div>
        </div>
      </form>
    </Modal>
  );
};
