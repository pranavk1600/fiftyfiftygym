import React, { useState, useEffect } from 'react';
import { Save, RefreshCw, MessageSquare } from 'lucide-react';
import { Modal } from '../../../../shared/components/Modal/Modal';
import { Button } from '../../../../shared/components/Button/Button';
import { FALLBACK_INQUIRY_TEMPLATES } from '../../../../shared/utils/whatsappInquiry';

export const InquiryTemplatesModal = ({
  isOpen,
  onClose,
  templates = [],
  onSaveTemplate,
  isSaving = false
}) => {
  const orderedKeys = ['NEW', 'FOLLOW_UP', 'TRIAL_BOOKED', 'INTERESTED', 'LOST', 'ALL_PLANS'];
  const [activeKey, setActiveKey] = useState('NEW');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');

  const templateMap = React.useMemo(() => {
    const map = { ...FALLBACK_INQUIRY_TEMPLATES };
    for (const t of templates || []) {
      if (t?.templateKey) map[t.templateKey] = t;
    }
    return map;
  }, [templates]);

  useEffect(() => {
    if (!isOpen) return;
    const tpl = templateMap[activeKey] || FALLBACK_INQUIRY_TEMPLATES.NEW;
    setTitle(tpl.title || '');
    setBody(tpl.body || '');
  }, [isOpen, activeKey, templateMap]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!body.trim()) return;
    await onSaveTemplate(activeKey, { title: title.trim(), body: body.trim() });
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Inquiry WhatsApp Message Templates"
      maxWidth={700}
      footer={
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, width: '100%' }}>
          <Button variant="secondary" onClick={onClose} disabled={isSaving}>
            Close
          </Button>
          <Button onClick={handleSave} disabled={isSaving || !body.trim()}>
            {isSaving ? <RefreshCw size={15} className="spin" /> : <Save size={15} />}
            <span>{isSaving ? 'Saving...' : 'Save Template'}</span>
          </Button>
        </div>
      }
    >
      <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {orderedKeys.map((key) => {
            const tpl = templateMap[key];
            const isSel = activeKey === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setActiveKey(key)}
                style={{
                  padding: '6px 12px',
                  borderRadius: 16,
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  border: isSel ? '1px solid var(--brand-primary)' : '1px solid var(--border-subtle)',
                  background: isSel ? 'rgba(255, 107, 0, 0.12)' : 'var(--bg-surface-elevated)',
                  color: isSel ? 'var(--brand-primary)' : 'var(--text-secondary)'
                }}
              >
                {tpl?.title || key}
              </button>
            );
          })}
        </div>

        <div className="input-group">
          <label className="input-label">Template Name</label>
          <input
            type="text"
            className="input-control"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            disabled={isSaving}
          />
        </div>

        <div className="input-group">
          <label className="input-label">Message Body</label>
          <textarea
            rows={8}
            className="input-control"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            disabled={isSaving}
            style={{ fontSize: '0.86rem', lineHeight: 1.5, resize: 'vertical' }}
          />
        </div>

        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', background: 'var(--bg-surface-elevated)', padding: '10px 12px', borderRadius: 8, border: '1px solid var(--border-subtle)' }}>
          <MessageSquare size={13} style={{ verticalAlign: 'middle', marginRight: 6 }} />
          Available placeholders: <code>{'{{name}}'}</code>, <code>{'{{gymName}}'}</code>, <code>{'{{planName}}'}</code>, <code>{'{{lastInquiryDate}}'}</code>, <code>{'{{plansList}}'}</code>
        </div>
      </form>
    </Modal>
  );
};
