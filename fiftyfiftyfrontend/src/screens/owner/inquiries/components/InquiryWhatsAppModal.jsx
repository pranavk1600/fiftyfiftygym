import React, { useState, useEffect } from 'react';
import { MessageCircle, ExternalLink, Sparkles } from 'lucide-react';
import { Modal } from '../../../../shared/components/Modal/Modal';
import { Button } from '../../../../shared/components/Button/Button';
import { WhatsAppLanguageSelector } from '../../../../shared/components/WhatsAppLanguageSelector/WhatsAppLanguageSelector';
import { WhatsAppPhotoAttachment } from '../../../../shared/components/WhatsAppPhotoAttachment/WhatsAppPhotoAttachment';
import {
  convertImageFileToPngBlob,
  copyImageFileToClipboard,
  downloadGymPhotoForAttachment,
  validateGymPhotoFile
} from '../../../../shared/utils/whatsappAttachment';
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
  const [selectedLanguage, setSelectedLanguage] = useState('en');
  const [messageText, setMessageText] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [photoFile, setPhotoFile] = useState(null);
  const [pngBlob, setPngBlob] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [sendWithPhoto, setSendWithPhoto] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [attachmentNotice, setAttachmentNotice] = useState(null);

  const templateMap = React.useMemo(() => {
    const map = { ...FALLBACK_INQUIRY_TEMPLATES };
    for (const t of templates || []) {
      if (t?.templateKey) map[t.templateKey] = t;
    }
    return map;
  }, [templates]);

  const buildPreviewText = React.useCallback(
    (key, lang) => {
      const tpl = templateMap[key] || FALLBACK_INQUIRY_TEMPLATES[key] || FALLBACK_INQUIRY_TEMPLATES.FOLLOW_UP;
      return renderInquiryWhatsAppMessage({
        templateBody: tpl?.body || '',
        templateKey: key,
        language: lang,
        inquiry,
        gymName,
        plans
      });
    },
    [templateMap, inquiry, gymName, plans]
  );

  useEffect(() => {
    if (!isOpen) {
      // Clean up temporary image data when the modal closes
      setPhotoFile(null);
      setPngBlob(null);
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return '';
      });
      setSendWithPhoto(false);
      setPhotoError('');
      setAttachmentNotice(null);
      return;
    }
    if (!inquiry) return;
    const defaultKey = getDefaultTemplateKeyForStatus(inquiry.status);
    setSelectedKey(defaultKey);
    setSelectedLanguage('en');
    setMessageText(buildPreviewText(defaultKey, 'en'));
    setErrorMsg('');
    setPhotoError('');
    setAttachmentNotice(null);
  }, [isOpen, inquiry, buildPreviewText]);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  if (!isOpen || !inquiry) return null;

  const handleSelectPhoto = async (file) => {
    const check = validateGymPhotoFile(file);
    if (!check.valid) {
      setPhotoError(check.error);
      return;
    }
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    const nextUrl = URL.createObjectURL(file);
    setPhotoFile(file);
    setPreviewUrl(nextUrl);
    setSendWithPhoto(true);
    setPhotoError('');
    setAttachmentNotice(null);
    const converted = await convertImageFileToPngBlob(file);
    setPngBlob(converted);
  };

  const handleRemovePhoto = () => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setPhotoFile(null);
    setPngBlob(null);
    setPreviewUrl('');
    setSendWithPhoto(false);
    setPhotoError('');
    setAttachmentNotice(null);
  };

  const handleCopyPhoto = async () => {
    if (!photoFile) return;
    const copyRes = await copyImageFileToClipboard(photoFile, pngBlob);
    if (copyRes.copied) {
      setAttachmentNotice({
        type: 'success',
        text: 'Paste your gym photo using Ctrl+V in WhatsApp Web.'
      });
    } else {
      downloadGymPhotoForAttachment(photoFile);
      setAttachmentNotice({
        type: 'warning',
        text: 'Clipboard copy is unavailable. Your gym photo was downloaded—attach it using the (+) button in WhatsApp Web.'
      });
    }
  };

  const handleDownloadPhoto = () => {
    if (!photoFile) return;
    downloadGymPhotoForAttachment(photoFile);
  };

  const handleSelectLanguage = (lang) => {
    setSelectedLanguage(lang);
    setMessageText(buildPreviewText(selectedKey, lang));
  };

  const handleSelectTemplate = (key) => {
    setSelectedKey(key);
    setMessageText(buildPreviewText(key, selectedLanguage));
  };

  const handleSend = async () => {
    const isPhotoEnabled = Boolean(photoFile && sendWithPhoto);
    let copyRes = { copied: false };

    // Copy to clipboard BEFORE opening the new WhatsApp Web tab so Chrome preserves document focus & user activation
    if (isPhotoEnabled) {
      copyRes = await copyImageFileToClipboard(photoFile, pngBlob);
      if (!copyRes.copied) {
        downloadGymPhotoForAttachment(photoFile);
      }
    }

    const res = openInquiryWhatsAppChat(inquiry.phone, messageText);
    if (!res.ok) {
      setErrorMsg(res.error || 'Invalid phone number');
      return;
    }
    if (onLoggedWhatsApp) {
      await onLoggedWhatsApp(inquiry.id, selectedKey);
    }

    if (isPhotoEnabled) {
      setAttachmentNotice(
        copyRes.copied
          ? {
              type: 'success',
              text: 'Paste your gym photo using Ctrl+V in WhatsApp Web.'
            }
          : {
              type: 'warning',
              text: 'Clipboard copy is unavailable. Your gym photo was downloaded—attach it using the (+) button in WhatsApp Web.'
            }
      );
      return;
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
              {attachmentNotice ? 'Done' : 'Cancel'}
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
        <WhatsAppLanguageSelector
          value={selectedLanguage}
          onChange={handleSelectLanguage}
        />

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

        <WhatsAppPhotoAttachment
          photoFile={photoFile}
          previewUrl={previewUrl}
          sendWithPhoto={sendWithPhoto}
          onToggleSendWithPhoto={(checked) => {
            setSendWithPhoto(checked);
            setAttachmentNotice(null);
          }}
          onSelectFile={handleSelectPhoto}
          onRemoveFile={handleRemovePhoto}
          onCopyPhoto={handleCopyPhoto}
          onDownloadPhoto={handleDownloadPhoto}
          photoError={photoError}
          attachmentNotice={attachmentNotice}
        />

        {errorMsg && (
          <div style={{ color: '#EF4444', fontSize: '0.82rem', fontWeight: 600 }}>
            {errorMsg}
          </div>
        )}
      </div>
    </Modal>
  );
};
