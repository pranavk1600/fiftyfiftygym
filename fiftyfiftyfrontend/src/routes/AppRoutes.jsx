import React, { Suspense, lazy } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import ProtectedRoute from './ProtectedRoute';
import RoleRoute from './RoleRoute';

// Eager public entry for fastest LCP
import LandingScreen from '../screens/public/LandingScreen';

// Layouts (lightweight shells)
import AuthLayout from '../layouts/AuthLayout/AuthLayout';
import AdminLayout from '../layouts/AdminLayout/AdminLayout';
import OwnerLayout from '../layouts/OwnerLayout/OwnerLayout';
import MemberLayout from '../layouts/MemberLayout/MemberLayout';

// Lazy-loaded Route Screens for optimal mobile bundle chunking
const GymPortalScreen = lazy(() => import('../screens/public/GymPortalScreen'));
const LoginScreen = lazy(() => import('../screens/auth/login/LoginScreen'));
const DynamicGymLoginScreen = lazy(() => import('../screens/auth/gym-login/DynamicGymLoginScreen'));
const GymSetupPasswordScreen = lazy(() => import('../screens/auth/gym-setup-password/GymSetupPasswordScreen'));
const GymResetPasswordScreen = lazy(() => import('../screens/auth/gym-reset-password/GymResetPasswordScreen'));
const ResetPasswordScreen = lazy(() => import('../screens/auth/reset-password/ResetPasswordScreen'));
const DynamicMemberLoginScreen = lazy(() => import('../screens/auth/member-login/DynamicMemberLoginScreen'));
const MemberSetupPasswordScreen = lazy(() => import('../screens/auth/member-setup-password/MemberSetupPasswordScreen'));
const MemberResetPasswordScreen = lazy(() => import('../screens/auth/member-reset-password/MemberResetPasswordScreen'));
const AdminDashboardScreen = lazy(() => import('../screens/admin/dashboard/AdminDashboardScreen'));
const GymManagementScreen = lazy(() => import('../screens/admin/gym-management/GymManagementScreen'));
const AdminSocialMediaScreen = lazy(() => import('../screens/admin/social-media/AdminSocialMediaScreen'));
const OwnerDashboardScreen = lazy(() => import('../screens/owner/dashboard/OwnerDashboardScreen'));
const MemberManagementScreen = lazy(() => import('../screens/owner/members/MemberManagementScreen'));
const InquiriesScreen = lazy(() => import('../screens/owner/inquiries/InquiriesScreen'));
const PlanManagementScreen = lazy(() => import('../screens/owner/plans/PlanManagementScreen'));
const AttendanceScreen = lazy(() => import('../screens/owner/attendance/AttendanceScreen'));
const PaymentManagementScreen = lazy(() => import('../screens/owner/payments/PaymentManagementScreen'));
const NotificationsScreen = lazy(() => import('../screens/owner/notifications/NotificationsScreen'));
const OwnerSocialMediaScreen = lazy(() => import('../screens/owner/social-media/OwnerSocialMediaScreen'));
const MemberDashboardScreen = lazy(() => import('../screens/member/dashboard/MemberDashboardScreen'));
const MemberAttendanceHistoryScreen = lazy(() => import('../screens/member/attendance-history/MemberAttendanceHistoryScreen'));
const MemberPaymentHistoryScreen = lazy(() => import('../screens/member/payment-history/MemberPaymentHistoryScreen'));
const MemberProfileScreen = lazy(() => import('../screens/member/profile/MemberProfileScreen'));

const RouteLoader = () => (
  <div style={{
    minHeight: '60vh',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 24,
    color: 'var(--text-secondary)'
  }}>
    <span className="table-loading-spinner" />
    <span style={{ fontSize: '0.875rem', fontWeight: 500 }}>Loading workspace...</span>
  </div>
);

