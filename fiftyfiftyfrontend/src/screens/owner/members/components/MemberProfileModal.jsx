import React, { useState, useEffect } from 'react';
import { Mail, Phone, Calendar, CreditCard, User, FileText, Send, RefreshCw, History, RotateCcw, MessageCircle } from 'lucide-react';
import { Modal } from '../../../../shared/components/Modal/Modal';
import { Button } from '../../../../shared/components/Button/Button';
import { Badge } from '../../../../shared/components/Badge/Badge';
import { apiClient } from '../../../../shared/services/apiClient';
import { formatCurrency, formatExcelDate, formatDisplayReceiptNumber } from '../../../../shared/utils/formatters';

export const MemberProfileModal = ({
  isOpen,
  onClose,
  member,
  onOpenReceipt,
  onResendInvitation,
  onRenewPlan,
  onSendWhatsApp,
  isResending,
  renderInvitationBadge
}) => {
  const [activeTab, setActiveTab] = useState('overview');
  const [historyData, setHistoryData] = useState(null);
  const [historyLoading, setHistoryLoading] = useState(false);

  useEffect(() => {
    if (!isOpen || !member?.id) {
      setActiveTab('overview');
      setHistoryData(null);
      return;
    }

    let cancelled = false;
    const fetchHistory = async () => {
      setHistoryLoading(true);
      try {
        const res = await apiClient.get(`/members/${member.id}/history`);
        if (!cancelled) {
          setHistoryData(res.data?.data || res.data || null);
        }
      } catch (_err) {
        if (!cancelled) setHistoryData(null);
      } finally {
        if (!cancelled) setHistoryLoading(false);
      }
    };

    fetchHistory();
    return () => {
      cancelled = true;
    };
  }, [isOpen, member?.id, member?.receiptNumber]);

  if (!member) return null;

  const total = parseFloat(member.totalAmount || 0);
  const paid = parseFloat(member.paidAmount || 0);
  const balance = parseFloat(member.balanceAmount || 0);
  const initial = (member.name || 'M').charAt(0).toUpperCase();

  const subscriptions = historyData?.subscriptions || [];
  const summary = historyData?.summary || {};

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Member Profile & Plan History"
      maxWidth={720}
      footer={
        <div style={{ display: 'flex', gap: 10, width: '100%', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            {onRenewPlan && (
              <Button
                variant="primary"
                onClick={() => {
                  onClose();
                  onRenewPlan(member);
                }}
              >
                <RotateCcw size={15} />
                <span>Renew / New Plan</span>
              </Button>
            )}

            <Button
              variant="secondary"
              onClick={() => onOpenReceipt(member)}
              style={{ color: 'var(--brand-primary)', borderColor: 'rgba(255, 107, 0, 0.35)' }}
            >
              <FileText size={15} />
              <span>View Receipt</span>
            </Button>

            {onSendWhatsApp && balance > 0 && (
              <Button
                variant="secondary"
                onClick={() => onSendWhatsApp(member)}
                style={{ color: '#16A34A', borderColor: 'rgba(22, 163, 74, 0.35)' }}
              >
                <MessageCircle size={15} />
                <span>WhatsApp</span>
              </Button>
            )}

            {member.email && member.invitationStatus !== 'active' && onResendInvitation && (
              <Button
                variant="secondary"
                onClick={() => onResendInvitation(member)}
                disabled={isResending}
                style={{ fontSize: '0.85rem' }}
              >
                {isResending ? (
                  <>
                    <RefreshCw size={14} className="spin" />
                    <span>Resending...</span>
                  </>
                ) : (
                  <>
                    <Send size={14} />
                    <span>Resend Invite</span>
                  </>
                )}
              </Button>
            )}
          </div>

          <Button variant="secondary" onClick={onClose}>
            Close Profile
          </Button>
        </div>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* Header Profile Summary */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '16px 20px',
            background: 'var(--bg-surface-elevated, #F8FAFC)',
            borderRadius: '12px',
            border: '1px solid var(--border-subtle, #E2E8F0)',
            flexWrap: 'wrap',
            gap: 12
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div className="profile-avatar-circle">
              {initial}
            </div>
            <div>
              <h3 style={{ fontSize: '1.25rem', fontWeight: 800, margin: '0 0 4px 0', color: 'var(--text-primary)' }}>
                {member.name}
              </h3>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span className="badge-excel-id">ID: {member.customMemberId || member.id}</span>
                {member.slug && (
                  <span style={{ fontSize: '0.8rem', color: 'var(--brand-primary)', fontFamily: 'monospace' }}>
                    /{member.slug}
                  </span>
                )}
                {(summary.memberSince || member.firstJoinDate) && (
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    • Member since {formatExcelDate(summary.memberSince || member.firstJoinDate)}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {renderInvitationBadge && renderInvitationBadge(member.invitationStatus)}
            <Badge status={member.status} />
          </div>
        </div>

        {/* Tabs */}
        <div style={{ display: 'flex', gap: 8, borderBottom: '1px solid var(--border-subtle)', paddingBottom: 10 }}>
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '7px 14px',
              borderRadius: 8,
              fontSize: '0.85rem',
              fontWeight: 600,
              cursor: 'pointer',
              border: activeTab === 'overview' ? '1px solid var(--brand-primary)' : '1px solid var(--border-subtle)',
              background: activeTab === 'overview' ? 'rgba(255, 107, 0, 0.1)' : 'transparent',
              color: activeTab === 'overview' ? 'var(--brand-primary)' : 'var(--text-secondary)'
            }}
          >
            <User size={14} />
            <span>Current Plan Overview</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('history')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '7px 14px',
              borderRadius: 8,
              fontSize: '0.85rem',
              fontWeight: 600,
              cursor: 'pointer',
              border: activeTab === 'history' ? '1px solid var(--brand-primary)' : '1px solid var(--border-subtle)',
              background: activeTab === 'history' ? 'rgba(255, 107, 0, 0.1)' : 'transparent',
              color: activeTab === 'history' ? 'var(--brand-primary)' : 'var(--text-secondary)'
            }}
          >
            <History size={14} />
            <span>Plan History ({subscriptions.length || member.planCount || 1})</span>
          </button>
        </div>

        {activeTab === 'overview' ? (
          <>
            {/* Section 1: Membership & Validity */}
            <div className="modal-form-card">
              <div className="modal-card-header">
                <Calendar size={16} className="modal-card-icon" />
                <span>Latest Membership & Validity</span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: 12, marginBottom: 12 }}>
                <div className="profile-stat-box">
                  <span className="profile-stat-label">Membership Type</span>
                  <span className="profile-stat-value" style={{ color: 'var(--brand-primary)' }}>
                    {member.membershipType || member.plan || 'Gym + cardio'}
                  </span>
                </div>

                <div className="profile-stat-box">
                  <span className="profile-stat-label">Plan Duration</span>
                  <span className="profile-stat-value">
                    {member.durationMonths || 1} Month{parseInt(member.durationMonths || 1, 10) > 1 ? 's' : ''}
                  </span>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 140px), 1fr))', gap: 12 }}>
                <div className="profile-stat-box">
                  <span className="profile-stat-label">Payment Date</span>
                  <span className="profile-stat-value">{formatExcelDate(member.paymentDate)}</span>
                </div>

                <div className="profile-stat-box" style={{ background: '#FEF9C3', borderColor: '#FDE047' }}>
                  <span className="profile-stat-label" style={{ color: '#854D0E' }}>Start Date</span>
                  <span className="profile-stat-value" style={{ color: '#854D0E' }}>
                    {formatExcelDate(member.joinDate)}
                  </span>
                </div>

                <div className="profile-stat-box" style={{ background: '#FFEDD5', borderColor: '#FDBA74' }}>
                  <span className="profile-stat-label" style={{ color: '#9A3412' }}>End Date</span>
                  <span className="profile-stat-value" style={{ color: '#9A3412' }}>
                    {formatExcelDate(member.expiryDate)}
                  </span>
                </div>
              </div>
            </div>

            {/* Section 2: Billing & Payment Status */}
            <div className="modal-form-card">
              <div className="modal-card-header">
                <CreditCard size={16} className="modal-card-icon" />
                <span>Latest Billing & Payment Status</span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 130px), 1fr))', gap: 12 }}>
                <div className="profile-stat-box">
                  <span className="profile-stat-label">Total Fee</span>
                  <span className="profile-stat-value">{formatCurrency(total)}</span>
                </div>

                <div className="profile-stat-box" style={{ background: '#DCFCE7', borderColor: '#86EFAC' }}>
                  <span className="profile-stat-label" style={{ color: '#166534' }}>Received</span>
                  <span className="profile-stat-value" style={{ color: '#166534' }}>
                    {formatCurrency(paid)}
                  </span>
                </div>

                <div
                  className="profile-stat-box"
                  style={{
                    background: balance > 0 ? '#FEE2E2' : '#F8FAFC',
                    borderColor: balance > 0 ? '#FCA5A5' : 'var(--border-subtle)'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span
                      className="profile-stat-label"
                      style={{ color: balance > 0 ? '#991B1B' : 'var(--text-secondary)' }}
                    >
                      Balance Due
                    </span>
                    {balance > 0 && <span className="due-pill">Due</span>}
                  </div>
                  <span
                    className="profile-stat-value"
                    style={{ color: balance > 0 ? '#991B1B' : '#166534' }}
                  >
                    {formatCurrency(balance)}
                  </span>
                </div>

                <div className="profile-stat-box">
                  <span className="profile-stat-label">Receipt #</span>
                  {member.receiptNumber ? (
                    <button
                      type="button"
                      onClick={() => onOpenReceipt(member, member.receiptNumber)}
                      className="receipt-no-link"
                      style={{ marginTop: 2, padding: '2px 8px', fontSize: '0.85rem' }}
                      title="Click to view official receipt"
                    >
                      <FileText size={12} />
                      <span>{formatDisplayReceiptNumber(member.receiptNumber)}</span>
                    </button>
                  ) : (
                    <span className="profile-stat-value" style={{ color: 'var(--text-muted)' }}>
                      —
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Section 3: Contact & Communication */}
            <div className="modal-form-card">
              <div className="modal-card-header">
                <User size={16} className="modal-card-icon" />
                <span>Contact Information</span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))', gap: 14 }}>
                <div className="profile-stat-box">
                  <span className="profile-stat-label">Contact Phone</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                    <Phone size={14} style={{ color: 'var(--brand-primary)' }} />
                    <span className="profile-stat-value" style={{ fontSize: '0.9rem' }}>
                      {member.phone || '—'}
                    </span>
                  </div>
                </div>

                <div className="profile-stat-box">
                  <span className="profile-stat-label">Email Address</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                    <Mail size={14} style={{ color: 'var(--brand-primary)' }} />
                    <span className="profile-stat-value" style={{ fontSize: '0.9rem' }}>
                      {member.email || '—'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {/* History Summary Strip */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 130px), 1fr))', gap: 10 }}>
              <div className="profile-stat-box">
                <span className="profile-stat-label">Member Since</span>
                <span className="profile-stat-value" style={{ fontSize: '0.9rem' }}>
                  {formatExcelDate(summary.memberSince || member.firstJoinDate || member.joinDate)}
                </span>
              </div>
              <div className="profile-stat-box">
                <span className="profile-stat-label">Total Plans</span>
                <span className="profile-stat-value" style={{ fontSize: '0.9rem', color: 'var(--brand-primary)' }}>
                  {summary.totalPlans ?? subscriptions.length}
                </span>
              </div>
              <div className="profile-stat-box" style={{ background: '#DCFCE7', borderColor: '#86EFAC' }}>
                <span className="profile-stat-label" style={{ color: '#166534' }}>Lifetime Paid</span>
                <span className="profile-stat-value" style={{ fontSize: '0.9rem', color: '#166534' }}>
                  {formatCurrency(summary.lifetimePaid ?? paid)}
                </span>
              </div>
              <div className="profile-stat-box" style={{ background: (summary.totalOutstandingBalance || 0) > 0 ? '#FEE2E2' : '#F8FAFC' }}>
                <span className="profile-stat-label">Total Balance Due</span>
                <span className="profile-stat-value" style={{ fontSize: '0.9rem', color: (summary.totalOutstandingBalance || 0) > 0 ? '#991B1B' : '#166534' }}>
                  {formatCurrency(summary.totalOutstandingBalance ?? balance)}
                </span>
              </div>
            </div>

            {historyLoading ? (
              <div style={{ textAlign: 'center', padding: '32px 16px', color: 'var(--text-muted)' }}>
                <RefreshCw size={22} className="spin" style={{ marginBottom: 8, color: 'var(--brand-primary)' }} />
                <div>Loading plan history...</div>
              </div>
            ) : subscriptions.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '28px 16px', color: 'var(--text-secondary)', border: '1px dashed var(--border-subtle)', borderRadius: 10 }}>
                No historical subscriptions recorded yet. Renewing or adding a plan will appear here.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 340, overflowY: 'auto', paddingRight: 4 }}>
                {subscriptions.map((sub, idx) => {
                  const subStatus = String(sub.status || 'ACTIVE').toLowerCase();
                  return (
                    <div
                      key={sub.id || idx}
                      style={{
                        padding: '12px 14px',
                        borderRadius: 10,
                        border: idx === 0 ? '1px solid rgba(255, 107, 0, 0.35)' : '1px solid var(--border-subtle)',
                        background: 'var(--bg-surface-elevated, #F8FAFC)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--text-primary)' }}>
                            {sub.planName}
                          </span>
                          <span style={{
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            padding: '2px 7px',
                            borderRadius: 6,
                            background: sub.actionType === 'RENEWAL' ? 'rgba(59, 130, 246, 0.12)' : 'rgba(255, 107, 0, 0.12)',
                            color: sub.actionType === 'RENEWAL' ? '#2563EB' : 'var(--brand-primary)'
                          }}>
                            {sub.actionType === 'RENEWAL' ? 'RENEWAL' : 'INITIAL'}
                          </span>
                          {idx === 0 && (
                            <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#10B981' }}>• Latest</span>
                          )}
                        </div>
                        <Badge status={subStatus === 'superseded' ? 'info' : subStatus}>
                          {sub.status}
                        </Badge>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8, fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                        <div>
                          <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.72rem' }}>Validity</span>
                          <strong>{formatExcelDate(sub.startDate)} → {formatExcelDate(sub.endDate)}</strong>
                        </div>
                        <div>
                          <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.72rem' }}>Duration</span>
                          <strong>{sub.durationMonths} Month{sub.durationMonths > 1 ? 's' : ''}</strong>
                        </div>
                        <div>
                          <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.72rem' }}>Paid / Total</span>
                          <strong style={{ color: '#16A34A' }}>{formatCurrency(sub.paidAmount)}</strong> / {formatCurrency(sub.totalAmount)}
                          {sub.balanceAmount > 0 && (
                            <span style={{ color: '#EF4444', marginLeft: 4 }}>(Due: {formatCurrency(sub.balanceAmount)})</span>
                          )}
                        </div>
                        <div>
                          <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.72rem' }}>Receipt</span>
                          {sub.receiptNumber ? (
                            <button
                              type="button"
                              onClick={() => onOpenReceipt(member, sub.receiptNumber)}
                              className="receipt-no-link"
                              style={{ padding: '1px 7px', fontSize: '0.78rem', marginTop: 1 }}
                            >
                              <FileText size={11} />
                              <span>{formatDisplayReceiptNumber(sub.receiptNumber)}</span>
                            </button>
                          ) : (
                            <span>—</span>
                          )}
                        </div>
                      </div>
                      {sub.notes && (
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                          Note: {sub.notes}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};
