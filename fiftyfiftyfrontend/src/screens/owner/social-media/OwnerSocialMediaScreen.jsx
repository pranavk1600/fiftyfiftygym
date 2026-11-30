import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Share2,
  Download,
  Eye,
  Clock,
  Calendar,
  Search,
  Sparkles,
  Lock,
  Megaphone,
  CheckCircle2,
  AlertCircle,
  Image as ImageIcon
} from 'lucide-react';
import { Badge } from '../../../shared/components/Badge/Badge';
import { Button } from '../../../shared/components/Button/Button';
import { useToast } from '../../../context/ToastContext';
import { apiClient } from '../../../shared/services/apiClient';
import { BannerPreviewModal } from './components/BannerPreviewModal';
import '../../../styles/screens/owner/ownerSocialMedia.css';

export const OwnerSocialMediaScreen = () => {
  const { showToast } = useToast();

  // Data State
  const [banners, setBanners] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  // Filter & Search State
  const [activeTab, setActiveTab] = useState('all'); // 'all' | 'active' | 'expired'
  const [searchQuery, setSearchQuery] = useState('');

  // Preview & Download State
  const [previewBanner, setPreviewBanner] = useState(null);
  const [downloadingBannerId, setDownloadingBannerId] = useState(null);

  // Fetch Assigned Banners for authenticated Gym Owner
  const fetchAssignedBanners = useCallback(async () => {
    try {
      setIsLoading(true);
      const response = await apiClient.get('/owner/social-media/banners');
      const data = response.data?.data || response.data || response;
      if (Array.isArray(data)) {
        setBanners(data);
      }
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'Failed to fetch assigned banners';
      showToast(msg, 'danger');
    } finally {
      setIsLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchAssignedBanners();
  }, [fetchAssignedBanners]);

  // Handle Secure Banner Download
  const handleDownload = async (banner) => {
    if (!banner || banner.status === 'expired') {
      showToast('This promotional banner has expired and is no longer available for download.', 'warning');
      return;
    }

    try {
      setDownloadingBannerId(banner.id);

      // Download file stream via API with responseType 'blob'
      const response = await apiClient.get(`/owner/social-media/banners/${banner.id}/download`, {
        responseType: 'blob'
      });

      // Handle binary blob
      const blob = response instanceof Blob ? response : new Blob([response]);

      // If the backend returned an error JSON inside the blob
      if (blob.type === 'application/json') {
        const text = await blob.text();
        const json = JSON.parse(text);
        throw new Error(json.message || 'Download failed');
      }

      // Generate download file name
      const safeTitle = (banner.title || 'banner')
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '_')
        .slice(0, 50);

      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = `${safeTitle}.jpg`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(downloadUrl);

      showToast(`Downloaded "${banner.title}" in high resolution!`, 'success');
    } catch (err) {
      console.error('Download error:', err);
      let errorMsg = 'Failed to download promotional banner';
      if (err.response?.status === 403) {
        errorMsg = 'This promotional banner has expired and is no longer available for download.';
      } else if (err.message) {
        errorMsg = err.message;
      }
      showToast(errorMsg, 'danger');
    } finally {
      setDownloadingBannerId(null);
    }
  };

  // Filtered banners based on tab and search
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
        return titleMatch || descMatch;
      }

      return true;
    });
  }, [banners, activeTab, searchQuery]);

  return (
    <div className="owner-sm-container">
      {/* 1. Page Header */}
      <div className="owner-sm-header">
        <div className="owner-sm-header-left">
          <h1>
            <Share2 size={26} color="var(--brand-primary, #FF6B00)" />
            Social Media Marketing Hub
          </h1>
          <p>
            Official promotional graphics, festival greetings, and membership marketing creatives provided for your gym by LeopardxGyms.
          </p>
        </div>
      </div>

      {/* 2. Announcement Banner */}
      <div className="owner-sm-notice-banner">
        <div className="owner-sm-notice-content">
          <div className="owner-sm-notice-icon">
            <Megaphone size={22} />
          </div>
          <div className="owner-sm-notice-text">
            <h4>Ready-to-Post Fitness Marketing Creatives</h4>
            <p>
              Download high-resolution banners to share directly on your gym's Instagram feed, WhatsApp status, and Facebook page. Each banner is active for a limited time—download before expiration!
            </p>
          </div>
        </div>
      </div>

      {/* 3. Toolbar: Search & Tab Filtering */}
      <div className="owner-sm-toolbar">
        <div className="owner-sm-tabs">
          <button
            type="button"
            className={`owner-sm-tab-btn ${activeTab === 'all' ? 'active' : ''}`}
            onClick={() => setActiveTab('all')}
          >
            <span>All Banners</span>
            <span style={{ opacity: 0.75, fontSize: '0.8rem' }}>({banners.length})</span>
          </button>
          <button
            type="button"
            className={`owner-sm-tab-btn ${activeTab === 'active' ? 'active' : ''}`}
            onClick={() => setActiveTab('active')}
          >
            <span>Active</span>
            <span style={{ opacity: 0.75, fontSize: '0.8rem' }}>
              ({banners.filter((b) => b.status === 'active').length})
            </span>
          </button>
          <button
            type="button"
            className={`owner-sm-tab-btn ${activeTab === 'expired' ? 'active' : ''}`}
            onClick={() => setActiveTab('expired')}
          >
            <span>Expired</span>
            <span style={{ opacity: 0.75, fontSize: '0.8rem' }}>
              ({banners.filter((b) => b.status === 'expired').length})
            </span>
          </button>
        </div>

        <div className="owner-sm-search-box">
          <Search size={16} className="owner-sm-search-icon" />
          <input
            type="text"
            className="owner-sm-search-input"
            placeholder="Search banners by title or description..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      </div>

      {/* 4. Banners Grid Content */}
      {isLoading ? (
        <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--text-secondary)' }}>
          <div className="owner-sm-empty-icon" style={{ animation: 'spin 1.5s linear infinite' }}>
            <Clock size={28} />
          </div>
          <p style={{ marginTop: 12 }}>Loading your gym's marketing banners...</p>
        </div>
      ) : filteredBanners.length === 0 ? (
        <div className="owner-sm-empty">
          <div className="owner-sm-empty-icon">
            <ImageIcon size={32} />
          </div>
          <h3>No Promotional Banners Available</h3>
          <p>
            {searchQuery
              ? `No campaigns match your search "${searchQuery}".`
              : activeTab !== 'all'
              ? `You currently have no ${activeTab} banners.`
              : 'New marketing banners uploaded by Super Admin will appear here automatically.'}
          </p>
        </div>
      ) : (
        <div className="owner-sm-grid">
          {filteredBanners.map((banner) => {
            const isExpired = banner.status === 'expired';
            const remaining = banner.remainingDays ?? 0;
            const isDownloading = downloadingBannerId === banner.id;

            const formattedExpiry = banner.expiresAt
              ? new Date(banner.expiresAt).toLocaleDateString('en-US', {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric'
                })
              : '';

            const formattedReceived = banner.receivedAt || banner.createdAt
              ? new Date(banner.receivedAt || banner.createdAt).toLocaleDateString('en-US', {
                  month: 'short',
                  day: 'numeric'
                })
              : '';

            return (
              <div key={banner.id} className={`owner-sm-card ${isExpired ? 'expired' : ''}`}>
                {/* Media Container with Badges */}
                <div
                  className="owner-sm-card-media"
                  onClick={() => setPreviewBanner(banner)}
                  title="Click to preview full-resolution banner"
                >
                  <img
                    src={banner.imageUrl}
                    alt={banner.title}
                    className="owner-sm-card-img"
                    loading="lazy"
                  />

                  <div className="owner-sm-badge-overlay">
                    <Badge status={banner.status}>
                      {isExpired ? 'Expired' : 'Active'}
                    </Badge>
                  </div>

                  <div className={`owner-sm-expiry-chip ${remaining <= 1 && !isExpired ? 'warning' : ''}`}>
                    <Clock size={12} />
                    <span>
                      {isExpired
                        ? 'Expired'
                        : remaining === 1
                        ? '1 day remaining'
                        : `${remaining} days left`}
                    </span>
                  </div>

                  <div className="owner-sm-zoom-hint" title="Full Preview">
                    <Eye size={14} />
                  </div>
                </div>

                {/* Card Body */}
                <div className="owner-sm-card-body">
                  <h3 className="owner-sm-card-title">{banner.title}</h3>
                  {banner.description && (
                    <p className="owner-sm-card-desc">{banner.description}</p>
                  )}

                  {/* Dates Metadata */}
                  <div className="owner-sm-card-meta">
                    <div className="owner-sm-meta-row">
                      <span>Received:</span>
                      <span className="val">{formattedReceived || 'Recently'}</span>
                    </div>
                    <div className="owner-sm-meta-row">
                      <span>Expires:</span>
                      <span className="val">{formattedExpiry || 'N/A'}</span>
                    </div>
                  </div>
                </div>

                {/* Card Action Controls */}
                <div className="owner-sm-card-footer">
                  {isExpired ? (
                    <button
                      type="button"
                      className="owner-sm-download-btn"
                      disabled
                      title="This promotional banner has expired and download is locked."
                    >
                      <Lock size={15} />
                      <span>Expired</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="owner-sm-download-btn"
                      disabled={isDownloading}
                      onClick={() => handleDownload(banner)}
                      title="Download high-resolution graphic"
                    >
                      <Download size={15} />
                      <span>{isDownloading ? 'Downloading...' : 'Download'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    className="owner-sm-preview-btn"
                    onClick={() => setPreviewBanner(banner)}
                    title="Preview banner"
                    aria-label="Preview"
                  >
                    <Eye size={16} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 5. Banner High-Resolution Preview Modal */}
      <BannerPreviewModal
        isOpen={Boolean(previewBanner)}
        onClose={() => setPreviewBanner(null)}
        banner={previewBanner}
        onDownload={handleDownload}
        isDownloading={previewBanner ? downloadingBannerId === previewBanner.id : false}
      />
    </div>
  );
};

export default OwnerSocialMediaScreen;
