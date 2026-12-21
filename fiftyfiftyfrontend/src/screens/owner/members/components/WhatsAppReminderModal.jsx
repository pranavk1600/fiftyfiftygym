import React, { useState, useEffect } from 'react';
import {
  MessageCircle,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Edit3,
  Phone,
  Save,
  X
} from 'lucide-react';
import { Modal } from '../../../../shared/components/Modal/Modal';
import { Button } from '../../../../shared/components/Button/Button';
import { WhatsAppLanguageSelector } from '../../../../shared/components/WhatsAppLanguageSelector/WhatsAppLanguageSelector';
import {
  buildPaymentReminderMessage,
  formatFullIndianDate,
  formatIndianRupeeAmount,
  openWhatsAppChat,
  validateIndianWhatsAppPhone
} from '../../../../shared/utils/whatsappReminder';

export const WhatsAppReminderModal = ({
  isOpen,
  onClose,
  members = [],
  gymName = '5050 Fitness Club',
  onUpdatePhone,
  onVerifyLatestBalance
}) => {
  const [localMembers, setLocalMembers] = useState([]);
  const [selectedLanguage, setSelectedLanguage] = useState('en');
  const [openedIds, setOpenedIds] = useState(new Set());
  const [customMessages, setCustomMessages] = useState({});
  const [editingMsgId, setEditingMsgId] = useState(null);
  const [editingPhoneId, setEditingPhoneId] = useState(null);
  const [phoneDraft, setPhoneDraft] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [savingPhoneId, setSavingPhoneId] = useState(null);
  const [sendingId, setSendingId] = useState(null);
  const [statusNotice, setStatusNotice] = useState(null);

  useEffect(() => {
    if (isOpen) {
      const pendingOnly = (members || []).filter((m) => parseFloat(m?.balanceAmount || 0) > 0);
      setLocalMembers(pendingOnly);
      setSelectedLanguage('en');
      setOpenedIds(new Set());
      setEditingMsgId(pendingOnly.length === 1 ? null : null);
      setEditingPhoneId(null);
      setPhoneDraft('');
      setPhoneError('');
      setStatusNotice(null);

      const initialMsgs = {};
      pendingOnly.forEach((m) => {
        initialMsgs[m.id] = buildPaymentReminderMessage(m, gymName, 'en') || '';
      });
      setCustomMessages(initialMsgs);
    }
  }, [isOpen, members, gymName]);

  if (!isOpen) return null;

  const isSingle = localMembers.length === 1;

  const handleSelectLanguage = (lang) => {
    setSelectedLanguage(lang);
    const updatedMsgs = {};
    localMembers.forEach((m) => {
      updatedMsgs[m.id] = buildPaymentReminderMessage(m, gymName, lang) || '';
    });
    setCustomMessages(updatedMsgs);
  };

  const handleStartEditPhone = (member) => {
    setEditingPhoneId(member.id);
    const validInfo = validateIndianWhatsAppPhone(member.phone);
    setPhoneDraft(validInfo.valid ? validInfo.phone10 : String(member.phone || ''));
    setPhoneError('');
  };

  const handleCancelEditPhone = () => {
    setEditingPhoneId(null);
    setPhoneDraft('');
    setPhoneError('');
  };

  const handleSavePhone = async (member) => {
    const check = validateIndianWhatsAppPhone(phoneDraft);
    if (!check.valid) {
      setPhoneError(check.error);
      return;
    }
    if (!onUpdatePhone) return;

    setSavingPhoneId(member.id);
    setPhoneError('');
    try {
      const updatedMember = await onUpdatePhone(member, check.phone10);
      if (updatedMember) {
        setLocalMembers((prev) =>
          prev.map((item) => (item.id === member.id ? { ...item, ...updatedMember, phone: updatedMember.phone || check.phone10 } : item))
        );
        setEditingPhoneId(null);
        setPhoneDraft('');
        setStatusNotice({
          type: 'success',
          text: `Updated WhatsApp number for ${member.name} to +91 ${check.phone10}.`
        });
      }
    } catch (err) {
      setPhoneError(err?.message || 'Failed to update WhatsApp number.');
    } finally {
      setSavingPhoneId(null);
    }
  };

  const handleSendReminder = async (member) => {
    setSendingId(member.id);
    setStatusNotice(null);

    try {
      let targetMember = member;

      // Re-verify live DB balance immediately before opening WhatsApp so outdated reminders are never sent
      if (onVerifyLatestBalance) {
        const verified = await onVerifyLatestBalance(member.id);
        if (!verified) {
          setSendingId(null);
          return;
        }
        targetMember = verified;

        const latestBal = parseFloat(targetMember.balanceAmount || 0);
        if (!Number.isFinite(latestBal) || latestBal <= 0) {
          setLocalMembers((prev) => prev.filter((m) => m.id !== member.id));
          setStatusNotice({
            type: 'warning',
            text: `Payment already completed for ${targetMember.name} (Pending Balance: ₹0). Reminder cancelled.`
          });
          setSendingId(null);
          return;
        }

        // Refresh displayed row and message if amounts or phone changed in DB
        const prevBal = parseFloat(member.balanceAmount || 0);
        const prevPaid = parseFloat(member.paidAmount || 0);
        const newPaid = parseFloat(targetMember.paidAmount || 0);
        const balanceChanged = Math.abs(latestBal - prevBal) > 0.01 || Math.abs(newPaid - prevPaid) > 0.01;

        setLocalMembers((prev) =>
          prev.map((m) => (m.id === member.id ? { ...m, ...targetMember } : m))
        );

        if (balanceChanged) {
          const freshMessage = buildPaymentReminderMessage(targetMember, gymName, selectedLanguage) || '';
          setCustomMessages((prev) => ({
            ...prev,
            [member.id]: freshMessage
          }));
          setStatusNotice({
            type: 'info',
            text: `Updated pending balance from database for ${targetMember.name} (${formatIndianRupeeAmount(latestBal)}). Please review and click Send again.`
          });
          setSendingId(null);
          return;
        }
      }

      const phoneCheck = validateIndianWhatsAppPhone(targetMember.phone);
      if (!phoneCheck.valid) {
        setStatusNotice({
          type: 'danger',
          text: `Please enter a valid 10-digit Indian WhatsApp number for ${targetMember.name} before sending.`
        });
        handleStartEditPhone(targetMember);
        setSendingId(null);
        return;
      }

      const message =
        customMessages[member.id]?.trim() ||
        buildPaymentReminderMessage(targetMember, gymName, selectedLanguage);

      if (!message) {
        setStatusNotice({
          type: 'warning',
          text: `No pending balance due for ${targetMember.name}.`
        });
        setSendingId(null);
        return;
      }

      const launchRes = openWhatsAppChat(phoneCheck.phone10, message);
      if (!launchRes.ok) {
        setStatusNotice({
          type: 'danger',
          text: launchRes.error || 'Could not launch WhatsApp for this member.'
        });
        setSendingId(null);
        return;
      }

      setOpenedIds((prev) => {
        const next = new Set(prev);
        next.add(member.id);
        return next;
      });

      setStatusNotice({
        type: 'success',
        text: `WhatsApp prepared for ${targetMember.name} (+91 ${phoneCheck.phone10}). Review the message in WhatsApp and press Send.`
      });
    } catch (err) {
      setStatusNotice({
        type: 'danger',
        text: err?.message || 'Unable to verify balance or open WhatsApp.'
      });
    } finally {
      setSendingId(null);
    }
  };

  const validCount = localMembers.filter((m) => validateIndianWhatsAppPhone(m.phone).valid).length;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isSingle ? 'WhatsApp Payment Reminder' : `WhatsApp Payment Reminders (${localMembers.length} Pending)`}
      maxWidth={700}
      footer={
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', gap: 12 }}>
          <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
            {openedIds.size} of {validCount} WhatsApp reminder{validCount === 1 ? '' : 's'} prepared
          </span>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        </div>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
          Review the payment details and pre-filled message generated from live database records. Click <strong>Open WhatsApp</strong> to launch WhatsApp and send the reminder.
        </p>

        <WhatsAppLanguageSelector
          value={selectedLanguage}
          onChange={handleSelectLanguage}
        />

        {statusNotice && (
          <div
            role="status"
            style={{
              padding: '10px 12px',
              borderRadius: 8,
              fontSize: '0.83rem',
              fontWeight: 500,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              background:
                statusNotice.type === 'danger'
                  ? 'rgba(220, 38, 38, 0.08)'
                  : statusNotice.type === 'warning'
                    ? 'rgba(245, 158, 11, 0.1)'
                    : statusNotice.type === 'info'
                      ? 'rgba(37, 99, 235, 0.08)'
                      : 'rgba(22, 163, 74, 0.1)',
              color:
                statusNotice.type === 'danger'
                  ? '#B91C1C'
                  : statusNotice.type === 'warning'
                    ? '#B45309'
                    : statusNotice.type === 'info'
                      ? '#1D4ED8'
                      : '#15803D',
              border: `1px solid ${
                statusNotice.type === 'danger'
                  ? 'rgba(220, 38, 38, 0.25)'
                  : statusNotice.type === 'warning'
                    ? 'rgba(245, 158, 11, 0.3)'
                    : statusNotice.type === 'info'
                      ? 'rgba(37, 99, 235, 0.25)'
                      : 'rgba(22, 163, 74, 0.3)'
              }`
            }}
          >
            <AlertCircle size={15} style={{ flexShrink: 0 }} />
            <span>{statusNotice.text}</span>
          </div>
        )}

        {localMembers.length === 0 ? (
          <div
            style={{
              padding: '28px 16px',
              textAlign: 'center',
              borderRadius: 10,
              background: 'var(--bg-surface-elevated, #F8FAFC)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-secondary)',
              fontSize: '0.9rem'
            }}
          >
            All selected members have ₹0 pending balance. No payment reminders are pending.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, maxHeight: 460, overflowY: 'auto', paddingRight: 4 }}>
            {localMembers.map((m) => {
              const phoneInfo = validateIndianWhatsAppPhone(m.phone);
              const isOpened = openedIds.has(m.id);
              const isEditingMsg = editingMsgId === m.id;
              const isEditingPhone = editingPhoneId === m.id;
              const msg = customMessages[m.id] ?? '';
              const balanceDue = parseFloat(m.balanceAmount || 0);
              const totalFee = parseFloat(m.totalAmount || 0);
              const receivedAmt = parseFloat(m.paidAmount || 0);
              const memberCode = m.customMemberId || m.id;

              return (
                <div
                  key={m.id}
                  style={{
                    padding: '14px',
                    borderRadius: 12,
                    border: isOpened ? '1px solid rgba(22, 163, 74, 0.45)' : '1px solid var(--border-subtle)',
                    background: 'var(--bg-surface-elevated, #F8FAFC)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: '0.96rem' }}>
                          {m.name}
                        </span>
                        <span className="badge-excel-id">#{memberCode}</span>
                        <span
                          style={{
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: 12,
                            background: 'rgba(220, 38, 38, 0.1)',
                            color: '#DC2626',
                            border: '1px solid rgba(220, 38, 38, 0.25)'
                          }}
                        >
                          Pending: {formatIndianRupeeAmount(balanceDue)}
                        </span>
                      </div>

                      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                        <span>Plan: <strong>{m.plan || m.membershipType || 'Gym Plan'}</strong></span>
                        <span>•</span>
                        <span>
                          Validity: <strong>{formatFullIndianDate(m.joinDate)} to {formatFullIndianDate(m.expiryDate)}</strong>
                        </span>
                      </div>

                      <div style={{ fontSize: '0.79rem', color: 'var(--text-secondary)', display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                        <span>Total: <strong>{formatIndianRupeeAmount(totalFee)}</strong></span>
                        <span>Received: <strong style={{ color: '#16A34A' }}>{formatIndianRupeeAmount(receivedAmt)}</strong></span>
                      </div>

                      {/* Saved WhatsApp Number & Update Option */}
                      {!isEditingPhone ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 2, flexWrap: 'wrap' }}>
                          <span style={{ fontSize: '0.8rem', color: phoneInfo.valid ? '#15803D' : '#DC2626', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <Phone size={12} />
                            {phoneInfo.valid ? phoneInfo.displayPhone : 'Missing valid WhatsApp number'}
                          </span>
                          {onUpdatePhone && (
                            <button
                              type="button"
                              onClick={() => handleStartEditPhone(m)}
                              style={{
                                background: 'none',
                                border: 'none',
                                padding: 0,
                                fontSize: '0.76rem',
                                fontWeight: 600,
                                color: 'var(--brand-primary, #FF6B00)',
                                cursor: 'pointer',
                                textDecoration: 'underline'
                              }}
                            >
                              {phoneInfo.valid ? 'Update Number' : 'Add Number'}
                            </button>
                          )}
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 4 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <input
                              type="tel"
                              inputMode="tel"
                              className="input-control"
                              value={phoneDraft}
                              onChange={(e) => {
                                setPhoneDraft(e.target.value);
                                if (phoneError) setPhoneError('');
                              }}
                              placeholder="10-digit mobile (+91 supported)"
                              style={{ width: 210, height: 32, fontSize: '0.8rem', padding: '4px 10px' }}
                            />
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => handleSavePhone(m)}
                              disabled={savingPhoneId === m.id}
                            >
                              <Save size={12} />
                              <span>{savingPhoneId === m.id ? 'Saving...' : 'Save'}</span>
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={handleCancelEditPhone}
                              disabled={savingPhoneId === m.id}
                            >
                              <X size={12} />
                            </button>
                          </div>
                          {phoneError && (
                            <span style={{ fontSize: '0.76rem', color: '#DC2626', fontWeight: 600 }}>
                              {phoneError}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setEditingMsgId(isEditingMsg ? null : m.id)}
                        title="Customize Message"
                      >
                        <Edit3 size={13} />
                        <span>{isEditingMsg ? 'Preview' : 'Edit Message'}</span>
                      </button>

                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={!phoneInfo.valid || sendingId === m.id}
                        onClick={() => handleSendReminder(m)}
                        style={{
                          background: !phoneInfo.valid ? '#CBD5E1' : (isOpened ? '#059669' : '#16A34A'),
                          color: '#fff',
                          border: 'none',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          fontWeight: 600,
                          cursor: !phoneInfo.valid ? 'not-allowed' : 'pointer'
                        }}
                      >
                        {isOpened ? <CheckCircle2 size={14} /> : <MessageCircle size={14} />}
                        <span>{sendingId === m.id ? 'Verifying...' : (isOpened ? 'Opened ✓' : 'Open WhatsApp')}</span>
                        {!isOpened && sendingId !== m.id && <ExternalLink size={12} />}
                      </button>
                    </div>
                  </div>

                  {isEditingMsg ? (
                    <textarea
                      className="input-control"
                      rows={10}
                      value={msg}
                      onChange={(e) =>
                        setCustomMessages((prev) => ({
                          ...prev,
                          [m.id]: e.target.value
                        }))
                      }
                      style={{
                        fontSize: '0.82rem',
                        lineHeight: 1.48,
                        fontFamily: 'inherit',
                        resize: 'vertical'
                      }}
                    />
                  ) : (
                    <pre
                      style={{
                        margin: 0,
                        padding: '10px 12px',
                        borderRadius: 8,
                        background: 'var(--bg-surface, #FFFFFF)',
                        border: '1px solid var(--border-subtle)',
                        fontSize: '0.79rem',
                        lineHeight: 1.5,
                        color: 'var(--text-primary)',
                        fontFamily: 'inherit',
                        whiteSpace: 'pre-wrap',
                        maxHeight: isSingle ? 260 : 140,
                        overflowY: 'auto'
                      }}
                    >
                      {msg}
                    </pre>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
};