export const AppRoutes = () => {
  return (
    <Suspense fallback={<RouteLoader />}>
      <Routes>
      {/* 1. Public SaaS Landing Page */}
      <Route path="/" element={<LandingScreen />} />

      {/* 2. Dynamic Gym-Specific Branded Login & Password Setup */}
      <Route path="/gym/:slug/login" element={<DynamicGymLoginScreen />} />
      <Route path="/gym/:slug/setup-password" element={<GymSetupPasswordScreen />} />
      <Route path="/gym/:slug/reset-password" element={<GymResetPasswordScreen />} />

      {/* 2b. Dynamic Member-Specific Portal Login & Password Setup */}
      <Route path="/gym/:gymSlug/:memberSlug/login" element={<DynamicMemberLoginScreen />} />
      <Route path="/gym/:gymSlug/:memberSlug/setup-password" element={<MemberSetupPasswordScreen />} />
      <Route path="/gym/:gymSlug/:memberSlug/reset-password" element={<MemberResetPasswordScreen />} />

      {/* 3. Multi-Tenant Dedicated Gym Portal */}
      <Route path="/gym/:slug" element={<GymPortalScreen />} />

      {/* 4. Public Platform Auth Routes */}
      <Route element={<AuthLayout />}>
        {/* Dedicated Super Admin Login URL */}
        <Route path="/superadmin/login" element={<LoginScreen defaultRole="SUPER_ADMIN" />} />
        <Route path="/superadmin" element={<Navigate to="/superadmin/login" replace />} />

        {/* Dedicated Gym Admin / Owner Login URL */}
        <Route path="/admin/login" element={<LoginScreen defaultRole="GYM_OWNER" />} />

        {/* Dedicated Gym Member Login URL */}
        <Route path="/member/login" element={<LoginScreen defaultRole="MEMBER" />} />

        {/* Generic /login redirect to Gym Admin login */}
        <Route path="/login" element={<Navigate to="/admin/login" replace />} />

        {/* Super Admin Password Reset */}
        <Route path="/reset-password" element={<ResetPasswordScreen />} />
      </Route>

      {/* Protected Routes */}
      <Route element={<ProtectedRoute />}>
        {/* 1. Super Admin Protected Routes */}
        <Route element={<RoleRoute allowedRoles={['PLATFORM_ADMIN', 'SUPER_ADMIN', 'super_admin']} />}>
          <Route element={<AdminLayout />}>
            <Route path="/admin" element={<Navigate to="/admin/dashboard" replace />} />
            <Route path="/admin/dashboard" element={<AdminDashboardScreen />} />
            <Route path="/admin/gyms" element={<GymManagementScreen />} />
            <Route path="/admin/social-media" element={<AdminSocialMediaScreen />} />
            <Route path="/admin/access" element={<Navigate to="/admin/dashboard" replace />} />
          </Route>
        </Route>

        {/* 2. Gym Owner Protected Routes */}
        <Route element={<RoleRoute allowedRoles={['GYM_OWNER']} />}>
          <Route element={<OwnerLayout />}>
            <Route path="/owner" element={<Navigate to="/owner/dashboard" replace />} />
            <Route path="/owner/dashboard" element={<OwnerDashboardScreen />} />
            <Route path="/owner/members" element={<MemberManagementScreen />} />
            <Route path="/owner/inquiries" element={<InquiriesScreen />} />
            <Route path="/owner/plans" element={<PlanManagementScreen />} />
            <Route path="/owner/attendance" element={<AttendanceScreen />} />
            <Route path="/owner/payments" element={<PaymentManagementScreen />} />
            <Route path="/owner/notifications" element={<NotificationsScreen />} />
            <Route path="/owner/social-media" element={<OwnerSocialMediaScreen />} />
          </Route>
        </Route>

        {/* 3. Gym Member Portal Routes */}
        <Route element={<RoleRoute allowedRoles={['MEMBER']} />}>
          <Route element={<MemberLayout />}>
            <Route path="/member" element={<Navigate to="/member/dashboard" replace />} />
            <Route path="/member/dashboard" element={<MemberDashboardScreen />} />
            <Route path="/member/attendance" element={<MemberAttendanceHistoryScreen />} />
            <Route path="/member/payments" element={<MemberPaymentHistoryScreen />} />
            <Route path="/member/profile" element={<MemberProfileScreen />} />
          </Route>
        </Route>
      </Route>

      {/* Catch-all Fallback */}
      <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
};

export default AppRoutes;
