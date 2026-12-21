import React, { useState, useEffect } from 'react';
import { User, Hash, Phone, Save } from 'lucide-react';
import { Modal } from '../../../../shared/components/Modal/Modal';
import { Button } from '../../../../shared/components/Button/Button';
import {
  formatIndianRupeeAmount,
  validateIndianWhatsAppPhone
} from '../../../../shared/utils/whatsappReminder';

/**
 * Popup displayed when sending a payment reminder to a member who does not yet
 * have a valid saved WhatsApp mobile number.
 */
export const AddWhatsAppNumberModal = ({
  isOpen,
  onClose,
  member,
  isSaving = false,
  serverError = '',
  onSaveAndContinue
}) => {
  const [phoneInput, setPhoneInput] = useState('');
  const [validationError, setValidationError] = useState('');

  useEffect(() => {
    if (isOpen) {
      const currentRaw = String(member?.phone || '').trim();
      const prefill = currentRaw && currentRaw.toUpperCase() !== 'N/A' && !/^0+$/.test(currentRaw)
        ? currentRaw
        : '';
      setPhoneInput(prefill);
      setValidationError('');
    }
  }, [isOpen, member]);

  if (!isOpen || !member) return null;

  const displayMemberId = member.customMemberId || member.id || '—';
  const pendingBalance = parseFloat(member.balanceAmount || 0);
  const effectiveError = validationError || serverError;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const res = validateIndianWhatsAppPhone(phoneInput);
    if (!res.valid) {
      setValidationError(res.error);
      return;
    }
    setValidationError('');
    if (onSaveAndContinue) {
      await onSaveAndContinue(member, res.phone10);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Add WhatsApp Number"
      maxWidth={460}
      footer={
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, width: '100%' }}>
          <Button type="button" variant="secondary" onClick={onClose} disabled={isSaving}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="add-whatsapp-number-form"
            variant="primary"
            disabled={isSaving}
            style={{ background: '#16A34A', borderColor: '#16A34A' }}
          >
            <Save size={15} />
            <span>{isSaving ? 'Saving...' : 'Save & Continue'}</span>
          </Button>
        </div>
      }
    >
      <form id="add-whatsapp-number-form" onSubmit={handleSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            padding: '10px 14px',
            borderRadius: 10,
            background: 'rgba(255, 107, 0, 0.08)',
            border: '1px solid rgba(255, 107, 0, 0.25)'
          }}
        >
          <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
            Pending Payment Balance
          </span>
          <span style={{ fontSize: '0.95rem', fontWeight: 700, color: '#DC2626' }}>
            {formatIndianRupeeAmount(pendingBalance)}
          </span>
        </div>

        <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
          No valid WhatsApp number is saved for this member yet. Save their 10-digit Indian mobile number below to prepare the payment reminder.
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 130px', gap: 12 }}>
          <div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>
              <User size={13} /> Member Name
            </label>
            <input
              type="text"
              className="input-control"
              value={member.name || ''}
              readOnly
              disabled
              style={{ background: 'var(--bg-surface-elevated, #F1F5F9)', color: 'var(--text-primary)', fontWeight: 600, cursor: 'not-allowed' }}
            />
          </div>

          <div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>
              <Hash size={13} /> Member ID
            </label>
            <input
              type="text"
              className="input-control"
              value={`#${displayMemberId}`}
              readOnly
              disabled
              style={{ background: 'var(--bg-surface-elevated, #F1F5F9)', color: 'var(--text-primary)', fontWeight: 700, cursor: 'not-allowed', textAlign: 'center' }}
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="whatsapp-number-input"
            style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6 }}
          >
            <Phone size={13} color="#16A34A" /> WhatsApp Number <span style={{ color: '#DC2626' }}>*</span>
          </label>
          <input
            id="whatsapp-number-input"
            type="tel"
            inputMode="tel"
            className="input-control"
            value={phoneInput}
            onChange={(e) => {
              setPhoneInput(e.target.value);
              if (validationError) setValidationError('');
            }}
            placeholder="e.g. 9876543210 or +91 9876543210"
            autoFocus
            style={{
              borderColor: effectiveError ? 'var(--color-danger, #DC2626)' : undefined
            }}
          />
          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: 5 }}>
            Supports 10-digit Indian mobile numbers with or without <code>+91</code>.
          </div>
          {effectiveError && (
            <div role="alert" style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--color-danger, #DC2626)', marginTop: 6 }}>
              {effectiveError}
            </div>
          )}
        </div>
      </form>
    </Modal>
  );
};
