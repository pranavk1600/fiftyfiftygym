import React, { useState, useEffect } from 'react';
import { RotateCcw, RefreshCw, Calendar, CreditCard, AlertTriangle, Lock, Phone, Mail, MessageCircle } from 'lucide-react';
import { Modal } from '../../../../shared/components/Modal/Modal';
import { Button } from '../../../../shared/components/Button/Button';
import { Badge } from '../../../../shared/components/Badge/Badge';
import { PlanSelectDropdown } from './PlanSelectDropdown';
import { formatCurrency, formatExcelDate } from '../../../../shared/utils/formatters';
import { validateIndianWhatsAppPhone, validateEmailAddress } from '../../../../shared/utils/whatsappReminder';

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
    receiptNumber: '',
    mode: 'UPI',
    notes: '',
    phone: '',
    email: '',
    sendEmail: false,
    openWhatsApp: false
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

    const phoneCheck = validateIndianWhatsAppPhone(member.phone);
    const emailCheck = validateEmailAddress(member.email);
    const existingPhone = phoneCheck.valid ? phoneCheck.phone10 : '';
    const existingEmail = emailCheck.valid ? emailCheck.email : (String(member.email || '').trim());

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
      receiptNumber: '',
      mode: 'UPI',
      notes: '',
      phone: existingPhone,
      email: existingEmail,
      sendEmail: emailCheck.valid,
      openWhatsApp: phoneCheck.valid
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
    if (!String(form.receiptNumber || '').trim()) {
      newErrors.receiptNumber = 'Receipt Number is required';
    }

    const trimmedPhone = String(form.phone || '').trim();
    if (trimmedPhone || form.openWhatsApp) {
      const phoneCheck = validateIndianWhatsAppPhone(trimmedPhone);
      if (!phoneCheck.valid) {
        newErrors.phone = trimmedPhone
          ? phoneCheck.error
          : 'Enter a valid 10-digit WhatsApp number (+91 supported) to send renewal summary.';
      }
    }

    const trimmedEmail = String(form.email || '').trim();
    if (trimmedEmail || form.sendEmail) {
      const emailCheck = validateEmailAddress(trimmedEmail);
      if (!emailCheck.valid) {
        newErrors.email = trimmedEmail
          ? emailCheck.error
          : 'Enter a valid email address to send the payment receipt PDF.';
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!validate()) return;

    const trimmedPhone = String(form.phone || '').trim();
    const phoneCheck = trimmedPhone ? validateIndianWhatsAppPhone(trimmedPhone) : null;
    const trimmedEmail = String(form.email || '').trim();
    const emailCheck = trimmedEmail ? validateEmailAddress(trimmedEmail) : null;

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
      receiptNumber: String(form.receiptNumber || '').trim(),
      mode: form.mode,
      notes: form.notes,
      phone: phoneCheck?.valid ? phoneCheck.phone10 : undefined,
      email: emailCheck?.valid ? emailCheck.email : undefined,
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
                  {validateIndianWhatsAppPhone(member.phone).valid ? `+91 ${validateIndianWhatsAppPhone(member.phone).phone10}` : 'No WhatsApp saved'}
                  {member.email ? ` • ${member.email}` : ' • No email saved'}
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
              <label className="input-label" htmlFor="renew-receipt-no">
                Receipt Number <span className="label-required">*</span>
              </label>
              <input
                id="renew-receipt-no"
                type="text"
                className={`input-control ${errors.receiptNumber ? 'input-error is-invalid' : ''}`}
                placeholder="e.g. 2968"
                value={form.receiptNumber}
                onChange={(e) => {
                  const val = e.target.value;
                  setForm((prev) => ({ ...prev, receiptNumber: val }));
                  if (errors.receiptNumber && String(val).trim()) {
                    setErrors((prev) => ({ ...prev, receiptNumber: '' }));
                  }
                }}
                disabled={isSubmitting}
                style={{ height: '42px', fontWeight: 700 }}
              />
              {errors.receiptNumber && <span className="form-error-text">{errors.receiptNumber}</span>}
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

          <div className="input-group" style={{ marginBottom: 0 }}>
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
        </div>

        {/* Section 3: Member Contact Details & Notifications */}
        <div className="modal-form-card">
          <div className="modal-card-header">
            <Phone size={16} className="modal-card-icon" />
            <span>MEMBER CONTACT DETAILS</span>
          </div>

          <p style={{ margin: '0 0 12px 0', fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
            Saved details are pre-filled automatically. Add or update them here for this renewal without creating duplicate members.
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: 12, marginBottom: 14 }}>
            <div className="input-group">
              <label className="input-label" htmlFor="renew-phone">
                WhatsApp Number {form.openWhatsApp && <span className="label-required">*</span>}
              </label>
              <div style={{ position: 'relative' }}>
                <input
                  id="renew-phone"
                  type="tel"
                  inputMode="tel"
                  className={`input-control ${errors.phone ? 'input-error is-invalid' : ''}`}
                  placeholder="e.g. 9876543210 or +91 9876543210"
                  value={form.phone}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, phone: e.target.value }));
                    if (errors.phone) setErrors((prev) => ({ ...prev, phone: '' }));
                  }}
                  disabled={isSubmitting}
                  style={{ height: '42px', paddingLeft: 34 }}
                />
                <Phone
                  size={14}
                  style={{
                    position: 'absolute',
                    left: 11,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: '#16A34A',
                    pointerEvents: 'none'
                  }}
                />
              </div>
              {errors.phone && <span className="form-error-text">{errors.phone}</span>}
            </div>

            <div className="input-group">
              <label className="input-label" htmlFor="renew-email">
                Email Address {form.sendEmail && <span className="label-required">*</span>}
              </label>
              <div style={{ position: 'relative' }}>
                <input
                  id="renew-email"
                  type="email"
                  className={`input-control ${errors.email ? 'input-error is-invalid' : ''}`}
                  placeholder="member@example.com"
                  value={form.email}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, email: e.target.value }));
                    if (errors.email) setErrors((prev) => ({ ...prev, email: '' }));
                  }}
                  disabled={isSubmitting}
                  style={{ height: '42px', paddingLeft: 34 }}
                />
                <Mail
                  size={14}
                  style={{
                    position: 'absolute',
                    left: 11,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--brand-primary)',
                    pointerEvents: 'none'
                  }}
                />
              </div>
              {errors.email && <span className="form-error-text">{errors.email}</span>}
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 9,
              padding: '10px 12px',
              borderRadius: 10,
              background: 'var(--bg-surface-elevated, #F8FAFC)',
              border: '1px solid var(--border-subtle, #E2E8F0)',
              fontSize: '0.84rem',
              color: 'var(--text-primary)'
            }}
          >
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={form.openWhatsApp}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setForm((prev) => ({ ...prev, openWhatsApp: checked }));
                  if (!checked && errors.phone) setErrors((prev) => ({ ...prev, phone: '' }));
                }}
                disabled={isSubmitting}
                style={{ accentColor: '#16A34A', width: 15, height: 15 }}
              />
              <MessageCircle size={14} color="#16A34A" />
              <span>
                <strong>Send Renewal Summary on WhatsApp</strong>
                {validateIndianWhatsAppPhone(form.phone).valid ? (
                  <span style={{ color: 'var(--text-secondary)', marginLeft: 5 }}>
                    (+91 {validateIndianWhatsAppPhone(form.phone).phone10})
                  </span>
                ) : null}
              </span>
            </label>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={form.sendEmail}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setForm((prev) => ({ ...prev, sendEmail: checked }));
                  if (!checked && errors.email) setErrors((prev) => ({ ...prev, email: '' }));
                }}
                disabled={isSubmitting}
                style={{ accentColor: 'var(--brand-primary)', width: 15, height: 15 }}
              />
              <Mail size={14} color="var(--brand-primary)" />
              <span>
                <strong>Send Payment Receipt to Email</strong>
                {validateEmailAddress(form.email).valid ? (
                  <span style={{ color: 'var(--text-secondary)', marginLeft: 5 }}>
                    ({validateEmailAddress(form.email).email})
                  </span>
                ) : null}
              </span>
            </label>
          </div>
        </div>
      </form>
    </Modal>
  );
};
