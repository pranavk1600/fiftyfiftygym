import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Share2,
  Plus,
  Search,
  Trash2,
  Eye,
  Calendar,
  Building2,
  Clock,
  AlertCircle,
  CheckCircle2,
  Sparkles,
  ExternalLink,
  Layers,
  Image as ImageIcon,
  RefreshCw
} from 'lucide-react';
import { StatCard } from '../../../shared/components/StatCard/StatCard';
import { Badge } from '../../../shared/components/Badge/Badge';
import { Button } from '../../../shared/components/Button/Button';
import { Modal } from '../../../shared/components/Modal/Modal';
import { useToast } from '../../../context/ToastContext';
import { apiClient } from '../../../shared/services/apiClient';
import { UploadBannerModal } from './components/UploadBannerModal';
import '../../../styles/screens/admin/adminSocialMedia.css';

export const AdminSocialMediaScreen = () => {
  const { showToast } = useToast();

  // Data States
  const [banners, setBanners] = useState([]);
  const [gyms, setGyms] = useState([]);
  const [stats, setStats] = useState({
    totalBanners: 0,
    activeBanners: 0,
    expiredBanners: 0,
    totalGymsReached: 0
  });

  // UI States
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('all'); // 'all' | 'active' | 'expired'
  const [searchQuery, setSearchQuery] = useState('');

  // Preview, Renew & Delete Confirmation Modals
  const [previewBanner, setPreviewBanner] = useState(null);
  const [bannerToRenew, setBannerToRenew] = useState(null);
  const [isRenewing, setIsRenewing] = useState(false);
  const [bannerToDelete, setBannerToDelete] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Helper to safely extract gym list from any response format
  const extractGymsFromResponse = (res) => {
    if (!res) return [];
    if (Array.isArray(res)) return res;
    if (Array.isArray(res.data)) return res.data;
    if (Array.isArray(res.gyms)) return res.gyms;
    if (Array.isArray(res.data?.gyms)) return res.data.gyms;
    if (Array.isArray(res.data?.data)) return res.data.data;
    return [];
  };

  // Fetch Gyms for upload multi-select (reusing the working Gym Management API logic)
  const fetchGyms = useCallback(async () => {
    try {
      // 1. Primary: Use the tested, production-working Gym Management endpoint /admin/gyms
      let list = [];
      try {
        const response = await apiClient.get('/admin/gyms');
        list = extractGymsFromResponse(response);
      } catch (err) {
        console.warn('Could not fetch from /admin/gyms, attempting fallback /admin/social-media/gyms:', err.message);
      }

      // 2. Fallback: If /admin/gyms was empty or failed, try /admin/social-media/gyms
      if (!list || list.length === 0) {
        try {
          const fallbackRes = await apiClient.get('/admin/social-media/gyms');
          list = extractGymsFromResponse(fallbackRes);
        } catch (fbErr) {
          console.warn('Fallback /admin/social-media/gyms also failed:', fbErr.message);
        }
      }

      if (Array.isArray(list) && list.length > 0) {
        const normalized = list
          .map((g) => ({
            id: g.id || g.gym_id || g._id,
            name: g.name || g.gym_name || 'Unnamed Gym',
            slug: g.slug || '',
            city: g.city || '',
            state: g.state || '',
            status: g.status || 'active',
            logoUrl: g.logoUrl || g.logo_url || null
          }))
          .filter((g) => Boolean(g.id && g.name));

        setGyms(normalized);
      }
    } catch (err) {
      console.error('Failed to fetch gyms for assignment:', err);
    }
  }, []);

  // Fetch Banners and stats
  const fetchBanners = useCallback(async () => {
    try {
      setIsLoading(true);
      const response = await apiClient.get('/admin/social-media/banners');
      const data = response.data?.data || response.data || response;

      if (data) {
        setBanners(data.banners || []);
        if (data.stats) {
          setStats(data.stats);
        }
      }
    } catch (err) {
      console.warn('Could not load banners from backend:', err.message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchBanners();
    fetchGyms();
  }, [fetchBanners, fetchGyms]);

  // Ensure fresh gyms are loaded when the upload modal opens
  useEffect(() => {
    if (isUploadModalOpen && gyms.length === 0) {
      fetchGyms();
    }
  }, [isUploadModalOpen, gyms.length, fetchGyms]);

  // Handle Banner Upload Submission
  const handleUploadSubmit = async (formData, onSuccess) => {
    try {
      setIsSubmitting(true);
      const response = await apiClient.post('/admin/social-media/banners', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });

      const message = response.message || response.data?.message || 'Banner uploaded and distributed successfully!';
      showToast(message, 'success');

      if (typeof onSuccess === 'function') {
        onSuccess();
      }

      // Refresh banners list
      await fetchBanners();
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'Failed to upload promotional banner';
      showToast(msg, 'danger');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Campaign Renewal
  const handleRenewConfirm = async () => {
    if (!bannerToRenew || isRenewing) return;

    try {
      setIsRenewing(true);
      const response = await apiClient.post(`/admin/social-media/banners/${bannerToRenew.id}/renew`);
      const message =
        response.message ||
        response.data?.message ||
        `Campaign "${bannerToRenew.title}" renewed for another 7 days!`;
      showToast(message, 'success');

      setBannerToRenew(null);
      await fetchBanners();
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'Failed to renew campaign';
      showToast(msg, 'danger');
    } finally {
      setIsRenewing(false);
    }
  };

  // Handle Banner Deletion
  const handleDeleteConfirm = async () => {
    if (!bannerToDelete) return;

    try {
      setIsDeleting(true);
      const response = await apiClient.delete(`/admin/social-media/banners/${bannerToDelete.id}`);
      const message = response.message || response.data?.message || 'Banner removed successfully';
      showToast(message, 'success');

      setBannerToDelete(null);
      await fetchBanners();
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'Failed to delete banner';
      showToast(msg, 'danger');
    } finally {
      setIsDeleting(false);
    }
  };

  // Filtered Banners based on tab and search
  const filteredBanners = useMemo(() => {
    return banners.filter((b) => {
      // Tab filter
      if (activeTab === 'active' && b.status !== 'active') return false;
      if (activeTab === 'expired' && b.status !== 'expired') return false;

      // Search query
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim();
        const titleMatch = (b.title || '').toLowerCase().includes(query);
        const descMatch = (b.description || '').toLowerCase().includes(query);
        const gymMatch = Array.isArray(b.assignedGyms) && b.assignedGyms.some((g) =>
          (g.name || '').toLowerCase().includes(query) || (g.city || '').toLowerCase().includes(query)
        );
        return titleMatch || descMatch || gymMatch;
      }

      return true;
    });
  }, [banners, activeTab, searchQuery]);

  return (
    <div className="admin-sm-container">
      {/* 1. Page Header */}
      <div className="admin-sm-header">
        <div className="admin-sm-header-left">
          <h1>
            <Share2 size={26} color="var(--brand-primary, #FF6B00)" />
            Social Media Banner Management
          </h1>
          <p>
            Upload and distribute marketing & promotional creatives to member gyms across the LeopardxGyms network with automatic expiration.
          </p>
        </div>

        <div className="admin-sm-header-right">
          <Button
            variant="primary"
            onClick={() => setIsUploadModalOpen(true)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
          >
            <Plus size={18} />
            <span>Upload Banner</span>
          </Button>
        </div>
      </div>

      {/* 2. Key Performance Indicators (4 KPI Cards) */}
      <div className="admin-sm-stats-grid">
        <StatCard
          title="Total Banners"
          value={stats.totalBanners}
          subtitle="All-time created campaigns"
          icon={Layers}
        />
        <StatCard
          title="Active Banners"
          value={stats.activeBanners}
          subtitle="Live & downloadable by gyms"
          icon={CheckCircle2}
        />
        <StatCard
          title="Expired Banners"
          value={stats.expiredBanners}
          subtitle="Past duration limit (blocked)"
          icon={Clock}
        />
        <StatCard
          title="Total Gyms Reached"
          value={stats.totalGymsReached}
          subtitle="Gyms with active/past banners"
          icon={Building2}
        />
      </div>

      {/* 3. Toolbar: Search & Tab Filtering */}
      <div className="admin-sm-toolbar">
        <div className="admin-sm-tabs">
          <button
            type="button"
            className={`admin-sm-tab-btn ${activeTab === 'all' ? 'active' : ''}`}
            onClick={() => setActiveTab('all')}
          >
            <span>All Campaigns</span>
            <span style={{ opacity: 0.75, fontSize: '0.8rem' }}>({banners.length})</span>
          </button>
          <button
            type="button"
            className={`admin-sm-tab-btn ${activeTab === 'active' ? 'active' : ''}`}
            onClick={() => setActiveTab('active')}
          >
            <span>Active</span>
            <span style={{ opacity: 0.75, fontSize: '0.8rem' }}>
              ({banners.filter((b) => b.status === 'active').length})
            </span>
          </button>
          <button
            type="button"
            className={`admin-sm-tab-btn ${activeTab === 'expired' ? 'active' : ''}`}
            onClick={() => setActiveTab('expired')}
          >
            <span>Expired</span>
            <span style={{ opacity: 0.75, fontSize: '0.8rem' }}>
              ({banners.filter((b) => b.status === 'expired').length})
            </span>
          </button>
        </div>

        <div className="admin-sm-search-box">
          <Search size={16} className="admin-sm-search-icon" />
          <input
            type="text"
            className="admin-sm-search-input"
            placeholder="Search by title, gym, or description..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      </div>

      {/* 4. Banners Grid Content */}
      {isLoading ? (
        <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--text-secondary)' }}>
          <div className="admin-sm-empty-icon" style={{ animation: 'spin 1.5s linear infinite' }}>
            <Clock size={28} />
          </div>
          <p style={{ marginTop: 12 }}>Loading promotional banners...</p>
        </div>
      ) : filteredBanners.length === 0 ? (
        <div className="admin-sm-empty">
          <div className="admin-sm-empty-icon">
            <ImageIcon size={30} />
          </div>
          <h3>No Promotional Banners Found</h3>
          <p>
            {searchQuery
              ? `No campaigns match your search "${searchQuery}". Try a different keyword.`
              : activeTab !== 'all'
              ? `There are currently no ${activeTab} banners in the system.`
              : 'Start by uploading your first promotional banner to distribute to gym partners.'}
          </p>
          {!searchQuery && activeTab === 'all' && (
            <Button variant="primary" onClick={() => setIsUploadModalOpen(true)}>
              <Plus size={16} style={{ marginRight: 6 }} />
              Upload First Banner
            </Button>
          )}
        </div>
      ) : (
        <div className="admin-sm-grid">
          {filteredBanners.map((banner) => {
            const isExpired = banner.status === 'expired';
            const remaining = banner.remainingDays ?? 0;
            const assignedList = banner.assignedGyms || [];

            return (
              <div key={banner.id} className={`admin-sm-card ${isExpired ? 'expired' : ''}`}>
                {/* Media Container with Badges */}
                <div
                  className="admin-sm-card-media"
                  onClick={() => setPreviewBanner(banner)}
                  title="Click to preview full-resolution banner"
                >
                  <img
                    src={banner.imageUrl}
                    alt={banner.title}
                    className="admin-sm-card-img"
                    loading="lazy"
                  />
                  <div className="admin-sm-badge-overlay">
                    <Badge status={banner.status}>
                      {banner.status === 'active' ? 'Active' : 'Expired'}
                    </Badge>
                  </div>

                  <div className={`admin-sm-expiry-chip ${remaining <= 1 && !isExpired ? 'warning' : ''}`}>
                    <Clock size={12} />
                    <span>
                      {isExpired
                        ? 'Expired'
                        : remaining === 1
                        ? '1 day remaining'
                        : `${remaining} days left`}
                    </span>
                  </div>

                  <div className="admin-sm-zoom-hint" title="Full Preview">
                    <Eye size={14} />
                  </div>
                </div>

                {/* Card Body */}
                <div className="admin-sm-card-body">
                  <h3 className="admin-sm-card-title">{banner.title}</h3>
                  {banner.description && (
                    <p className="admin-sm-card-desc">{banner.description}</p>
                  )}

                  {/* Assigned Gyms Section */}
                  <div className="admin-sm-assigned-gyms">
                    <div className="admin-sm-assigned-label">
                      <Building2 size={13} />
                      <span>
                        Target Gyms ({banner.isAllGyms ? 'All Gyms' : assignedList.length})
                      </span>
                    </div>

                    <div className="admin-sm-assigned-tags">
                      {banner.isAllGyms ? (
                        <span className="admin-sm-gym-tag all-tag">
                          ★ All Gyms ({gyms.length || assignedList.length})
                        </span>
                      ) : (
                        <>
                          {assignedList.slice(0, 3).map((gym) => (
                            <span key={gym.id || gym.slug} className="admin-sm-gym-tag" title={gym.name}>
                              {gym.name}
                            </span>
                          ))}
                          {assignedList.length > 3 && (
                            <span className="admin-sm-gym-tag more-tag">
                              +{assignedList.length - 3} more
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Card Footer */}
                <div className="admin-sm-card-footer">
                  <span className="admin-sm-card-date">
                    {banner.lastRenewedAt
                      ? `Renewed ${new Date(banner.lastRenewedAt).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric'
                        })}`
                      : banner.createdAt
                      ? `Added ${new Date(banner.createdAt).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric'
                        })}`
                      : ''}
                  </span>

                  <div className="admin-sm-card-actions">
                    {isExpired && (
                      <button
                        type="button"
                        className="btn-card-action renew"
                        onClick={() => setBannerToRenew(banner)}
                        title="Renew Campaign for 7 Days"
                        aria-label="Renew Campaign"
                      >
                        <RefreshCw size={14} />
                        <span>Renew</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn-card-action"
                      onClick={() => setPreviewBanner(banner)}
                      title="View High-Resolution Banner"
                      aria-label="Preview Banner"
                    >
                      <Eye size={16} />
                    </button>
                    <button
                      type="button"
                      className="btn-card-action delete"
                      onClick={() => setBannerToDelete(banner)}
                      title="Delete Banner & Revoke Access"
                      aria-label="Delete Banner"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 5. Upload Banner Modal */}
      <UploadBannerModal
        isOpen={isUploadModalOpen}
        onClose={() => setIsUploadModalOpen(false)}
        onSubmit={handleUploadSubmit}
        isSubmitting={isSubmitting}
        gyms={gyms}
      />

      {/* 6. High-Resolution Preview Modal */}
      {previewBanner && (
        <Modal
          isOpen={Boolean(previewBanner)}
          onClose={() => setPreviewBanner(null)}
          title={previewBanner.title}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div
              style={{
                background: '#0B111E',
                borderRadius: 12,
                overflow: 'hidden',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                maxHeight: '70vh'
              }}
            >
              <img
                src={previewBanner.imageUrl}
                alt={previewBanner.title}
                style={{
                  maxWidth: '100%',
                  maxHeight: '70vh',
                  objectFit: 'contain'
                }}
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Badge status={previewBanner.status}>
                  {previewBanner.status === 'active' ? 'Active' : 'Expired'}
                </Badge>
                <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                  Expires: {new Date(previewBanner.expiresAt).toLocaleDateString('en-US', {
                    month: 'long',
                    day: 'numeric',
                    year: 'numeric'
                  })}
                </span>
                {previewBanner.lastRenewedAt && (
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-muted, #94A3B8)' }}>
                    (Renewed {previewBanner.renewalCount || 1}x • Last: {new Date(previewBanner.lastRenewedAt).toLocaleDateString('en-US', {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric'
                    })})
                  </span>
                )}
              </div>

              <a
                href={previewBanner.imageUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  color: 'var(--brand-primary, #FF6B00)',
                  textDecoration: 'none'
                }}
              >
                <span>Open original asset</span>
                <ExternalLink size={14} />
              </a>
            </div>

            {previewBanner.description && (
              <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.5 }}>
                {previewBanner.description}
              </p>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
              <Button variant="secondary" onClick={() => setPreviewBanner(null)}>
                Close Preview
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* 7. Confirm Renew Campaign Modal */}
      {bannerToRenew && (
        <Modal
          isOpen={Boolean(bannerToRenew)}
          onClose={() => !isRenewing && setBannerToRenew(null)}
          title="Renew Campaign"
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
              <div
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: '50%',
                  background: 'var(--brand-primary-soft, #FFF3E8)',
                  color: 'var(--brand-primary, #FF6B00)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}
              >
                <RefreshCw size={20} />
              </div>
              <div>
                <h4 style={{ margin: '0 0 6px', fontSize: '1.05rem', color: 'var(--navy-primary, #101828)' }}>
                  Are you sure you want to renew this campaign for another 7 days?
                </h4>
                <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                  Campaign <strong>"{bannerToRenew.title}"</strong> will reuse its existing banner creative and gym assignments, reset its start date to today, and remain Active for the next 7 days.
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 12 }}>
              <Button
                variant="secondary"
                disabled={isRenewing}
                onClick={() => setBannerToRenew(null)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                disabled={isRenewing}
                onClick={handleRenewConfirm}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <RefreshCw size={15} />
                <span>{isRenewing ? 'Renewing...' : 'Renew Campaign'}</span>
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* 8. Confirm Delete Modal */}
      {bannerToDelete && (
        <Modal
          isOpen={Boolean(bannerToDelete)}
          onClose={() => !isDeleting && setBannerToDelete(null)}
          title="Delete Promotional Banner"
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
              <div
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: '50%',
                  background: 'rgba(220, 38, 38, 0.1)',
                  color: 'var(--color-danger, #DC2626)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}
              >
                <AlertCircle size={22} />
              </div>
              <div>
                <h4 style={{ margin: '0 0 6px', fontSize: '1.05rem', color: 'var(--navy-primary, #101828)' }}>
                  Are you sure you want to delete "{bannerToDelete.title}"?
                </h4>
                <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                  This will permanently remove the promotional banner from Cloudinary and revoke it from all assigned gym dashboards immediately.
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 12 }}>
              <Button
                variant="secondary"
                disabled={isDeleting}
                onClick={() => setBannerToDelete(null)}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                disabled={isDeleting}
                onClick={handleDeleteConfirm}
                style={{
                  background: 'var(--color-danger, #DC2626)',
                  color: '#FFFFFF',
                  borderColor: 'var(--color-danger, #DC2626)'
                }}
              >
                {isDeleting ? 'Deleting...' : 'Delete Campaign'}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};

export default AdminSocialMediaScreen;
