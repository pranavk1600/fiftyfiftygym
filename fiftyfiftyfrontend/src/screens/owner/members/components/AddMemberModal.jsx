import React, { useState, useEffect } from 'react';
import { UserPlus, RefreshCw, Lock, User, Calendar, CreditCard, AlertCircle, FileSpreadsheet, ClipboardPaste, Trash2, CheckCircle2 } from 'lucide-react';
import { Modal } from '../../../../shared/components/Modal/Modal';
import { Button } from '../../../../shared/components/Button/Button';
import { PlanSelectDropdown } from './PlanSelectDropdown';
import { parseExcelMemberRow } from '../../../../shared/utils/excelRowParser';

export const AddMemberModal = ({
  isOpen,
  onClose,
  onSubmit,
  isSubmitting,
  plans = [],
  nextId = '2106',
  nextReceiptNo = '4372',
  initialValues = null
}) => {
  const getToday = () => new Date().toISOString().split('T')[0];

  const calculateEndDate = (startDateStr, months = 1) => {
    const start = startDateStr ? new Date(startDateStr) : new Date();
    if (isNaN(start.getTime())) return getToday();
    const d = new Date(start);
    d.setMonth(d.getMonth() + parseInt(months || 1, 10));
    return d.toISOString().split('T')[0];
  };

  const [form, setForm] = useState({
    customMemberId: nextId,
    name: '',
    phone: '',
    email: '',
    membershipType: 'Gym + cardio',
    plan: '',
    durationMonths: 1,
    paymentDate: getToday(),
    joinDate: getToday(),
    expiryDate: calculateEndDate(getToday(), 1),
    totalAmount: 1200,
    paidAmount: 1200,
    balanceAmount: 0,
    mode: 'UPI',
    receiptNumber: nextId
  });

  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState({});
  const [excelPasteText, setExcelPasteText] = useState('');
  const [excelStatus, setExcelStatus] = useState(null);

  useEffect(() => {
    if (!isOpen) {
      setExcelPasteText('');
      setExcelStatus(null);
    }
  }, [isOpen]);

  // Synchronize generated IDs (ID and Receipt Number are always identical)
  useEffect(() => {
    if (nextId) {
      setForm((prev) => ({
        ...prev,
        customMemberId: nextId,
        receiptNumber: nextId
      }));
    }
  }, [nextId]);

  // Pre-fill from inquiry conversion when initialValues is provided
  useEffect(() => {
    if (!isOpen || !initialValues) return;
    setForm((prev) => {
      const next = {
        ...prev,
        name: initialValues.name || '',
        phone: (initialValues.phone || '').replace(/\D/g, '').slice(0, 10),
        email: initialValues.email || ''
      };
      if (initialValues.plan && plans.length > 0) {
        const matched = plans.find((p) => p.name.toLowerCase() === String(initialValues.plan).toLowerCase());
        if (matched) {
          const days = matched.duration_days || matched.durationDays || 30;
          const months = days >= 360 ? 12 : days >= 180 ? 6 : days >= 90 ? 3 : 1;
          const price = parseFloat(matched.price) || 1200;
          next.plan = matched.name;
          next.membershipType = matched.name;
          next.durationMonths = months;
          next.totalAmount = price;
          next.paidAmount = price;
          next.balanceAmount = 0;
          next.expiryDate = calculateEndDate(prev.joinDate, months);
        }
      }
      return next;
    });
  }, [isOpen, initialValues, plans]);

  // Default to first created plan if available
  useEffect(() => {
    if (plans.length > 0 && !form.plan) {
      const first = plans[0];
      const days = first.duration_days || first.durationDays || 30;
      const months = days >= 360 ? 12 : days >= 180 ? 6 : days >= 90 ? 3 : days >= 60 ? 2 : 1;
      const price = parseFloat(first.price) || 1200;
      setForm((prev) => ({
        ...prev,
        plan: first.name,
        durationMonths: months,
        totalAmount: price,
        paidAmount: price,
        balanceAmount: 0,
        expiryDate: calculateEndDate(prev.joinDate, months)
      }));
    }
  }, [plans]);

  // Validation function
  const validateField = (fieldName, value, currentForm = form) => {
    let error = '';
    if (fieldName === 'customMemberId') {
      if (!value || !String(value).trim()) error = 'Member ID is required';
    } else if (fieldName === 'name') {
      if (!value || !value.trim()) error = 'Full name is required';
      else if (value.trim().length < 2) error = 'Name must be at least 2 characters';
    } else if (fieldName === 'phone') {
      const digits = (value || '').replace(/\D/g, '');
      if (!value || !value.trim()) error = 'Phone number is required';
      else if (digits.length !== 10) error = 'Enter a valid 10-digit mobile number';
    } else if (fieldName === 'email') {
      if (value && String(value).trim()) {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(String(value).trim())) error = 'Enter a valid email address';
      }
    } else if (fieldName === 'totalAmount') {
      const num = parseFloat(value);
      if (isNaN(num) || num < 0) error = 'Total amount must be ₹0 or greater';
    } else if (fieldName === 'paidAmount') {
      const num = parseFloat(value);
      const total = parseFloat(currentForm.totalAmount) || 0;
      if (isNaN(num) || num < 0) error = 'Received amount must be ₹0 or greater';
      else if (num > total) error = 'Received amount cannot exceed total fee';
    }
    return error;
  };

  const handleBlur = (fieldName) => {
    setTouched((prev) => ({ ...prev, [fieldName]: true }));
    const error = validateField(fieldName, form[fieldName]);
    setErrors((prev) => ({ ...prev, [fieldName]: error }));
  };

  const handleChange = (fieldName, value) => {
    let cleanValue = value;
    if (fieldName === 'phone') {
      cleanValue = String(value).replace(/\D/g, '').slice(0, 10);
    }
    setForm((prev) => {
      const updated = { ...prev, [fieldName]: cleanValue };
      if (touched[fieldName]) {
        const error = validateField(fieldName, cleanValue, updated);
        setErrors((errs) => ({ ...errs, [fieldName]: error }));
      }
      return updated;
    });
  };

  // Duration & date calculations
  const handleDurationChange = (months) => {
    const m = parseInt(months, 10) || 1;
    const newEnd = calculateEndDate(form.joinDate, m);
    setForm((prev) => ({
      ...prev,
      durationMonths: m,
      expiryDate: newEnd
    }));
  };

  const handleJoinDateChange = (date) => {
    const newEnd = calculateEndDate(date, form.durationMonths);
    setForm((prev) => ({
      ...prev,
      joinDate: date,
      expiryDate: newEnd
    }));
  };

  // Payment live calculations
  const handleTotalChange = (val) => {
    const total = parseFloat(val) || 0;
    const paid = parseFloat(form.paidAmount) || 0;
    const balance = Math.max(0, total - paid);
    setForm((prev) => {
      const updated = { ...prev, totalAmount: val, balanceAmount: balance };
      if (touched.totalAmount) {
        setErrors((errs) => ({
          ...errs,
          totalAmount: validateField('totalAmount', val, updated),
          paidAmount: touched.paidAmount ? validateField('paidAmount', form.paidAmount, updated) : errs.paidAmount
        }));
      }
      return updated;
    });
  };

  const handlePaidChange = (val) => {
    const total = parseFloat(form.totalAmount) || 0;
    const paid = parseFloat(val) || 0;
    const balance = Math.max(0, total - paid);
    setForm((prev) => {
      const updated = { ...prev, paidAmount: val, balanceAmount: balance };
      if (touched.paidAmount) {
        setErrors((errs) => ({
          ...errs,
          paidAmount: validateField('paidAmount', val, updated)
        }));
      }
      return updated;
    });
  };

  const handlePlanSelect = (planName) => {
    const selected = plans.find((p) => p.name === planName);
    const durationDays = selected ? selected.duration_days || selected.durationDays || 30 : 30;
    const months = durationDays >= 360 ? 12 : durationDays >= 180 ? 6 : durationDays >= 90 ? 3 : 1;
    const price = selected?.price ? parseFloat(selected.price) : 1200;
    const newEnd = calculateEndDate(form.joinDate, months);

    setForm((prev) => ({
      ...prev,
      plan: planName,
      membershipType: planName,
      durationMonths: months,
      expiryDate: newEnd,
      totalAmount: price,
      paidAmount: price,
      balanceAmount: 0
    }));

    setErrors((prev) => ({
      ...prev,
      totalAmount: '',
      paidAmount: ''
    }));
  };

  const applyExcelRow = (rawText) => {
    const result = parseExcelMemberRow(rawText);
    if (!result.ok) {
      setExcelStatus({ type: 'error', message: result.error });
      return;
    }

    const parsed = result.data;
    const matchedPlan =
      (parsed.membershipType && plans.find((p) => String(p.name || '').trim().toLowerCase() === parsed.membershipType.toLowerCase())) ||
      (parsed.durationMonths && plans.find((p) => {
        const days = p.duration_days || p.durationDays || 30;
        const m = days >= 360 ? 12 : days >= 180 ? 6 : days >= 90 ? 3 : days >= 60 ? 2 : 1;
        return m === parsed.durationMonths;
      }));

    setForm((prev) => ({
      ...prev,
      // Keep system-generated customMemberId untouched; Excel ID is reference-only
      name: parsed.name || prev.name,
      phone: parsed.phone || prev.phone || '',
      email: parsed.email || prev.email || '',
      paymentDate: parsed.paymentDate || prev.paymentDate,
      joinDate: parsed.joinDate || prev.joinDate,
      expiryDate: parsed.expiryDate || prev.expiryDate,
      durationMonths: parsed.durationMonths || prev.durationMonths,
      membershipType: parsed.membershipType || prev.membershipType,
      plan: matchedPlan ? matchedPlan.name : prev.plan,
      totalAmount: parsed.totalAmount !== undefined ? parsed.totalAmount : prev.totalAmount,
      paidAmount: parsed.paidAmount !== undefined ? parsed.paidAmount : prev.paidAmount,
      balanceAmount: parsed.balanceAmount !== undefined ? parsed.balanceAmount : prev.balanceAmount,
      receiptNumber: parsed.receiptNumber || prev.receiptNumber
    }));

    setErrors({});
    setExcelStatus({
      type: 'success',
      message: 'Excel data imported successfully.',
      refId: parsed.excelRefId,
      populatedFields: result.populatedFields || [],
      warnings: result.warnings || []
    });
  };

  const handleExcelPasteEvent = (e) => {
    const pasted = e.clipboardData?.getData('text');
    if (pasted !== undefined) {
      e.preventDefault();
      setExcelPasteText(pasted);
      applyExcelRow(pasted);
    }
  };

  const handleExcelImportClick = async () => {
    if (excelPasteText.trim()) {
      applyExcelRow(excelPasteText);
      return;
    }
    if (navigator?.clipboard?.readText) {
      try {
        const clipText = await navigator.clipboard.readText();
        if (clipText && clipText.trim()) {
          setExcelPasteText(clipText);
          applyExcelRow(clipText);
          return;
        }
      } catch (_err) {
        // Clipboard permission denied; fall through to inline validation message
      }
    }
    setExcelStatus({ type: 'error', message: 'Please paste a copied row from Excel first.' });
  };

  const handleExcelClear = () => {
    setExcelPasteText('');
    setExcelStatus(null);
  };

  const validateAll = () => {
    const fieldsToValidate = ['customMemberId', 'name', 'phone', 'totalAmount', 'paidAmount'];
    if (form.email && String(form.email).trim()) {
      fieldsToValidate.push('email');
    }
    const newErrors = {};
    const newTouched = {};

    fieldsToValidate.forEach((f) => {
      newTouched[f] = true;
      const err = validateField(f, form[f]);
      if (err) newErrors[f] = err;
    });

    setTouched((prev) => ({ ...prev, ...newTouched }));
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!validateAll()) {
      return;
    }

    onSubmit({
      ...form,
      receiptNumber: String(form.receiptNumber || form.customMemberId || '').trim(),
      totalAmount: parseFloat(form.totalAmount) || 0,
      paidAmount: parseFloat(form.paidAmount) || 0,
      balanceAmount: parseFloat(form.balanceAmount) || 0
    });
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        if (!isSubmitting) onClose();
      }}
      title="Add New Gym Member"
      maxWidth={680}
      footer={
        <div style={{ display: 'flex', gap: 10, width: '100%', justifyContent: 'flex-end', alignItems: 'center' }}>
          <Button
            variant="secondary"
            size="sm"
            onClick={onClose}
            disabled={isSubmitting}
            style={{
              padding: '6px 14px',
              fontSize: '0.84rem',
              fontWeight: 500,
              height: '36px',
              borderRadius: '8px'
            }}
          >
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={isSubmitting}>
            {isSubmitting ? (
              <>
                <RefreshCw size={16} className="spin" />
                <span>Registering...</span>
              </>
            ) : (
              <>
                <UserPlus size={16} />
                <span>Register Member</span>
              </>
            )}
          </Button>
        </div>
      }
    >
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        {/* Section 0: Paste Excel Data */}
        <div
          className="modal-form-card"
          style={{
            borderColor: 'rgba(255, 107, 0, 0.28)',
            background: 'var(--bg-surface-elevated, #F8FAFC)'
          }}
        >
          <div className="modal-card-header" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <FileSpreadsheet size={16} className="modal-card-icon" />
              <span>Paste Excel Data</span>
            </div>
            <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)', fontWeight: 500 }}>
              Auto-fills fields • System ID #{form.customMemberId} preserved
            </span>
          </div>

          <textarea
            id="excel-paste-input"
            rows={2}
            className="input-control"
            placeholder="Copy a complete member row from Excel and paste it here."
            value={excelPasteText}
            onChange={(e) => {
              setExcelPasteText(e.target.value);
              if (excelStatus) setExcelStatus(null);
            }}
            onPaste={handleExcelPasteEvent}
            disabled={isSubmitting}
            style={{
              resize: 'vertical',
              minHeight: '58px',
              fontFamily: 'monospace',
              fontSize: '0.82rem',
              lineHeight: 1.45
            }}
          />

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 10, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: 8 }}>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleExcelImportClick}
                disabled={isSubmitting}
                style={{ height: '32px', padding: '0 12px', fontSize: '0.8rem' }}
              >
                <ClipboardPaste size={14} />
                <span>Paste / Import</span>
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleExcelClear}
                disabled={isSubmitting || (!excelPasteText && !excelStatus)}
                style={{ height: '32px', padding: '0 12px', fontSize: '0.8rem' }}
              >
                <Trash2 size={14} />
                <span>Clear</span>
              </Button>
            </div>

            {excelStatus && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: '1 1 240px', alignItems: 'flex-end', textAlign: 'right' }}>
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: '0.8rem',
                    fontWeight: 600,
                    color: excelStatus.type === 'success' ? '#16A34A' : 'var(--color-danger, #DC2626)'
                  }}
                >
                  {excelStatus.type === 'success' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
                  <span>
                    {excelStatus.message}
                    {excelStatus.type === 'success' && excelStatus.refId ? ` (Excel Ref ID: ${excelStatus.refId})` : ''}
                  </span>
                </div>
                {excelStatus.type === 'success' && excelStatus.populatedFields?.length > 0 && (
                  <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
                    Populated: {excelStatus.populatedFields.join(', ')}
                  </div>
                )}
                {excelStatus.warnings?.length > 0 && (
                  <div style={{ fontSize: '0.73rem', color: '#D97706', fontWeight: 500 }}>
                    {excelStatus.warnings.join(' • ')}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Section 1: Member Identity */}
        <div className="modal-form-card">
          <div className="modal-card-header">
            <User size={16} className="modal-card-icon" />
            <span>Member Information</span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 170px), 1fr))', gap: 14 }}>
            <div className="input-group">
              <label className="input-label" htmlFor="new-member-id">
                ID
              </label>
              <input
                id="new-member-id"
                type="text"
                className="input-control"
                value={form.customMemberId}
                readOnly
                disabled
                style={{
                  textAlign: 'center',
                  fontWeight: 700,
                  backgroundColor: 'var(--bg-surface-elevated, #F8FAFC)',
                  color: 'var(--text-primary)',
                  cursor: 'default'
                }}
              />
            </div>

            <div className="input-group">
              <label className="input-label" htmlFor="new-member-name">
                Full Name <span className="label-required">*</span>
              </label>
              <input
                id="new-member-name"
                type="text"
                className={`input-control ${errors.name ? 'input-error is-invalid' : ''}`}
                placeholder="e.g. Yasa Jadhav"
                value={form.name}
                onChange={(e) => handleChange('name', e.target.value)}
                onBlur={() => handleBlur('name')}
                disabled={isSubmitting}
              />
              {errors.name && <span className="form-error-text">{errors.name}</span>}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: 14, marginTop: 12 }}>
            <div className="input-group">
              <label className="input-label" htmlFor="new-member-phone">
                Phone Number <span className="label-required">*</span>
              </label>
              <input
                id="new-member-phone"
                type="tel"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={10}
                className={`input-control ${errors.phone ? 'input-error is-invalid' : ''}`}
                placeholder="10-digit mobile number"
                value={form.phone}
                onChange={(e) => handleChange('phone', e.target.value)}
                onBlur={() => handleBlur('phone')}
                onKeyDown={(e) => {
                  if (['Backspace', 'Tab', 'Delete', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter'].includes(e.key)) return;
                  if (!/^[0-9]$/.test(e.key)) {
                    e.preventDefault();
                  }
                }}
                disabled={isSubmitting}
              />
              {errors.phone && <span className="form-error-text">{errors.phone}</span>}
            </div>

            <div className="input-group">
              <label className="input-label" htmlFor="new-member-email">
                Email Address <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 'normal' }}>(optional)</span>
              </label>
              <input
                id="new-member-email"
                type="email"
                className={`input-control ${errors.email ? 'input-error is-invalid' : ''}`}
                placeholder="e.g. yasa@example.com (optional)"
                value={form.email}
                onChange={(e) => handleChange('email', e.target.value)}
                onBlur={() => handleBlur('email')}
                disabled={isSubmitting}
              />
              {errors.email && <span className="form-error-text">{errors.email}</span>}
            </div>
          </div>
        </div>

        {/* Section 2: Membership Plan & Dates */}
        <div className="modal-form-card">
          <div className="modal-card-header">
            <Calendar size={16} className="modal-card-icon" />
            <span>Membership & Validity</span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: 14 }}>
            <div className="input-group">
              <label className="input-label" htmlFor="new-membership-type">
                Membership Type <span className="label-required">*</span>
              </label>
              <input
                id="new-membership-type"
                type="text"
                className="input-control"
                value={form.membershipType}
                onChange={(e) => handleChange('membershipType', e.target.value)}
                placeholder="e.g. Gym + cardio"
                disabled={isSubmitting}
              />
            </div>

            <div className="input-group">
              <label className="input-label" htmlFor="new-select-plan">
                Select Plan <span className="label-required">*</span>
              </label>
              <PlanSelectDropdown
                plans={plans}
                selectedPlanName={form.plan}
                selectedMonths={form.durationMonths}
                onSelectPlan={(selected) => {
                  const months = selected.durationMonths || 1;
                  const newEnd = calculateEndDate(form.joinDate, months);
                  const price = selected.price !== undefined ? selected.price : 1200;
                  setForm((prev) => ({
                    ...prev,
                    plan: selected.name,
                    durationMonths: months,
                    expiryDate: newEnd,
                    totalAmount: price,
                    paidAmount: price,
                    balanceAmount: 0
                  }));
                  setErrors((errs) => ({ ...errs, totalAmount: '', paidAmount: '' }));
                }}
                disabled={isSubmitting}
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 150px), 1fr))', gap: 12, marginTop: 12 }}>
            <div className="input-group">
              <label className="input-label" htmlFor="new-member-payment-date">
                Payment Date
              </label>
              <input
                id="new-member-payment-date"
                type="date"
                className="input-control"
                value={form.paymentDate}
                onChange={(e) => setForm({ ...form, paymentDate: e.target.value })}
                disabled={isSubmitting}
                style={{ height: '42px', fontSize: '0.85rem' }}
              />
            </div>

            <div className="input-group">
              <label className="input-label" htmlFor="new-member-start-date">
                Start Date
              </label>
              <input
                id="new-member-start-date"
                type="date"
                className="input-control"
                value={form.joinDate}
                onChange={(e) => handleJoinDateChange(e.target.value)}
                disabled={isSubmitting}
                style={{ height: '42px', fontSize: '0.85rem' }}
              />
            </div>

            <div className="input-group">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                <label className="input-label" htmlFor="new-member-end-date" style={{ marginBottom: 0 }}>
                  End Date
                </label>
                <span className="auto-calc-badge">Auto</span>
              </div>
              <input
                id="new-member-end-date"
                type="date"
                className="input-control"
                value={form.expiryDate}
                onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
                disabled={isSubmitting}
                style={{
                  height: '42px',
                  fontSize: '0.85rem',
                  backgroundColor: 'var(--bg-surface-elevated, #F8FAFC)',
                  fontWeight: 600,
                  color: 'var(--text-primary)'
                }}
              />
            </div>
          </div>
        </div>

        {/* Section 3: Billing & Receipt */}
        <div className="modal-form-card">
          <div className="modal-card-header">
            <CreditCard size={16} className="modal-card-icon" />
            <span>Billing & Receipt Details</span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 130px), 1fr))', gap: 12 }}>
            <div className="input-group">
              <label className="input-label" htmlFor="new-member-total">
                Total Fee (₹) <span className="label-required">*</span>
              </label>
              <input
                id="new-member-total"
                type="number"
                min="0"
                className={`input-control ${errors.totalAmount ? 'input-error is-invalid' : ''}`}
                value={form.totalAmount}
                onChange={(e) => handleTotalChange(e.target.value)}
                onBlur={() => handleBlur('totalAmount')}
                disabled={isSubmitting}
                style={{ fontWeight: 600 }}
              />
              {errors.totalAmount && <span className="form-error-text">{errors.totalAmount}</span>}
            </div>

            <div className="input-group">
              <label className="input-label" htmlFor="new-member-paid">
                Received (₹) <span className="label-required">*</span>
              </label>
              <input
                id="new-member-paid"
                type="number"
                min="0"
                className={`input-control ${errors.paidAmount ? 'input-error is-invalid' : ''}`}
                value={form.paidAmount}
                onChange={(e) => handlePaidChange(e.target.value)}
                onBlur={() => handleBlur('paidAmount')}
                disabled={isSubmitting}
                style={{ fontWeight: 600, color: 'var(--color-success, #16A34A)' }}
              />
              {errors.paidAmount && <span className="form-error-text">{errors.paidAmount}</span>}
            </div>

            <div className="input-group">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                <label className="input-label" htmlFor="new-member-balance" style={{ marginBottom: 0 }}>
                  Balance Due
                </label>
                {parseFloat(form.balanceAmount) > 0 && <span className="due-pill">Due</span>}
              </div>
              <div style={{ position: 'relative' }}>
                <input
                  id="new-member-balance"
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
                  size={14}
                  style={{
                    position: 'absolute',
                    right: 12,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--text-muted)'
                  }}
                />
              </div>
            </div>

            <div className="input-group">
              <label className="input-label" htmlFor="new-member-receipt-no">
                Receipt Number
              </label>
              <input
                id="new-member-receipt-no"
                type="text"
                className="input-control"
                placeholder="e.g. 2172"
                value={form.receiptNumber}
                onChange={(e) => handleChange('receiptNumber', e.target.value)}
                disabled={isSubmitting}
                style={{
                  fontWeight: 700,
                  color: 'var(--text-primary)'
                }}
              />
            </div>
          </div>

          <div style={{ marginTop: 12, maxWidth: 220 }}>
            <div className="input-group">
              <label className="input-label" htmlFor="new-member-mode">
                Payment Mode
              </label>
              <select
                id="new-member-mode"
                className="input-control"
                value={form.mode}
                onChange={(e) => setForm({ ...form, mode: e.target.value })}
                disabled={isSubmitting}
              >
                <option value="UPI">UPI</option>
                <option value="Cash">Cash</option>
                <option value="Card">Card</option>
                <option value="Bank Transfer">Bank Transfer</option>
              </select>
            </div>
          </div>
        </div>
      </form>
    </Modal>
  );
};
