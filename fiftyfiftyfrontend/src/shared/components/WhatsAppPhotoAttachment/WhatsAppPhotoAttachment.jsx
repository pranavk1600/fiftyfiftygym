import React, { useRef } from 'react';
import { Image as ImageIcon, Upload, Trash2, RefreshCw, Copy, CheckCircle2, Download, AlertCircle } from 'lucide-react';
import {
  ACCEPTED_GYM_PHOTO_ACCEPT,
  formatAttachmentSize
} from '../../utils/whatsappAttachment';

/**
 * Optional Gym Photo / Promotional Flex attachment control for WhatsApp modals.
 */
export const WhatsAppPhotoAttachment = ({
  photoFile,
  previewUrl,
  sendWithPhoto,
  onToggleSendWithPhoto,
  onSelectFile,
  onRemoveFile,
  onCopyPhoto,
  onDownloadPhoto,
  photoError,
  attachmentNotice
}) => {
  const fileInputRef = useRef(null);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      onSelectFile?.(file);
    }
    e.target.value = '';
  };

  return (
    <div
      style={{
        padding: '12px 14px',
        borderRadius: 12,
        background: 'var(--bg-surface-elevated)',
        border: '1px solid var(--border-subtle)',
        display: 'flex',
        flexDirection: 'column',
        gap: 10
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 10,
          flexWrap: 'wrap'
        }}
      >
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <ImageIcon size={15} color="#FF6B00" />
          <span style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-primary)' }}>
            Attach Gym Photo (Optional)
          </span>
        </div>

        <label
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            fontSize: '0.8rem',
            fontWeight: 600,
            color: sendWithPhoto ? '#15803D' : 'var(--text-secondary)',
            cursor: 'pointer',
            userSelect: 'none'
          }}
        >
          <input
            type="checkbox"
            checked={Boolean(sendWithPhoto)}
            onChange={(e) => onToggleSendWithPhoto?.(e.target.checked)}
            style={{ accentColor: '#16A34A', width: 15, height: 15, cursor: 'pointer' }}
          />
          <span>Send Gym Photo with Message</span>
        </label>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPTED_GYM_PHOTO_ACCEPT}
        onChange={handleFileChange}
        style={{ display: 'none' }}
        aria-label="Upload gym photo or promotional flex"
      />

      {!photoFile ? (
        <div
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
            padding: '10px 12px',
            borderRadius: 10,
            border: '1px dashed rgba(255, 107, 0, 0.4)',
            background: 'rgba(255, 107, 0, 0.04)',
            cursor: 'pointer'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 8,
                background: 'rgba(255, 107, 0, 0.12)',
                color: '#FF6B00',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}
            >
              <ImageIcon size={18} />
            </div>
            <div>
              <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                Gym photo or promotional flex/banner
              </div>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                Supports JPG, JPEG, PNG, WEBP (max 10 MB)
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              fileInputRef.current?.click();
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '6px 12px',
              borderRadius: 8,
              fontSize: '0.78rem',
              fontWeight: 700,
              cursor: 'pointer',
              border: '1px solid rgba(255, 107, 0, 0.4)',
              background: 'var(--bg-surface)',
              color: '#FF6B00'
            }}
          >
            <Upload size={13} />
            <span>Upload Photo</span>
          </button>
        </div>
      ) : (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
            padding: '8px 10px',
            borderRadius: 10,
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-subtle)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
            {previewUrl && (
              <img
                src={previewUrl}
                alt={photoFile.name || 'Selected gym photo'}
                style={{
                  width: 52,
                  height: 52,
                  objectFit: 'cover',
                  borderRadius: 8,
                  border: '1px solid var(--border-subtle)',
                  flexShrink: 0
                }}
              />
            )}
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  color: 'var(--text-primary)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis'
                }}
              >
                {photoFile.name}
              </div>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                {formatAttachmentSize(photoFile.size)} • {sendWithPhoto ? 'Ready to attach in WhatsApp' : 'Attachment paused (text only)'}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '5px 10px',
                borderRadius: 8,
                fontSize: '0.75rem',
                fontWeight: 600,
                cursor: 'pointer',
                border: '1px solid var(--border-subtle)',
                background: 'var(--bg-surface-elevated)',
                color: 'var(--text-primary)'
              }}
              title="Replace selected photo"
            >
              <RefreshCw size={12} />
              <span>Replace</span>
            </button>
            <button
              type="button"
              onClick={onRemoveFile}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '5px 10px',
                borderRadius: 8,
                fontSize: '0.75rem',
                fontWeight: 600,
                cursor: 'pointer',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                background: 'rgba(239, 68, 68, 0.08)',
                color: '#DC2626'
              }}
              title="Remove selected photo"
            >
              <Trash2 size={12} />
              <span>Remove Photo</span>
            </button>
          </div>
        </div>
      )}

      {photoError && (
        <div style={{ fontSize: '0.78rem', fontWeight: 600, color: '#DC2626' }}>
          {photoError}
        </div>
      )}

      {attachmentNotice && (
        <div
          role="status"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
            padding: '8px 10px',
            borderRadius: 8,
            background: attachmentNotice.type === 'warning'
              ? 'rgba(245, 158, 11, 0.1)'
              : 'rgba(22, 163, 74, 0.1)',
            border: attachmentNotice.type === 'warning'
              ? '1px solid rgba(245, 158, 11, 0.35)'
              : '1px solid rgba(22, 163, 74, 0.3)',
            color: attachmentNotice.type === 'warning' ? '#B45309' : '#15803D',
            fontSize: '0.78rem',
            fontWeight: 600
          }}
        >
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flex: 1 }}>
            {attachmentNotice.type === 'warning' ? (
              <AlertCircle size={14} style={{ flexShrink: 0 }} />
            ) : (
              <CheckCircle2 size={14} style={{ flexShrink: 0 }} />
            )}
            <span>{attachmentNotice.text}</span>
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            {photoFile && onCopyPhoto && (
              <button
                type="button"
                onClick={onCopyPhoto}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '4px 9px',
                  borderRadius: 6,
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: '1px solid rgba(22, 163, 74, 0.4)',
                  background: 'var(--bg-surface)',
                  color: '#15803D'
                }}
              >
                <Copy size={12} />
                <span>Copy Photo</span>
              </button>
            )}
            {photoFile && onDownloadPhoto && (
              <button
                type="button"
                onClick={onDownloadPhoto}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '4px 9px',
                  borderRadius: 6,
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: '1px solid rgba(255, 107, 0, 0.4)',
                  background: 'var(--bg-surface)',
                  color: '#FF6B00'
                }}
              >
                <Download size={12} />
                <span>Download</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default WhatsAppPhotoAttachment;
