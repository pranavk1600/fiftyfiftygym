import React from 'react';
import { Download, Clock, Calendar, AlertCircle, CheckCircle2, Lock, X } from 'lucide-react';
import { Modal } from '../../../../shared/components/Modal/Modal';
import { Badge } from '../../../../shared/components/Badge/Badge';
import { Button } from '../../../../shared/components/Button/Button';

export const BannerPreviewModal = ({
  isOpen,
  onClose,
  banner,
  onDownload,
  isDownloading
}) => {
  if (!banner) return null;

  const isExpired = banner.status === 'expired' || (banner.remainingDays !== undefined && banner.remainingDays <= 0);
  const remaining = banner.remainingDays ?? 0;

  const formattedExpiry = banner.expiresAt
    ? new Date(banner.expiresAt).toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric'
      })
    : '';

  const formattedReceived = banner.receivedAt || banner.createdAt
    ? new Date(banner.receivedAt || banner.createdAt).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric'
      })
    : '';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={banner.title || 'Promotional Banner Preview'}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        {/* Banner Image Preview */}
        <div className="banner-modal-image-wrap">
          <img
            src={banner.imageUrl}
            alt={banner.title}
            className="banner-modal-image"
          />
        </div>

        {/* Status & Expiry Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
            padding: '12px 16px',
            background: 'var(--bg-surface-elevated, #F8FAFC)',
            borderRadius: 10,
            border: '1px solid var(--border-subtle, #E2E8F0)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Badge status={banner.status}>
              {isExpired ? 'Expired' : 'Active Banner'}
            </Badge>

            <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary, #64748B)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Clock size={14} />
              {isExpired ? 'Expired — Download disabled' : `${remaining} days remaining`}
            </span>
          </div>

          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted, #94A3B8)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Calendar size={14} />
            <span>Valid until {formattedExpiry}</span>
          </div>
        </div>

        {/* Description */}
        {banner.description && (
          <div>
            <h5 style={{ margin: '0 0 6px', fontSize: '0.85rem', fontWeight: 700, color: 'var(--navy-primary, #101828)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Campaign Overview
            </h5>
            <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-secondary, #64748B)', lineHeight: 1.55 }}>
              {banner.description}
            </p>
          </div>
        )}

        {/* Distribution Meta */}
        <div style={{ fontSize: '0.8rem', color: 'var(--text-muted, #94A3B8)' }}>
          Assigned to your gym on {formattedReceived} by Platform Super Admin.
        </div>

        {/* Action Controls */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 12,
            paddingTop: 12,
            borderTop: '1px solid var(--border-subtle, #E2E8F0)'
          }}
        >
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>

          {isExpired ? (
            <button
              type="button"
              className="owner-sm-download-btn"
              disabled
              title="This banner has expired and is locked from downloading"
            >
              <Lock size={16} />
              <span>Download Expired</span>
            </button>
          ) : (
            <button
              type="button"
              className="owner-sm-download-btn"
              disabled={isDownloading}
              onClick={() => onDownload(banner)}
            >
              <Download size={16} />
              <span>{isDownloading ? 'Downloading...' : 'Download High-Res'}</span>
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
};

export default BannerPreviewModal;
