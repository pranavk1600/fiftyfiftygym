import React, { useState, useEffect } from 'react';
import { MessageCircle, ExternalLink, Sparkles } from 'lucide-react';
import { Modal } from '../../../../shared/components/Modal/Modal';
import { Button } from '../../../../shared/components/Button/Button';
import {
  FALLBACK_INQUIRY_TEMPLATES,
  getDefaultTemplateKeyForStatus,
  renderInquiryWhatsAppMessage,
  openInquiryWhatsAppChat
} from '../../../../shared/utils/whatsappInquiry';

export const InquiryWhatsAppModal = ({
  isOpen,
  onClose,
  inquiry,
  templates = [],
  plans = [],
  gymName = 'FiftyFifty Gym',
  onLoggedWhatsApp
}) => {
  const [selectedKey, setSelectedKey] = useState('FOLLOW_UP');
  const [messageText, setMessageText] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const templateMap = React.useMemo(() => {
    const map = { ...FALLBACK_INQUIRY_TEMPLATES };
    for (const t of templates || []) {
      if (t?.templateKey) map[t.templateKey] = t;
    }
    return map;
  }, [templates]);

  useEffect(() => {
    if (!isOpen || !inquiry) return;
    const defaultKey = getDefaultTemplateKeyForStatus(inquiry.status);
    setSelectedKey(defaultKey);
    const tpl = templateMap[defaultKey] || FALLBACK_INQUIRY_TEMPLATES.FOLLOW_UP;
    setMessageText(
      renderInquiryWhatsAppMessage({
        templateBody: tpl.body,
        inquiry,
        gymName,
        plans
      })
    );
    setErrorMsg('');
  }, [isOpen, inquiry, templateMap, gymName, plans]);

  if (!isOpen || !inquiry) return null;

  const handleSelectTemplate = (key) => {
    setSelectedKey(key);
    const tpl = templateMap[key] || FALLBACK_INQUIRY_TEMPLATES[key];
    setMessageText(
      renderInquiryWhatsAppMessage({
        templateBody: tpl?.body || '',
        inquiry,
        gymName,
        plans
      })
    );
  };

  const handleSend = async () => {
    const res = openInquiryWhatsAppChat(inquiry.phone, messageText);
    if (!res.ok) {
      setErrorMsg(res.error || 'Invalid phone number');
      return;
    }
    if (onLoggedWhatsApp) {
      await onLoggedWhatsApp(inquiry.id, selectedKey);
    }
    onClose();
  };

  const orderedKeys = ['NEW', 'FOLLOW_UP', 'TRIAL_BOOKED', 'INTERESTED', 'LOST', 'ALL_PLANS'];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Send WhatsApp — ${inquiry.name}`}
      maxWidth={680}
      footer={
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
          <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
            To: <strong>{inquiry.phone}</strong>
          </span>
          <div style={{ display: 'flex', gap: 10 }}>
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button
              onClick={handleSend}
              style={{ background: '#16A34A', borderColor: '#16A34A' }}
            >
              <MessageCircle size={15} />
              <span>Open WhatsApp Web</span>
              <ExternalLink size={13} />
            </Button>
          </div>
        </div>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div>
          <label className="input-label" style={{ marginBottom: 8, display: 'block' }}>
            Choose Message Format (auto-selected from status: <strong>{inquiry.status}</strong>)
          </label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {orderedKeys.map((key) => {
              const tpl = templateMap[key];
              const isSelected = selectedKey === key;
              const isAllPlans = key === 'ALL_PLANS';
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleSelectTemplate(key)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '6px 12px',
                    borderRadius: 16,
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    border: isSelected
                      ? '1px solid var(--brand-primary)'
                      : isAllPlans
                        ? '1px solid rgba(22, 163, 74, 0.4)'
                        : '1px solid var(--border-subtle)',
                    background: isSelected
                      ? 'rgba(255, 107, 0, 0.12)'
                      : isAllPlans
                        ? 'rgba(22, 163, 74, 0.08)'
                        : 'var(--bg-surface-elevated)',
                    color: isSelected
                      ? 'var(--brand-primary)'
                      : isAllPlans
                        ? '#15803D'
                        : 'var(--text-secondary)'
                  }}
                >
                  {isAllPlans && <Sparkles size={12} />}
                  <span>{tpl?.title || key}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="input-group">
          <label className="input-label">Message Preview (Editable)</label>
          <textarea
            rows={9}
            className="input-control"
            value={messageText}
            onChange={(e) => setMessageText(e.target.value)}
            style={{ fontSize: '0.86rem', lineHeight: 1.5, resize: 'vertical' }}
          />
        </div>

        {errorMsg && (
          <div style={{ color: '#EF4444', fontSize: '0.82rem', fontWeight: 600 }}>
            {errorMsg}
          </div>
        )}
      </div>
    </Modal>
  );
};
