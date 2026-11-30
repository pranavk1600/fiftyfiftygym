import React, { useState, useEffect, useRef } from 'react';
import {
  UploadCloud,
  Check,
  X,
  Search,
  Building2,
  Calendar,
  AlertCircle,
  Clock,
  Sparkles
} from 'lucide-react';
import { Modal } from '../../../../shared/components/Modal/Modal';
import { Button } from '../../../../shared/components/Button/Button';

export const UploadBannerModal = ({
  isOpen,
  onClose,
  onSubmit,
  isSubmitting,
  gyms = []
}) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [durationDays, setDurationDays] = useState(7);
  const [selectedGymIds, setSelectedGymIds] = useState([]);
  const [isAllGymsSelected, setIsAllGymsSelected] = useState(false);
  const [gymSearch, setGymSearch] = useState('');

  const [selectedFile, setSelectedFile] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [fileError, setFileError] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef(null);

  // Initialize with All Gyms selected by default for convenient distribution
  useEffect(() => {
    if (isOpen && gyms.length > 0) {
      setIsAllGymsSelected(true);
      setSelectedGymIds(gyms.map((g) => g.id));
    }
  }, [isOpen, gyms]);

  // Reset form when modal closes
  const handleReset = () => {
    setTitle('');
    setDescription('');
    setDurationDays(7);
    setSelectedGymIds(gyms.map((g) => g.id));
    setIsAllGymsSelected(true);
    setGymSearch('');
    setSelectedFile(null);
    setImagePreview(null);
    setFileError('');
  };

  const handleClose = () => {
    if (!isSubmitting) {
      handleReset();
      onClose();
    }
  };

  // Gym Selection Handlers
  const handleToggleAllGyms = () => {
    if (isAllGymsSelected) {
      setIsAllGymsSelected(false);
      setSelectedGymIds([]);
    } else {
      setIsAllGymsSelected(true);
      setSelectedGymIds(gyms.map((g) => g.id));
    }
  };

  const handleToggleGym = (gymId) => {
    if (selectedGymIds.includes(gymId)) {
      const updated = selectedGymIds.filter((id) => id !== gymId);
      setSelectedGymIds(updated);
      setIsAllGymsSelected(false);
    } else {
      const updated = [...selectedGymIds, gymId];
      setSelectedGymIds(updated);
      if (updated.length === gyms.length) {
        setIsAllGymsSelected(true);
      }
    }
  };

  const handleRemoveChip = (gymId) => {
    const updated = selectedGymIds.filter((id) => id !== gymId);
    setSelectedGymIds(updated);
    setIsAllGymsSelected(false);
  };

  // File Validation and Handling
  const validateAndSetFile = (file) => {
    if (!file) return;

    const validTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
    if (!validTypes.includes(file.type.toLowerCase())) {
      setFileError('Invalid image format. Only PNG, JPG, and JPEG images are supported.');
      setSelectedFile(null);
      setImagePreview(null);
      return;
    }

    const MAX_SIZE = 10 * 1024 * 1024; // 10 MB
    if (file.size > MAX_SIZE) {
      setFileError('File exceeds 10 MB limit. Please select an image under 10 MB.');
      setSelectedFile(null);
      setImagePreview(null);
      return;
    }

    setFileError('');
    setSelectedFile(file);
    const previewUrl = URL.createObjectURL(file);
    setImagePreview(previewUrl);
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    validateAndSetFile(file);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    validateAndSetFile(file);
  };

  const handleRemoveFile = (e) => {
    e.stopPropagation();
    setSelectedFile(null);
    setImagePreview(null);
    setFileError('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // Form Submission
  const handleSubmit = (e) => {
    e.preventDefault();

    if (!title.trim()) {
      setFileError('Please enter a banner name.');
      return;
    }

    if (!selectedFile) {
      setFileError('Please select or upload a banner image file.');
      return;
    }

    if (selectedGymIds.length === 0) {
      setFileError('Please select at least one gym to distribute this banner.');
      return;
    }

    const formData = new FormData();
    formData.append('title', title.trim());
    formData.append('description', description.trim());
    formData.append('durationDays', durationDays);
    formData.append('isAllGyms', isAllGymsSelected ? 'true' : 'false');
    formData.append('gymIds', JSON.stringify(selectedGymIds));
    formData.append('banner', selectedFile);

    onSubmit(formData, () => {
      handleReset();
      onClose();
    });
  };

  // Filtered gyms based on search term
  const filteredGyms = gyms.filter((g) => {
    const term = gymSearch.toLowerCase().trim();
    if (!term) return true;
    return (
      (g.name || '').toLowerCase().includes(term) ||
      (g.city || '').toLowerCase().includes(term) ||
      (g.slug || '').toLowerCase().includes(term)
    );
  });

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Upload Social Media Banner"
      maxWidth={680}
      footer={
        <div style={{ display: 'flex', gap: 10, width: '100%', justifyContent: 'flex-end', alignItems: 'center' }}>
          <Button
            type="button"
            variant="secondary"
            onClick={handleClose}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            onClick={handleSubmit}
            disabled={isSubmitting || !title.trim() || !selectedFile || selectedGymIds.length === 0}
          >
            {isSubmitting ? 'Uploading to Cloudinary...' : 'Upload & Distribute Banner'}
          </Button>
        </div>
      }
    >
      <form onSubmit={handleSubmit} className="upload-modal-form">
        {/* Error Alert Box */}
        {fileError && (
          <div
            style={{
              padding: '10px 14px',
              borderRadius: 8,
              background: 'var(--color-danger-bg, rgba(220, 38, 38, 0.08))',
              border: '1px solid var(--color-danger-border, rgba(220, 38, 38, 0.22))',
              color: 'var(--color-danger, #DC2626)',
              fontSize: '0.825rem',
              display: 'flex',
              alignItems: 'center',
              gap: 8
            }}
          >
            <AlertCircle size={16} />
            <span>{fileError}</span>
          </div>
        )}

        {/* 1. Banner Title */}
        <div className="upload-form-group">
          <label className="upload-form-label" htmlFor="banner-title">
            <span>Banner Name <span className="req">*</span></span>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>e.g. New Year 50% Off Offer</span>
          </label>
          <input
            id="banner-title"
            type="text"
            className="upload-form-input"
            placeholder="Enter promotional banner title..."
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            disabled={isSubmitting}
            required
            autoFocus
          />
        </div>

        {/* 2. Searchable Multi-Select Gym Dropdown */}
        <div className="upload-form-group">
          <label className="upload-form-label">
            <span>Assign to Gym(s) <span className="req">*</span></span>
            <span style={{ fontSize: '0.75rem', color: 'var(--brand-primary)', fontWeight: 600 }}>
              {isAllGymsSelected ? `All ${gyms.length} Gyms Selected` : `${selectedGymIds.length} of ${gyms.length} Selected`}
            </span>
          </label>

          <div className="gym-selector-card">
            {/* Top Selector Toolbar: Select All + Search */}
            <div className="gym-selector-top">
              <label className="gym-select-all-toggle">
                <input
                  type="checkbox"
                  checked={isAllGymsSelected}
                  onChange={handleToggleAllGyms}
                  disabled={isSubmitting}
                  style={{ accentColor: 'var(--brand-primary, #FF6B00)' }}
                />
                <span>All Gyms ({gyms.length})</span>
              </label>

              <div className="gym-search-mini">
                <Search size={14} className="search-icon" />
                <input
                  type="text"
                  placeholder="Search gym by name..."
                  value={gymSearch}
                  onChange={(e) => setGymSearch(e.target.value)}
                  disabled={isSubmitting}
                />
              </div>
            </div>

            {/* Selected Chips Row (if not all gyms selected) */}
            {!isAllGymsSelected && selectedGymIds.length > 0 && (
              <div className="gym-selected-chips-row">
                {selectedGymIds.map((id) => {
                  const gym = gyms.find((g) => g.id === id);
                  return (
                    <span key={id} className="gym-selected-chip">
                      {gym?.name || id}
                      <button
                        type="button"
                        onClick={() => handleRemoveChip(id)}
                        disabled={isSubmitting}
                        aria-label={`Remove ${gym?.name || id}`}
                      >
                        <X size={12} />
                      </button>
                    </span>
                  );
                })}
              </div>
            )}

            {/* Scrollable Gym Checkbox List */}
            <div className="gym-options-list">
              {gyms.length === 0 ? (
                <div style={{ padding: '16px', textAlign: 'center', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                  Loading registered gyms from database...
                </div>
              ) : filteredGyms.length === 0 ? (
                <div style={{ padding: '12px', textAlign: 'center', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  No gyms match "{gymSearch}"
                </div>
              ) : (
                filteredGyms.map((gym) => {
                  const isChecked = selectedGymIds.includes(gym.id);
                  return (
                    <div
                      key={gym.id}
                      className={`gym-option-row ${isChecked ? 'selected' : ''}`}
                      onClick={() => !isSubmitting && handleToggleGym(gym.id)}
                    >
                      <div className="gym-option-info">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => {}}
                          style={{ accentColor: 'var(--brand-primary, #FF6B00)' }}
                        />
                        <Building2 size={16} color="var(--brand-primary)" />
                        <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{gym.name}</span>
                      </div>
                      <span className="gym-option-meta">
                        {gym.city ? `${gym.city}, ${gym.state || ''}` : 'Active Gym'}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* 3. Image Upload Dropzone & Live Preview */}
        <div className="upload-form-group">
          <label className="upload-form-label">
            <span>Banner Image Asset <span className="req">*</span></span>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>PNG, JPG, or JPEG (Max 10 MB)</span>
          </label>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/png, image/jpeg, image/jpg, image/webp"
            style={{ display: 'none' }}
            onChange={handleFileChange}
            disabled={isSubmitting}
          />

          {!imagePreview ? (
            <div
              className={`banner-dropzone ${isDragging ? 'dragging' : ''}`}
              onClick={() => fileInputRef.current?.click()}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
            >
              <div className="banner-dropzone-icon">
                <UploadCloud size={24} />
              </div>
              <h4>Click or drag banner image here</h4>
              <p>Standard social media dimensions recommended (1080x1080, 1080x1350, or 1920x1080)</p>
            </div>
          ) : (
            <div>
              <div className="banner-preview-box">
                <img src={imagePreview} alt="Banner Preview" className="banner-preview-img" />
              </div>
              <div className="banner-preview-footer">
                <span>
                  <strong>Selected:</strong> {selectedFile?.name} ({(selectedFile?.size / (1024 * 1024)).toFixed(2)} MB)
                </span>
                <button
                  type="button"
                  onClick={handleRemoveFile}
                  style={{
                    border: 'none',
                    background: 'none',
                    color: 'var(--color-danger, #DC2626)',
                    cursor: 'pointer',
                    fontSize: '0.775rem',
                    fontWeight: 600,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4
                  }}
                  disabled={isSubmitting}
                >
                  <X size={14} /> Remove / Replace
                </button>
              </div>
            </div>
          )}

          {isSubmitting && (
            <div>
              <div className="upload-progress-bar">
                <div className="upload-progress-fill" />
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 4, textAlign: 'center' }}>
                Compressing and uploading banner to Cloudinary storage...
              </div>
            </div>
          )}
        </div>

        {/* 4. Expiration Duration Selector (Default: 7 Days) */}
        <div className="upload-form-group">
          <label className="upload-form-label">
            <span>Expiration Duration</span>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
              <Clock size={12} /> Auto-expires after this duration
            </span>
          </label>
          <div className="duration-selector-row">
            {[
              { days: 3, label: '3 Days' },
              { days: 7, label: '7 Days (Default)' },
              { days: 14, label: '14 Days' },
              { days: 30, label: '30 Days' }
            ].map((opt) => (
              <button
                key={opt.days}
                type="button"
                className={`duration-btn ${durationDays === opt.days ? 'active' : ''}`}
                onClick={() => setDurationDays(opt.days)}
                disabled={isSubmitting}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* 5. Optional Description */}
        <div className="upload-form-group">
          <label className="upload-form-label" htmlFor="banner-desc">
            <span>Caption / Description (Optional)</span>
          </label>
          <textarea
            id="banner-desc"
            className="upload-form-textarea"
            placeholder="Recommended caption, promotional tags, or notes for gym admins..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={isSubmitting}
          />
        </div>
      </form>
    </Modal>
  );
};

export default UploadBannerModal;
