import React, { useState, useEffect } from 'react';
import { Outlet, NavLink, useNavigate } from 'react-router-dom';
import { User, CalendarCheck, Receipt, LogOut, Dumbbell, Menu, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ThemeToggle } from '../../shared/components/ThemeToggle/ThemeToggle';

export const MemberLayout = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (isMobileMenuOpen) {
      document.body.style.overflow = 'hidden';
      const onEsc = (e) => {
        if (e.key === 'Escape') setIsMobileMenuOpen(false);
      };
      window.addEventListener('keydown', onEsc);
      return () => {
        document.body.style.overflow = '';
        window.removeEventListener('keydown', onEsc);
      };
    }
    document.body.style.overflow = '';
  }, [isMobileMenuOpen]);

  const handleLogout = () => {
    logout();
    navigate('/member/login');
  };

  const navLinks = [
    { to: '/member/dashboard', label: 'My Membership', icon: User },
    { to: '/member/attendance', label: 'Attendance', icon: CalendarCheck },
    { to: '/member/payments', label: 'Receipts & Payments', icon: Receipt },
    { to: '/member/profile', label: 'Profile', icon: User }
  ];

  return (
    <div className="member-layout-wrapper">
      <header className="member-header">
        <div className="member-brand-group">
          <Dumbbell size={22} color="var(--brand-primary)" style={{ flexShrink: 0 }} />
          <span className="member-brand-title">
            LEOPARDX<span style={{ color: 'var(--brand-primary)' }}>GYMS</span> <span className="member-brand-role">MEMBER</span>
          </span>
        </div>

        <nav className="member-nav-links">
          {navLinks.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            >
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="member-header-actions">
          <ThemeToggle showLabel={false} />
          <button onClick={handleLogout} className="btn btn-secondary btn-sm member-desktop-logout">
            <LogOut size={16} />
            <span>Exit</span>
          </button>
          <button
            type="button"
            className="owner-hamburger-btn member-hamburger-btn"
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            aria-label={isMobileMenuOpen ? 'Close menu' : 'Open menu'}
          >
            {isMobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </header>

      {isMobileMenuOpen && (
        <>
          <div
            className="owner-drawer-backdrop"
            onClick={() => setIsMobileMenuOpen(false)}
            aria-label="Close navigation overlay"
          />
          <aside className="owner-mobile-drawer" role="dialog" aria-modal="true">
            <div className="owner-drawer-header">
              <div className="owner-drawer-brand">
                <div className="owner-gym-icon-badge-sm">
                  <Dumbbell size={18} />
                </div>
                <span className="owner-drawer-title">{user?.fullName || 'Member Portal'}</span>
              </div>
              <button
                type="button"
                className="owner-drawer-close-btn"
                onClick={() => setIsMobileMenuOpen(false)}
                aria-label="Close drawer"
              >
                <X size={20} />
              </button>
            </div>

            <nav className="owner-drawer-nav">
              {navLinks.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setIsMobileMenuOpen(false)}
                    className={({ isActive }) => `owner-drawer-link ${isActive ? 'active' : ''}`}
                  >
                    <Icon size={19} />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>

            <div className="owner-drawer-footer">
              <div className="owner-drawer-theme-row">
                <span className="owner-drawer-theme-label">Appearance</span>
                <ThemeToggle />
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="owner-drawer-logout-btn"
              >
                <LogOut size={18} />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </>
      )}

      <main className="member-content">
        <Outlet />
      </main>
    </div>
  );
};

export default MemberLayout;
