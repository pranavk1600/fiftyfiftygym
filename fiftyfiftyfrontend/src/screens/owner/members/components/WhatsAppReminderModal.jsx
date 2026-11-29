import React, { useState, useEffect } from 'react';
import { MessageCircle, ExternalLink, CheckCircle2, AlertCircle, Edit3 } from 'lucide-react';
import { Modal } from '../../../../shared/components/Modal/Modal';
import { Button } from '../../../../shared/components/Button/Button';
import {
  buildWhatsAppReminderMessage,
  buildWhatsAppWebUrl,
  detectReminderContext,
  normalizeWhatsAppPhone
} from '../../../../shared/utils/whatsappReminder';

export const WhatsAppReminderModal = ({
  isOpen,
  onClose,
  members = [],
  gymName = 'FiftyFifty Gym'
}) => {
  const [openedIds, setOpenedIds] = useState(new Set());
  const [customMessages, setCustomMessages] = useState({});
  const [editingId, setEditingId] = useState(null);

  useEffect(() => {
    if (isOpen) {
      setOpenedIds(new Set());
      setEditingId(null);
      const initialMsgs = {};
      members.forEach((m) => {
        initialMsgs[m.id] = buildWhatsAppReminderMessage(m, gymName);
      });
      setCustomMessages(initialMsgs);
    }
  }, [isOpen, members, gymName]);

  if (!isOpen) return null;

  const handleOpenChat = (member) => {
    const msg = customMessages[member.id] ?? buildWhatsAppReminderMessage(member, gymName);
    const url = buildWhatsAppWebUrl(member.phone, msg);
    if (!url) return;
    window.open(url, '_blank', 'noopener,noreferrer');
    setOpenedIds((prev) => {
      const next = new Set(prev);
      next.add(member.id);
      return next;
    });
  };

  const validCount = members.filter((m) => Boolean(normalizeWhatsAppPhone(m.phone))).length;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`WhatsApp Reminders (${members.length} Selected)`}
      maxWidth={720}
      footer={
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', gap: 12 }}>
          <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
            {openedIds.size} of {validCount} chat{validCount === 1 ? '' : 's'} opened
          </span>
          <Button variant="secondary" onClick={onClose}>
            Done
          </Button>
        </div>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
          Click <strong>Open WhatsApp</strong> next to each member to launch WhatsApp Web with their pre-filled reminder message. You can also edit any message before sending.
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 420, overflowY: 'auto', paddingRight: 4 }}>
          {members.map((m) => {
            const ctx = detectReminderContext(m);
            const hasValidPhone = Boolean(normalizeWhatsAppPhone(m.phone));
            const isOpened = openedIds.has(m.id);
            const isEditing = editingId === m.id;
            const msg = customMessages[m.id] ?? '';

            const pillStyle = ctx.isExpired
              ? { background: 'rgba(239, 68, 68, 0.12)', color: '#DC2626', border: '1px solid rgba(239, 68, 68, 0.25)' }
              : ctx.isExpiringSoon
                ? { background: 'rgba(245, 158, 11, 0.12)', color: '#D97706', border: '1px solid rgba(245, 158, 11, 0.3)' }
                : ctx.hasBalanceDue
                  ? { background: 'rgba(255, 107, 0, 0.12)', color: 'var(--brand-primary)', border: '1px solid rgba(255, 107, 0, 0.25)' }
                  : { background: 'rgba(148, 163, 184, 0.12)', color: 'var(--text-secondary)', border: '1px solid var(--border-subtle)' };

            return (
              <div
                key={m.id}
                style={{
                  padding: '12px 14px',
                  borderRadius: 10,
                  border: isOpened ? '1px solid rgba(16, 185, 129, 0.45)' : '1px solid var(--border-subtle)',
                  background: 'var(--bg-surface-elevated, #F8FAFC)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: '0.94rem' }}>
                        {m.name}
                      </span>
                      <span className="badge-excel-id">#{m.customMemberId || m.id}</span>
                      <span style={{ fontSize: '0.73rem', fontWeight: 700, padding: '2px 8px', borderRadius: 12, ...pillStyle }}>
                        {ctx.label}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                      {hasValidPhone ? m.phone : (
                        <span style={{ color: '#EF4444', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <AlertCircle size={13} /> Missing valid 10-digit phone number
                        </span>
                      )}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setEditingId(isEditing ? null : m.id)}
                      title="Preview / Edit Message"
                    >
                      <Edit3 size={13} />
                      <span>{isEditing ? 'Hide' : 'Edit'}</span>
                    </button>

                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={!hasValidPhone}
                      onClick={() => handleOpenChat(m)}
                      style={{
                        background: !hasValidPhone ? '#CBD5E1' : (isOpened ? '#059669' : '#16A34A'),
                        color: '#fff',
                        border: 'none',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        fontWeight: 600,
                        cursor: hasValidPhone ? 'pointer' : 'not-allowed'
                      }}
                    >
                      {isOpened ? <CheckCircle2 size={14} /> : <MessageCircle size={14} />}
                      <span>{isOpened ? 'Opened ✓' : 'Open WhatsApp'}</span>
                      {!isOpened && <ExternalLink size={12} />}
                    </button>
                  </div>
                </div>

                {isEditing && (
                  <textarea
                    className="input-control"
                    rows={5}
                    value={msg}
                    onChange={(e) =>
                      setCustomMessages((prev) => ({
                        ...prev,
                        [m.id]: e.target.value
                      }))
                    }
                    style={{
                      fontSize: '0.82rem',
                      lineHeight: 1.45,
                      fontFamily: 'inherit',
                      resize: 'vertical'
                    }}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </Modal>
  );
};
