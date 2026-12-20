import React, { useState, useEffect, useMemo } from 'react';
import {
  UserPlus,
  Search,
  X,
  Eye,
  Repeat,
  MessageCircle,
  UserCheck,
  Edit2,
  Trash2,
  Settings,
  Users,
  Clock,
  CheckCircle2
} from 'lucide-react';
import { Table } from '../../../shared/components/Table/Table';
import { StatCard } from '../../../shared/components/StatCard/StatCard';
import { useToast } from '../../../context/ToastContext';
import { useAuth } from '../../../context/AuthContext';
import { apiClient } from '../../../shared/services/apiClient';
import { formatExcelDate } from '../../../shared/utils/formatters';
import { INQUIRY_STATUS_META } from '../../../shared/utils/whatsappInquiry';
import { InquiryFormModal } from './components/InquiryFormModal';
import { InquiryDetailModal } from './components/InquiryDetailModal';
import { InquiryWhatsAppModal } from './components/InquiryWhatsAppModal';
import { InquiryTemplatesModal } from './components/InquiryTemplatesModal';
import { CustomAlertModal } from '../members/components/CustomAlertModal';
import { AddMemberModal } from '../members/components/AddMemberModal';
import '../members/styles/memberManagement.css';

export const InquiriesScreen = () => {
  const { showToast } = useToast();
  const { user } = useAuth();
  const gymName = user?.gymName || user?.gym?.name || 'FiftyFifty Gym';

  const [inquiries, setInquiries] = useState([]);
  const [summary, setSummary] = useState({ total: 0, dueTodayOrOverdue: 0, repeatVisitors: 0, convertedCount: 0, conversionRate: 0 });
  const [plans, setPlans] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [nextMemberId, setNextMemberId] = useState('1001');
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Modals
  const [formModal, setFormModal] = useState({ isOpen: false, mode: 'create', inquiry: null });
  const [detailInquiry, setDetailInquiry] = useState(null);
  const [whatsAppInquiry, setWhatsAppInquiry] = useState(null);
  const [isTemplatesOpen, setIsTemplatesOpen] = useState(false);
  const [convertTarget, setConvertTarget] = useState(null);
  const [alertModal, setAlertModal] = useState({ isOpen: false });

  const fetchInquiries = async () => {
    setIsLoading(true);
    try {
      const res = await apiClient.get('/inquiries');
      const data = res.data?.data || res.data || {};
      setInquiries(Array.isArray(data.inquiries) ? data.inquiries : []);
      if (data.summary) setSummary(data.summary);
    } catch (err) {
      console.warn('[Inquiries Load Notice]:', err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchPlansAndTemplates = async () => {
    try {
      const [plansRes, tplRes, memRes] = await Promise.all([
        apiClient.get('/plans').catch(() => ({})),
        apiClient.get('/inquiries/templates').catch(() => ({})),
        apiClient.get('/members').catch(() => ({}))
      ]);
      const pData = plansRes.data?.data || plansRes.data || [];
      if (Array.isArray(pData)) setPlans(pData);
      const tData = tplRes.data?.data || tplRes.data || [];
      if (Array.isArray(tData)) setTemplates(tData);
      const mData = memRes.data?.data || memRes.data || [];
      if (Array.isArray(mData) && mData.length > 0) {
        const nums = mData
          .map((m) => parseInt(String(m.customMemberId || m.id).replace(/\D/g, ''), 10))
          .filter((n) => !isNaN(n) && n > 0);
        if (nums.length > 0) setNextMemberId(String(Math.max(...nums) + 1));
      }
    } catch (_e) {}
  };

  useEffect(() => {
    fetchInquiries();
    fetchPlansAndTemplates();
  }, []);

  const filteredInquiries = useMemo(() => {
    return inquiries.filter((inq) => {
      const q = searchTerm.trim().toLowerCase();
      const matchSearch =
        !q ||
        inq.name?.toLowerCase().includes(q) ||
        inq.phone?.toLowerCase().includes(q) ||
        inq.email?.toLowerCase().includes(q) ||
        inq.interestedPlanName?.toLowerCase().includes(q) ||
        inq.notes?.toLowerCase().includes(q);

      const matchStatus =
        statusFilter === 'ALL' ||
        (statusFilter === 'DUE_TODAY'
          ? Boolean(inq.isFollowUpDue)
          : String(inq.status).toUpperCase() === statusFilter);

      return matchSearch && matchStatus;
    });
  }, [inquiries, searchTerm, statusFilter]);

  const handleFormSubmit = async (formData) => {
    setIsSubmitting(true);
    try {
      if (formModal.mode === 'create') {
        await apiClient.post('/inquiries', formData);
        showToast(`Inquiry recorded for ${formData.name}!`, 'success');
      } else if (formModal.mode === 'edit' && formModal.inquiry) {
        await apiClient.put(`/inquiries/${formModal.inquiry.id}`, formData);
        showToast(`Inquiry updated for ${formData.name}!`, 'success');
      } else if (formModal.mode === 'repeat' && formModal.inquiry) {
        await apiClient.post(`/inquiries/${formModal.inquiry.id}/repeat`, formData);
        showToast(`Repeat visit logged for ${formModal.inquiry.name}!`, 'success');
      }
      setFormModal({ isOpen: false, mode: 'create', inquiry: null });
      await fetchInquiries();
    } catch (err) {
      const errData = err.response?.data;
      if (errData?.errorType === 'DUPLICATE_INQUIRY' && errData?.existingInquiry) {
        const existing = errData.existingInquiry;
        setAlertModal({
          isOpen: true,
          type: 'warning',
          title: 'Phone Number Already Inquired',
          message: `${existing.name} (${existing.phone}) already inquired ${existing.inquiryCount} time(s). Would you like to log this as a repeat inquiry and preserve their past history?`,
          confirmText: 'Log Repeat Inquiry',
          cancelText: 'Cancel',
          onConfirm: async () => {
            setAlertModal({ isOpen: false });
            setIsSubmitting(true);
            try {
              await apiClient.post('/inquiries', { ...formData, allowRepeat: true });
              showToast(`Repeat inquiry logged for ${existing.name}!`, 'success');
              setFormModal({ isOpen: false, mode: 'create', inquiry: null });
              await fetchInquiries();
            } catch (rErr) {
              showToast(rErr.message || 'Failed to log repeat inquiry', 'danger');
            } finally {
              setIsSubmitting(false);
            }
          }
        });
      } else {
        showToast(errData?.message || err.message || 'Failed to save inquiry', 'danger');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleQuickStatusChange = async (inquiry, newStatus) => {
    try {
      await apiClient.put(`/inquiries/${inquiry.id}`, { status: newStatus });
      showToast(`Status updated to ${INQUIRY_STATUS_META[newStatus]?.label || newStatus}`, 'success');
      await fetchInquiries();
    } catch (err) {
      showToast(err.message || 'Failed to update status', 'danger');
    }
  };

  const handleDelete = (inquiry) => {
    setAlertModal({
      isOpen: true,
      type: 'danger',
      title: 'Delete Inquiry',
      message: `Are you sure you want to delete the inquiry for "${inquiry.name}"?`,
      confirmText: 'Yes, Delete',
      cancelText: 'Cancel',
      onConfirm: async () => {
        setAlertModal({ isOpen: false });
        try {
          await apiClient.delete(`/inquiries/${inquiry.id}`);
          showToast(`Deleted inquiry for ${inquiry.name}`, 'info');
          fetchInquiries();
        } catch (err) {
          showToast(err.message || 'Failed to delete inquiry', 'danger');
        }
      }
    });
  };

  const handleLoggedWhatsApp = async (inquiryId, templateKey) => {
    try {
      await apiClient.post(`/inquiries/${inquiryId}/log-whatsapp`, { templateKey });
      fetchInquiries();
    } catch (_e) {}
  };

  const handleSaveTemplate = async (key, payload) => {
    setIsSubmitting(true);
    try {
      await apiClient.put(`/inquiries/templates/${key}`, payload);
      showToast('WhatsApp template saved!', 'success');
      await fetchPlansAndTemplates();
    } catch (err) {
      showToast(err.message || 'Failed to save template', 'danger');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConvertMemberSubmit = async (memberForm) => {
    if (!convertTarget) return;
    setIsSubmitting(true);
    try {
      const res = await apiClient.post('/members', memberForm);
      const created = res.data?.data || res.data;
      await apiClient.post(`/inquiries/${convertTarget.id}/convert`, { memberId: created?.id });
      showToast(`${convertTarget.name} converted to Gym Member!`, 'success');
      setConvertTarget(null);
      await fetchInquiries();
    } catch (err) {
      showToast(err.response?.data?.message || err.message || 'Failed to convert inquiry to member', 'danger');
    } finally {
      setIsSubmitting(false);
    }
  };

  const columns = [
    {
      header: 'Prospect',
      key: 'name',
      render: (inq) => (
        <div style={{ textAlign: 'left' }}>
          <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{inq.name}</div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
            {inq.phone}{inq.email ? ` • ${inq.email}` : ''}
          </div>
        </div>
      )
    },
    {
      header: 'Source',
      key: 'source',
      render: (inq) => <span className="badge-excel-duration">{inq.source || 'Walk-in'}</span>
    },
    {
      header: 'Interested Plan',
      key: 'interestedPlanName',
      render: (inq) => (
        <span className="badge-excel-type">
          {inq.interestedPlanName || 'Not decided'}
        </span>
      )
    },
    {
      header: 'Visits',
      key: 'inquiryCount',
      render: (inq) => (
        <span
          style={{
            padding: '3px 9px',
            borderRadius: 12,
            fontSize: '0.78rem',
            fontWeight: 700,
            background: inq.inquiryCount > 1 ? 'rgba(255, 107, 0, 0.14)' : 'var(--bg-surface-elevated)',
            color: inq.inquiryCount > 1 ? 'var(--brand-primary)' : 'var(--text-secondary)',
            border: '1px solid var(--border-subtle)'
          }}
        >
          {inq.inquiryCount}x
        </span>
      )
    },
    {
      header: 'Last Inquired',
      key: 'lastInquiryDate',
      render: (inq) => <span className="badge-excel-start">{formatExcelDate(inq.lastInquiryDate)}</span>
    },
    {
      header: 'Follow-Up',
      key: 'nextFollowUpDate',
      render: (inq) =>
        inq.nextFollowUpDate ? (
          <span
            style={{
              padding: '3px 9px',
              borderRadius: 8,
              fontSize: '0.78rem',
              fontWeight: 600,
              background: inq.isFollowUpDue ? 'rgba(239, 68, 68, 0.12)' : 'var(--bg-surface-elevated)',
              color: inq.isFollowUpDue ? '#DC2626' : 'var(--text-secondary)',
              border: inq.isFollowUpDue ? '1px solid rgba(239, 68, 68, 0.3)' : '1px solid var(--border-subtle)'
            }}
          >
            {formatExcelDate(inq.nextFollowUpDate)}{inq.isFollowUpDue ? ' • Due' : ''}
          </span>
        ) : (
          <span style={{ color: 'var(--text-muted)' }}>—</span>
        )
    },
    {
      header: 'Status',
      key: 'status',
      render: (inq) => {
        const meta = INQUIRY_STATUS_META[inq.status] || INQUIRY_STATUS_META.NEW;
        return (
          <select
            value={inq.status}
            onChange={(e) => handleQuickStatusChange(inq, e.target.value)}
            style={{
              padding: '4px 8px',
              borderRadius: 12,
              fontSize: '0.76rem',
              fontWeight: 700,
              cursor: 'pointer',
              color: meta.color,
              background: meta.bg,
              border: `1px solid ${meta.border}`
            }}
          >
            {Object.entries(INQUIRY_STATUS_META).map(([k, v]) => (
              <option key={k} value={k} style={{ color: '#111827', background: '#fff' }}>
                {v.label}
              </option>
            ))}
          </select>
        );
      }
    },
    {
      header: 'Actions',
      key: 'actions',
      render: (inq) => (
        <div style={{ display: 'flex', gap: 6, justifyContent: 'center', whiteSpace: 'nowrap' }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setDetailInquiry(inq)}
            title="View History"
          >
            <Eye size={13} />
            <span>History</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setFormModal({ isOpen: true, mode: 'repeat', inquiry: inq })}
            title="Log Repeat Inquiry"
            style={{ color: 'var(--brand-primary)', borderColor: 'rgba(255, 107, 0, 0.35)' }}
          >
            <Repeat size={13} />
            <span>+1 Visit</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setWhatsAppInquiry(inq)}
            title="Send WhatsApp / Share All Plans"
            style={{ color: '#15803D', borderColor: 'rgba(22, 163, 74, 0.4)', background: 'rgba(22, 163, 74, 0.08)' }}
          >
            <MessageCircle size={13} />
            <span>WhatsApp</span>
          </button>
          {inq.status !== 'CONVERTED' && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setConvertTarget(inq)}
              title="Convert to Gym Member"
              style={{ color: '#2563EB', borderColor: 'rgba(37, 99, 235, 0.3)' }}
            >
              <UserCheck size={13} />
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setFormModal({ isOpen: true, mode: 'edit', inquiry: inq })}
            title="Edit Inquiry"
          >
            <Edit2 size={13} />
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => handleDelete(inq)}
            title="Delete Inquiry"
            style={{ color: '#EF4444', borderColor: 'rgba(239, 68, 68, 0.3)' }}
          >
            <Trash2 size={13} />
          </button>
        </div>
      )
    }
  ];

  return (
    <div className="member-management-wrapper">
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
        <div>
          <h1 style={{ fontSize: '1.75rem', fontWeight: 800, color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>
            Inquiries & Follow-Ups
          </h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.925rem', marginTop: 4 }}>
            Track walk-ins & leads, log repeat visits, share gym plans on WhatsApp, and convert prospects to members.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setIsTemplatesOpen(true)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '10px 18px', fontWeight: 600 }}
          >
            <Settings size={16} />
            <span>Message Templates</span>
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setFormModal({ isOpen: true, mode: 'create', inquiry: null })}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '10px 20px', fontWeight: 700 }}
          >
            <UserPlus size={17} />
            <span>Add Inquiry</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: 16 }}>
        <StatCard title="Total Inquiries" value={summary.total} icon={Users} subtitle="All recorded prospects" />
        <StatCard title="Follow-Ups Due" value={summary.dueTodayOrOverdue} icon={Clock} subtitle="Scheduled today or overdue" />
        <StatCard title="Repeat Visitors" value={summary.repeatVisitors} icon={Repeat} subtitle="Inquired 2+ times" />
        <StatCard title="Converted" value={`${summary.convertedCount} (${summary.conversionRate}%)`} icon={CheckCircle2} subtitle="Joined as members" />
      </div>

      {/* Search & Filter */}
      <div
        style={{
          display: 'flex',
          gap: 16,
          alignItems: 'center',
          justifyContent: 'space-between',
          background: 'var(--bg-surface)',
          padding: '16px 20px',
          borderRadius: 'var(--radius-lg, 16px)',
          border: '1px solid var(--border-subtle)',
          flexWrap: 'wrap'
        }}
      >
        <div style={{ flex: '1 1 220px', minWidth: 0, maxWidth: 480, width: '100%', position: 'relative', display: 'flex', alignItems: 'center' }}>
          <Search size={18} color="var(--text-muted)" style={{ position: 'absolute', left: 14, pointerEvents: 'none' }} />
          <input
            type="text"
            className="input-control"
            placeholder="Search by name, phone, plan, or notes..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{ width: '100%', height: 42, paddingLeft: 40, paddingRight: searchTerm ? 36 : 14 }}
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              style={{ position: 'absolute', right: 12, background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
            >
              <X size={15} />
            </button>
          )}
        </div>

        <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
          Showing {filteredInquiries.length} of {inquiries.length} inquiries
        </span>
      </div>

      {/* Quick Status Pills */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: -8 }}>
        {[
          { key: 'ALL', label: `All (${inquiries.length})` },
          { key: 'DUE_TODAY', label: `Due Today (${summary.dueTodayOrOverdue})` },
          ...Object.entries(INQUIRY_STATUS_META).map(([key, meta]) => ({
            key,
            label: `${meta.label} (${inquiries.filter((i) => i.status === key).length})`
          }))
        ].map((pill) => {
          const isActive = statusFilter === pill.key;
          return (
            <button
              key={pill.key}
              type="button"
              onClick={() => setStatusFilter(pill.key)}
              style={{
                padding: '6px 13px',
                borderRadius: 20,
                fontSize: '0.78rem',
                fontWeight: 600,
                cursor: 'pointer',
                border: isActive ? '1px solid var(--brand-primary)' : '1px solid var(--border-subtle)',
                background: isActive ? 'rgba(255, 107, 0, 0.12)' : 'var(--bg-surface)',
                color: isActive ? 'var(--brand-primary)' : 'var(--text-secondary)'
              }}
            >
              {pill.label}
            </button>
          );
        })}
      </div>

      {/* Table (Desktop/Tablet) */}
      <div className="member-table-container inquiries-desktop-only-table">
        <Table
          columns={columns}
          data={filteredInquiries}
          emptyMessage={
            isLoading
              ? 'Loading inquiries...'
              : inquiries.length === 0
                ? "No inquiries recorded yet. Click 'Add Inquiry' to log your first walk-in or lead."
                : 'No inquiries match your current filter.'
          }
        />
      </div>

      {/* Mobile-First Inquiry Cards View (<= 768px) */}
      <div className="member-mobile-list">
        {isLoading ? (
          <div className="member-mobile-empty">Loading inquiries...</div>
        ) : filteredInquiries.length === 0 ? (
          <div className="member-mobile-empty">
            {inquiries.length === 0
              ? "No inquiries recorded yet. Tap 'Add Inquiry' to log your first walk-in or lead."
              : 'No inquiries match your current filter.'}
          </div>
        ) : (
          filteredInquiries.map((inq) => {
            const meta = INQUIRY_STATUS_META[inq.status] || INQUIRY_STATUS_META.NEW;
            const visitCount = inq.inquiryCount || 1;

            return (
              <div key={inq.id} className="member-mobile-card">
                {/* Top Header Row: Name + Source/Visits Pills + Status Selector Pill */}
                <div className="member-mobile-card-top">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <button
                      type="button"
                      onClick={() => setDetailInquiry(inq)}
                      style={{
                        fontWeight: 700,
                        fontSize: '0.98rem',
                        color: 'var(--text-primary)',
                        textAlign: 'left',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        maxWidth: '100%',
                        display: 'block'
                      }}
                    >
                      {inq.name}
                    </button>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                      <span className="badge-excel-id" style={{ margin: 0, fontSize: '0.75rem', padding: '2px 8px' }}>
                        {inq.source || 'Walk-in'}
                      </span>
                      <span
                        className="receipt-no-link"
                        style={{
                          margin: 0,
                          fontSize: '0.75rem',
                          padding: '2px 8px',
                          background: visitCount > 1 ? 'rgba(255, 107, 0, 0.12)' : 'var(--bg-surface-elevated)',
                          color: visitCount > 1 ? 'var(--brand-primary)' : 'var(--text-secondary)',
                          borderColor: visitCount > 1 ? 'rgba(255, 107, 0, 0.3)' : 'var(--border-subtle)'
                        }}
                      >
                        {visitCount}x {visitCount === 1 ? 'Visit' : 'Visits'}
                      </span>
                    </div>
                  </div>

                  <select
                    value={inq.status}
                    onChange={(e) => handleQuickStatusChange(inq, e.target.value)}
                    aria-label={`Status for ${inq.name}`}
                    style={{
                      padding: '4px 10px',
                      borderRadius: 14,
                      fontSize: '0.76rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      color: meta.color,
                      background: meta.bg,
                      border: `1px solid ${meta.border}`,
                      flexShrink: 0
                    }}
                  >
                    {Object.entries(INQUIRY_STATUS_META).map(([k, v]) => (
                      <option key={k} value={k} style={{ color: '#111827', background: '#fff' }}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* 2x2 Key Metadata Box */}
                <div className="member-mobile-meta-grid">
                  <div>
                    <span className="mm-label">Interested Plan</span>
                    <div className="mm-val" style={{ color: 'var(--brand-primary)' }}>
                      {inq.interestedPlanName || 'Not decided'}
                    </div>
                  </div>
                  <div>
                    <span className="mm-label">Phone</span>
                    <div className="mm-val">{inq.phone || '—'}</div>
                  </div>
                  <div>
                    <span className="mm-label">Last Inquired</span>
                    <div className="mm-val">{formatExcelDate(inq.lastInquiryDate) || '—'}</div>
                  </div>
                  <div>
                    <span className="mm-label">Follow-Up</span>
                    <div
                      className="mm-val"
                      style={{ color: inq.isFollowUpDue ? '#DC2626' : 'var(--text-primary)' }}
                    >
                      {inq.nextFollowUpDate
                        ? `${formatExcelDate(inq.nextFollowUpDate)}${inq.isFollowUpDue ? ' • Due' : ''}`
                        : '—'}
                    </div>
                  </div>
                </div>

                {/* Email / Notes Summary Strip */}
                {(inq.email || inq.notes) && (
                  <div className="member-mobile-amounts" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
                    {inq.email && (
                      <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', wordBreak: 'break-all' }}>
                        Email: <strong style={{ color: 'var(--text-primary)' }}>{inq.email}</strong>
                      </span>
                    )}
                    {inq.notes && (
                      <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.35 }}>
                        Note: {inq.notes}
                      </span>
                    )}
                  </div>
                )}

                {/* Action Buttons */}
                <div className="member-mobile-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setDetailInquiry(inq)}
                  >
                    <Eye size={13} /> History
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setFormModal({ isOpen: true, mode: 'repeat', inquiry: inq })}
                    style={{ color: 'var(--brand-primary)', borderColor: 'rgba(255, 107, 0, 0.35)' }}
                  >
                    <Repeat size={13} /> +1 Visit
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setWhatsAppInquiry(inq)}
                    style={{ color: '#15803D', borderColor: 'rgba(22, 163, 74, 0.4)', background: 'rgba(22, 163, 74, 0.08)' }}
                  >
                    <MessageCircle size={13} /> WhatsApp
                  </button>
                  {inq.status !== 'CONVERTED' && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setConvertTarget(inq)}
                      style={{ color: '#2563EB', borderColor: 'rgba(37, 99, 235, 0.3)' }}
                    >
                      <UserCheck size={13} /> Convert
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setFormModal({ isOpen: true, mode: 'edit', inquiry: inq })}
                  >
                    <Edit2 size={13} /> Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handleDelete(inq)}
                    aria-label="Delete Inquiry"
                    style={{ color: 'var(--color-danger, #EF4444)', borderColor: 'rgba(239, 68, 68, 0.3)' }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Modals */}
      <InquiryFormModal
        isOpen={formModal.isOpen}
        onClose={() => setFormModal({ isOpen: false, mode: 'create', inquiry: null })}
        onSubmit={handleFormSubmit}
        mode={formModal.mode}
        inquiry={formModal.inquiry}
        plans={plans}
        isSubmitting={isSubmitting}
      />

      <InquiryDetailModal
        isOpen={Boolean(detailInquiry)}
        onClose={() => setDetailInquiry(null)}
        inquiry={detailInquiry}
        onRepeatInquiry={(inq) => setFormModal({ isOpen: true, mode: 'repeat', inquiry: inq })}
        onOpenWhatsApp={(inq) => setWhatsAppInquiry(inq)}
        onConvertToMember={(inq) => setConvertTarget(inq)}
      />

      <InquiryWhatsAppModal
        isOpen={Boolean(whatsAppInquiry)}
        onClose={() => setWhatsAppInquiry(null)}
        inquiry={whatsAppInquiry}
        templates={templates}
        plans={plans}
        gymName={gymName}
        onLoggedWhatsApp={handleLoggedWhatsApp}
      />

      <InquiryTemplatesModal
        isOpen={isTemplatesOpen}
        onClose={() => setIsTemplatesOpen(false)}
        templates={templates}
        onSaveTemplate={handleSaveTemplate}
        isSaving={isSubmitting}
      />

      <AddMemberModal
        isOpen={Boolean(convertTarget)}
        onClose={() => setConvertTarget(null)}
        onSubmit={handleConvertMemberSubmit}
        isSubmitting={isSubmitting}
        plans={plans}
        nextId={nextMemberId}
        nextReceiptNo={nextMemberId}
        initialValues={
          convertTarget
            ? {
                name: convertTarget.name,
                phone: convertTarget.phone,
                email: convertTarget.email,
                plan: convertTarget.interestedPlanName
              }
            : null
        }
      />

      <CustomAlertModal
        isOpen={alertModal.isOpen}
        onClose={() => setAlertModal({ isOpen: false })}
        type={alertModal.type}
        title={alertModal.title}
        message={alertModal.message}
        confirmText={alertModal.confirmText}
        cancelText={alertModal.cancelText}
        onConfirm={alertModal.onConfirm}
        onCancel={() => setAlertModal({ isOpen: false })}
      />
    </div>
  );
};

export default InquiriesScreen;
