import React, { useState, useEffect } from 'react';
import { Phone, Mail, Calendar, Repeat, MessageCircle, UserCheck, RefreshCw, Clock } from 'lucide-react';
import { Modal } from '../../../../shared/components/Modal/Modal';
import { Button } from '../../../../shared/components/Button/Button';
import { apiClient } from '../../../../shared/services/apiClient';
import { formatExcelDate } from '../../../../shared/utils/formatters';
import { INQUIRY_STATUS_META } from '../../../../shared/utils/whatsappInquiry';

export const InquiryDetailModal = ({
  isOpen,
  onClose,
  inquiry,
  onRepeatInquiry,
  onOpenWhatsApp,
  onConvertToMember
}) => {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isOpen || !inquiry?.id) {
      setLogs([]);
      return;
    }
    let cancelled = false;
    const fetchHistory = async () => {
      setLoading(true);
      try {
        const res = await apiClient.get(`/inquiries/${inquiry.id}/history`);
        const data = res.data?.data || res.data || {};
        if (!cancelled) setLogs(data.logs || []);
      } catch (_err) {
        if (!cancelled) setLogs([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    fetchHistory();
    return () => {
      cancelled = true;
    };
  }, [isOpen, inquiry?.id, inquiry?.inquiryCount, inquiry?.status, inquiry?.lastContactedAt]);

  if (!inquiry) return null;

  const meta = INQUIRY_STATUS_META[inquiry.status] || INQUIRY_STATUS_META.NEW;
  const logLabelMap = {
    INITIAL_INQUIRY: 'First Inquiry',
    REPEAT_INQUIRY: 'Repeat Visit / Call',
    STATUS_CHANGE: 'Status Updated',
    WHATSAPP_SENT: 'WhatsApp Sent',
    CONVERTED: 'Converted to Member'
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Inquiry Profile & Visit History"
      maxWidth={700}
      footer={
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Button
              variant="secondary"
              onClick={() => {
                onClose();
                onRepeatInquiry(inquiry);
              }}
            >
              <Repeat size={15} />
              <span>Log Repeat Visit</span>
            </Button>
            <Button
              variant="secondary"
              onClick={() => onOpenWhatsApp(inquiry)}
              style={{ color: '#16A34A', borderColor: 'rgba(22, 163, 74, 0.35)' }}
            >
              <MessageCircle size={15} />
              <span>WhatsApp</span>
            </Button>
            {inquiry.status !== 'CONVERTED' && (
              <Button
                variant="primary"
                onClick={() => {
                  onClose();
                  onConvertToMember(inquiry);
                }}
              >
                <UserCheck size={15} />
                <span>Convert to Member</span>
              </Button>
            )}
          </div>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        </div>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* Header Card */}
        <div
          style={{
            padding: '14px 18px',
            borderRadius: 12,
            background: 'var(--bg-surface-elevated, #F8FAFC)',
            border: '1px solid var(--border-subtle)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                {inquiry.name}
              </h3>
              <span
                style={{
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  padding: '2px 8px',
                  borderRadius: 10,
                  background: 'rgba(255, 107, 0, 0.12)',
                  color: 'var(--brand-primary)'
                }}
              >
                {inquiry.inquiryCount} {inquiry.inquiryCount === 1 ? 'Visit' : 'Visits'}
              </span>
            </div>
            <div style={{ display: 'flex', gap: 14, marginTop: 6, fontSize: '0.84rem', color: 'var(--text-secondary)', flexWrap: 'wrap' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Phone size={13} /> {inquiry.phone}
              </span>
              {inquiry.email && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Mail size={13} /> {inquiry.email}
                </span>
              )}
            </div>
          </div>

          <span
            style={{
              padding: '4px 12px',
              borderRadius: 16,
              fontSize: '0.78rem',
              fontWeight: 700,
              color: meta.color,
              background: meta.bg,
              border: `1px solid ${meta.border}`
            }}
          >
            {meta.label}
          </span>
        </div>

        {/* Key Dates & Interest Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 135px), 1fr))', gap: 10 }}>
          <div className="profile-stat-box">
            <span className="profile-stat-label">First Inquired</span>
            <span className="profile-stat-value" style={{ fontSize: '0.88rem' }}>
              {formatExcelDate(inquiry.firstInquiryDate)}
            </span>
          </div>
          <div className="profile-stat-box">
            <span className="profile-stat-label">Last Inquired</span>
            <span className="profile-stat-value" style={{ fontSize: '0.88rem' }}>
              {formatExcelDate(inquiry.lastInquiryDate)}
            </span>
          </div>
          <div className="profile-stat-box">
            <span className="profile-stat-label">Interested Plan</span>
            <span className="profile-stat-value" style={{ fontSize: '0.88rem', color: 'var(--brand-primary)' }}>
              {inquiry.interestedPlanName || 'Not decided'}
            </span>
          </div>
          <div className="profile-stat-box">
            <span className="profile-stat-label">Next Follow-Up</span>
            <span className="profile-stat-value" style={{ fontSize: '0.88rem', color: inquiry.isFollowUpDue ? '#DC2626' : 'var(--text-primary)' }}>
              {inquiry.nextFollowUpDate ? formatExcelDate(inquiry.nextFollowUpDate) : '—'}
            </span>
          </div>
        </div>

        {/* History Timeline */}
        <div className="modal-form-card">
          <div className="modal-card-header">
            <Clock size={16} className="modal-card-icon" />
            <span>Inquiry & Outreach Timeline ({logs.length})</span>
          </div>

          {loading ? (
            <div style={{ textAlign: 'center', padding: '24px 0', color: 'var(--text-muted)' }}>
              <RefreshCw size={20} className="spin" />
              <div style={{ marginTop: 6 }}>Loading inquiry history...</div>
            </div>
          ) : logs.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '20px', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
              No timeline logs recorded yet.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 280, overflowY: 'auto', paddingRight: 4 }}>
              {logs.map((log) => (
                <div
                  key={log.id}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 8,
                    background: 'var(--bg-surface-elevated, #F8FAFC)',
                    border: '1px solid var(--border-subtle)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                    <span style={{ fontWeight: 700, fontSize: '0.84rem', color: 'var(--text-primary)' }}>
                      {logLabelMap[log.logType] || log.logType}
                    </span>
                    <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Calendar size={12} /> {formatExcelDate(log.inquiryDate)}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    {log.source && <span>Source: <strong>{log.source}</strong> • </span>}
                    {log.interestedPlanName && <span>Plan: <strong>{log.interestedPlanName}</strong> • </span>}
                    {log.statusAtTime && <span>Status: <strong>{log.statusAtTime}</strong></span>}
                  </div>
                  {log.notes && (
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                      {log.notes}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};
