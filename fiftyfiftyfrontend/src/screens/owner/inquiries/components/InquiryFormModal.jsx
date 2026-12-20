import React, { useState, useEffect } from 'react';
import { UserPlus, Save, RefreshCw, Repeat } from 'lucide-react';
import { Modal } from '../../../../shared/components/Modal/Modal';
import { Button } from '../../../../shared/components/Button/Button';

const SOURCES = ['Walk-in', 'Phone Call', 'WhatsApp', 'Instagram', 'Referral', 'Website'];
const GOALS = ['', 'Weight Loss', 'Muscle Gain', 'General Fitness', 'Strength & Conditioning', 'Cardio / Endurance', 'Personal Training'];
const STATUS_OPTIONS = [
  { value: 'NEW', label: 'New' },
  { value: 'FOLLOW_UP', label: 'Follow-Up' },
  { value: 'TRIAL_BOOKED', label: 'Trial Booked' },
  { value: 'INTERESTED', label: 'Interested' },
  { value: 'CONVERTED', label: 'Converted' },
  { value: 'LOST', label: 'Lost' }
];

export const InquiryFormModal = ({
  isOpen,
  onClose,
  onSubmit,
  mode = 'create', // 'create' | 'edit' | 'repeat'
  inquiry = null,
  plans = [],
  isSubmitting = false
}) => {
  const getToday = () => new Date().toISOString().split('T')[0];

  const [form, setForm] = useState({
    name: '',
    phone: '',
    email: '',
    source: 'Walk-in',
    fitnessGoal: '',
    interestedPlanName: '',
    status: 'NEW',
    inquiryDate: getToday(),
    nextFollowUpDate: '',
    notes: ''
  });
  const [errors, setErrors] = useState({});

  useEffect(() => {
    if (!isOpen) return;
    if ((mode === 'edit' || mode === 'repeat') && inquiry) {
      setForm({
        name: inquiry.name || '',
        phone: inquiry.phone || '',
        email: inquiry.email || '',
        source: inquiry.source || 'Walk-in',
        fitnessGoal: inquiry.fitnessGoal || '',
        interestedPlanName: inquiry.interestedPlanName || '',
        status: mode === 'repeat' ? (inquiry.status === 'NEW' ? 'FOLLOW_UP' : inquiry.status) : (inquiry.status || 'NEW'),
        inquiryDate: getToday(),
        nextFollowUpDate: mode === 'repeat' ? '' : (inquiry.nextFollowUpDate || ''),
        notes: mode === 'repeat' ? '' : (inquiry.notes || '')
      });
    } else {
      const followUp = new Date();
      followUp.setDate(followUp.getDate() + 3);
      setForm({
        name: '',
        phone: '',
        email: '',
        source: 'Walk-in',
        fitnessGoal: '',
        interestedPlanName: plans[0]?.name || '',
        status: 'NEW',
        inquiryDate: getToday(),
        nextFollowUpDate: followUp.toISOString().split('T')[0],
        notes: ''
      });
    }
    setErrors({});
  }, [isOpen, mode, inquiry, plans]);

  const validate = () => {
    const errs = {};
    if (mode !== 'repeat') {
      if (!form.name.trim()) errs.name = 'Prospect name is required';
      const digits = (form.phone || '').replace(/\D/g, '');
      if (digits.length !== 10) errs.phone = 'Enter a valid 10-digit mobile number';
      if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
        errs.email = 'Enter a valid email address';
      }
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!validate()) return;
    onSubmit(form);
  };

  const title =
    mode === 'repeat'
      ? `Log Repeat Inquiry — ${inquiry?.name}`
      : mode === 'edit'
        ? `Edit Inquiry — ${inquiry?.name}`
        : 'Add New Inquiry';

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !isSubmitting && onClose()}
      title={title}
      maxWidth={640}
      footer={
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', width: '100%' }}>
          <Button variant="secondary" size="sm" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={isSubmitting}>
            {isSubmitting ? (
              <>
                <RefreshCw size={15} className="spin" />
                <span>Saving...</span>
              </>
            ) : mode === 'repeat' ? (
              <>
                <Repeat size={15} />
                <span>Log Repeat Visit</span>
              </>
            ) : mode === 'edit' ? (
              <>
                <Save size={15} />
                <span>Save Changes</span>
              </>
            ) : (
              <>
                <UserPlus size={15} />
                <span>Save Inquiry</span>
              </>
            )}
          </Button>
        </div>
      }
    >
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {mode !== 'repeat' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: 12 }}>
            <div className="input-group">
              <label className="input-label">
                Full Name <span className="label-required">*</span>
              </label>
              <input
                type="text"
                className={`input-control ${errors.name ? 'input-error is-invalid' : ''}`}
                placeholder="e.g., Rahul Patil"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                disabled={isSubmitting}
              />
              {errors.name && <span className="form-error-text">{errors.name}</span>}
            </div>

            <div className="input-group">
              <label className="input-label">
                Phone Number <span className="label-required">*</span>
              </label>
              <input
                type="tel"
                className={`input-control ${errors.phone ? 'input-error is-invalid' : ''}`}
                placeholder="10-digit mobile number"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, '').slice(0, 10) })}
                disabled={isSubmitting}
              />
              {errors.phone && <span className="form-error-text">{errors.phone}</span>}
            </div>
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: 12 }}>
          {mode !== 'repeat' && (
            <div className="input-group">
              <label className="input-label">Email (Optional)</label>
              <input
                type="email"
                className={`input-control ${errors.email ? 'input-error is-invalid' : ''}`}
                placeholder="prospect@example.com"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                disabled={isSubmitting}
              />
              {errors.email && <span className="form-error-text">{errors.email}</span>}
            </div>
          )}

          <div className="input-group">
            <label className="input-label">Inquiry Source</label>
            <select
              className="input-control"
              value={form.source}
              onChange={(e) => setForm({ ...form, source: e.target.value })}
              disabled={isSubmitting}
            >
              {SOURCES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>

          {mode === 'repeat' && (
            <div className="input-group">
              <label className="input-label">Visit / Call Date</label>
              <input
                type="date"
                className="input-control"
                value={form.inquiryDate}
                onChange={(e) => setForm({ ...form, inquiryDate: e.target.value })}
                disabled={isSubmitting}
              />
            </div>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div className="input-group">
            <label className="input-label">Interested Plan</label>
            <select
              className="input-control"
              value={form.interestedPlanName}
              onChange={(e) => setForm({ ...form, interestedPlanName: e.target.value })}
              disabled={isSubmitting}
            >
              <option value="">Not decided yet</option>
              {plans.map((p) => (
                <option key={p.id || p.name} value={p.name}>
                  {p.name} (₹{parseFloat(p.price || 0).toLocaleString('en-IN')})
                </option>
              ))}
            </select>
          </div>

          {mode !== 'repeat' ? (
            <div className="input-group">
              <label className="input-label">Fitness Goal</label>
              <select
                className="input-control"
                value={form.fitnessGoal}
                onChange={(e) => setForm({ ...form, fitnessGoal: e.target.value })}
                disabled={isSubmitting}
              >
                {GOALS.map((g) => (
                  <option key={g || 'none'} value={g}>{g || 'General / Not specified'}</option>
                ))}
              </select>
            </div>
          ) : (
            <div className="input-group">
              <label className="input-label">Updated Status</label>
              <select
                className="input-control"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                disabled={isSubmitting}
              >
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 150px), 1fr))', gap: 12 }}>
          {mode === 'create' && (
            <div className="input-group">
              <label className="input-label">Inquiry Date</label>
              <input
                type="date"
                className="input-control"
                value={form.inquiryDate}
                onChange={(e) => setForm({ ...form, inquiryDate: e.target.value })}
                disabled={isSubmitting}
              />
            </div>
          )}

          {mode !== 'repeat' && (
            <div className="input-group">
              <label className="input-label">Status</label>
              <select
                className="input-control"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                disabled={isSubmitting}
              >
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>
          )}

          <div className="input-group">
            <label className="input-label">Next Follow-Up Date</label>
            <input
              type="date"
              className="input-control"
              value={form.nextFollowUpDate}
              onChange={(e) => setForm({ ...form, nextFollowUpDate: e.target.value })}
              disabled={isSubmitting}
            />
          </div>
        </div>

        <div className="input-group">
          <label className="input-label">Notes / Discussion Summary</label>
          <textarea
            rows={3}
            className="input-control"
            placeholder="e.g., Asked about 3-month morning batch, prefers cardio + strength..."
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
            disabled={isSubmitting}
            style={{ resize: 'vertical' }}
          />
        </div>
      </form>
    </Modal>
  );
};
