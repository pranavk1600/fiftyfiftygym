import React, { useState, useEffect } from 'react';
import { Input } from '../../../shared/components/Input/Input';
import { Button } from '../../../shared/components/Button/Button';
import { useAuth } from '../../../context/AuthContext';
import { useToast } from '../../../context/ToastContext';
import { apiClient } from '../../../shared/services/apiClient';

export const MemberProfileScreen = () => {
  const { user, token, login } = useAuth();
  const { showToast } = useToast();

  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [email, setEmail] = useState(user?.email || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isSavingPassword, setIsSavingPassword] = useState(false);

  useEffect(() => {
    let isMounted = true;
    const loadProfile = async () => {
      try {
        const res = await apiClient.get('/members/me/profile');
        const data = res.data?.data || res.data;
        if (isMounted && data) {
          if (data.name) setFullName(data.name);
          if (data.phone) setPhone(data.phone);
          if (data.email) setEmail(data.email);
        }
      } catch (_e) {}
    };
    loadProfile();
    return () => {
      isMounted = false;
    };
  }, []);

  const handleUpdateProfile = async (e) => {
    e.preventDefault();
    if (!fullName.trim()) {
      showToast('Full name is required', 'warning');
      return;
    }
    setIsSavingProfile(true);
    try {
      const res = await apiClient.put('/members/me/profile', {
        fullName: fullName.trim(),
        phone: phone.trim(),
        email: email.trim()
      });
      const updated = res.data?.data || res.data || {};
      if (user && token) {
        login(
          {
            ...user,
            fullName: updated.fullName || fullName.trim(),
            phone: updated.phone || phone.trim(),
            email: updated.email || email.trim()
          },
          token
        );
      }
      showToast('Profile information successfully updated', 'success');
    } catch (err) {
      showToast(err.response?.data?.message || err.message || 'Failed to update profile', 'danger');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (!currentPassword || !newPassword) {
      showToast('Please provide current and new password', 'warning');
      return;
    }
    if (newPassword.length < 6) {
      showToast('New password must be at least 6 characters long', 'warning');
      return;
    }
    setIsSavingPassword(true);
    try {
      await apiClient.post('/members/me/change-password', {
        currentPassword,
        newPassword
      });
      showToast('Password successfully changed!', 'success');
      setCurrentPassword('');
      setNewPassword('');
    } catch (err) {
      showToast(err.response?.data?.message || err.message || 'Failed to update password', 'danger');
    } finally {
      setIsSavingPassword(false);
    }
  };

  return (
    <div className="animate-fade-in" style={{ maxWidth: 680 }}>
      <div style={{ marginBottom: 28 }}>
        <h1 style={{ fontSize: 'clamp(1.45rem, 3vw, 1.85rem)', marginBottom: 4, color: 'var(--text-primary)' }}>Account Settings</h1>
        <p style={{ color: 'var(--text-secondary)' }}>Manage your personal details, emergency contact, and password security</p>
      </div>

      {/* Personal Info Card */}
      <div style={{
        background: 'var(--bg-surface)',
        padding: '24px 20px',
        borderRadius: 'var(--radius-lg)',
        border: '1px solid var(--border-subtle)',
        boxShadow: 'var(--shadow-sm)',
        marginBottom: 24
      }}>
        <h2 style={{ fontSize: '1.2rem', marginBottom: 20, color: 'var(--text-primary)' }}>Personal Information</h2>
        <form onSubmit={handleUpdateProfile}>
          <Input
            label="Full Name"
            name="fullName"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
          />
          <Input
            label="Phone Number"
            name="phone"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            required
          />
          <Input
            label="Email Address"
            name="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Button type="submit" disabled={isSavingProfile}>
            {isSavingProfile ? 'Saving...' : 'Save Profile Changes'}
          </Button>
        </form>
      </div>

      {/* Password Change Card */}
      <div style={{
        background: 'var(--bg-surface)',
        padding: '24px 20px',
        borderRadius: 'var(--radius-lg)',
        border: '1px solid var(--border-subtle)',
        boxShadow: 'var(--shadow-sm)'
      }}>
        <h2 style={{ fontSize: '1.2rem', marginBottom: 20, color: 'var(--text-primary)' }}>Security & Password</h2>
        <form onSubmit={handleChangePassword}>
          <Input
            label="Current Password"
            name="currentPassword"
            type="password"
            placeholder="••••••••"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            showPasswordToggle
          />
          <Input
            label="New Password"
            name="newPassword"
            type="password"
            placeholder="••••••••"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            showPasswordToggle
          />
          <Button type="submit" variant="secondary" disabled={isSavingPassword}>
            {isSavingPassword ? 'Updating...' : 'Update Password'}
          </Button>
        </form>
      </div>
    </div>
  );
};

export default MemberProfileScreen;
