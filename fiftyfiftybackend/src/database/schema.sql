-- ==============================================================================
-- FIFTYFIFTY GYM MANAGEMENT SOFTWARE — POSTGRESQL SCHEMA (SUPABASE)
-- Safe, non-destructive, idempotent DDL (CREATE TABLE IF NOT EXISTS)
-- ==============================================================================

-- 1. SUPER ADMINS TABLE (Super Admin Accounts Only)
CREATE TABLE IF NOT EXISTS super_admins (
  id VARCHAR(50) PRIMARY KEY,
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  full_name VARCHAR(255) NOT NULL,
  role VARCHAR(50) NOT NULL DEFAULT 'SUPER_ADMIN',
  status VARCHAR(50) NOT NULL DEFAULT 'active',
  last_login_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_super_admins_email ON super_admins(LOWER(email));

-- 2. GYM TENANTS TABLE (Gym Profile Data)
CREATE TABLE IF NOT EXISTS gyms (
  id VARCHAR(50) PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  owner_name VARCHAR(255),
  email VARCHAR(255),
  phone VARCHAR(50),
  status VARCHAR(50) DEFAULT 'active',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Safe, non-destructive extensions for gym profile and settings
ALTER TABLE gyms ADD COLUMN IF NOT EXISTS logo_url TEXT;
ALTER TABLE gyms ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE gyms ADD COLUMN IF NOT EXISTS city VARCHAR(100);
ALTER TABLE gyms ADD COLUMN IF NOT EXISTS state VARCHAR(100);
ALTER TABLE gyms ADD COLUMN IF NOT EXISTS postal_code VARCHAR(20);
ALTER TABLE gyms ADD COLUMN IF NOT EXISTS opening_hours VARCHAR(100);
ALTER TABLE gyms ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE gyms ADD COLUMN IF NOT EXISTS business_contact VARCHAR(100);
ALTER TABLE gyms ADD COLUMN IF NOT EXISTS invitation_status VARCHAR(50) DEFAULT 'pending';
ALTER TABLE gyms ADD COLUMN IF NOT EXISTS invitation_sent_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE gyms ADD COLUMN IF NOT EXISTS slug VARCHAR(100);
CREATE UNIQUE INDEX IF NOT EXISTS idx_gyms_slug ON gyms(LOWER(slug));

-- 3. GYM OWNERS TABLE (Gym Owner Accounts Only)
CREATE TABLE IF NOT EXISTS gym_owners (
  id VARCHAR(50) PRIMARY KEY,
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  full_name VARCHAR(255) NOT NULL,
  phone VARCHAR(50),
  role VARCHAR(50) NOT NULL DEFAULT 'GYM_OWNER',
  gym_id VARCHAR(50) REFERENCES gyms(id) ON DELETE CASCADE,
  status VARCHAR(50) NOT NULL DEFAULT 'active',
  must_change_password BOOLEAN DEFAULT false,
  invitation_status VARCHAR(50) DEFAULT 'pending',
  invitation_sent_at TIMESTAMP WITH TIME ZONE,
  last_login_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_gym_owners_email ON gym_owners(LOWER(email));
CREATE INDEX IF NOT EXISTS idx_gym_owners_gym_id ON gym_owners(gym_id);

-- 4. USERS & RBAC ROLES TABLE (Preserved for compatibility and Members)
CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(50) PRIMARY KEY,
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  full_name VARCHAR(255) NOT NULL,
  role VARCHAR(50) NOT NULL DEFAULT 'MEMBER',
  gym_id VARCHAR(50) REFERENCES gyms(id) ON DELETE SET NULL,
  status VARCHAR(50) DEFAULT 'active',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS gym_id VARCHAR(50) REFERENCES gyms(id) ON DELETE SET NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS invitation_status VARCHAR(50) DEFAULT 'pending';
ALTER TABLE users ADD COLUMN IF NOT EXISTS invitation_sent_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMP WITH TIME ZONE;

CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_gym_id ON users(gym_id);

-- 5. MEMBERSHIP PLANS TABLE
CREATE TABLE IF NOT EXISTS membership_plans (
  id SERIAL PRIMARY KEY,
  gym_id VARCHAR(50) REFERENCES gyms(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  duration_days INTEGER NOT NULL,
  duration_label VARCHAR(100),
  price NUMERIC(10, 2) NOT NULL,
  features TEXT[] DEFAULT '{}',
  is_popular BOOLEAN DEFAULT false,
  status VARCHAR(50) DEFAULT 'active',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_plans_gym_id ON membership_plans(gym_id);

-- 6. MEMBERS TABLE
CREATE TABLE IF NOT EXISTS members (
  id VARCHAR(50) PRIMARY KEY,
  gym_id VARCHAR(50) REFERENCES gyms(id) ON DELETE CASCADE,
  user_id VARCHAR(50),
  full_name VARCHAR(255) NOT NULL,
  phone VARCHAR(50) NOT NULL,
  email VARCHAR(255),
  current_plan_id INTEGER REFERENCES membership_plans(id) ON DELETE SET NULL,
  current_plan_name VARCHAR(255),
  join_date DATE NOT NULL DEFAULT CURRENT_DATE,
  expiry_date DATE,
  status VARCHAR(50) DEFAULT 'active',
  emergency_contact VARCHAR(100),
  total_visits INTEGER DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE members ADD COLUMN IF NOT EXISTS slug VARCHAR(100);
ALTER TABLE members ADD COLUMN IF NOT EXISTS password_hash VARCHAR(255);
ALTER TABLE members ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN DEFAULT false;
ALTER TABLE members ADD COLUMN IF NOT EXISTS invitation_status VARCHAR(50) DEFAULT 'pending';
ALTER TABLE members ADD COLUMN IF NOT EXISTS invitation_sent_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE members ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMP WITH TIME ZONE;

-- Excel alignment extensions
ALTER TABLE members ADD COLUMN IF NOT EXISTS custom_member_id VARCHAR(50);
ALTER TABLE members ADD COLUMN IF NOT EXISTS payment_date DATE DEFAULT CURRENT_DATE;
ALTER TABLE members ADD COLUMN IF NOT EXISTS duration_months INTEGER DEFAULT 1;
ALTER TABLE members ADD COLUMN IF NOT EXISTS membership_type VARCHAR(100) DEFAULT 'Gym + Cardio';
ALTER TABLE members ADD COLUMN IF NOT EXISTS total_amount NUMERIC(10, 2) DEFAULT 0.00;
ALTER TABLE members ADD COLUMN IF NOT EXISTS paid_amount NUMERIC(10, 2) DEFAULT 0.00;
ALTER TABLE members ADD COLUMN IF NOT EXISTS balance_amount NUMERIC(10, 2) DEFAULT 0.00;
ALTER TABLE members ADD COLUMN IF NOT EXISTS receipt_number VARCHAR(50);
ALTER TABLE members ADD COLUMN IF NOT EXISTS first_join_date DATE;

CREATE INDEX IF NOT EXISTS idx_members_custom_id ON members(custom_member_id);
CREATE INDEX IF NOT EXISTS idx_members_receipt_no ON members(receipt_number);
CREATE INDEX IF NOT EXISTS idx_members_payment_date ON members(payment_date);

CREATE INDEX IF NOT EXISTS idx_members_gym_id ON members(gym_id);
CREATE INDEX IF NOT EXISTS idx_members_phone ON members(phone);
CREATE INDEX IF NOT EXISTS idx_members_status ON members(status);
CREATE INDEX IF NOT EXISTS idx_members_slug ON members(LOWER(slug));
CREATE INDEX IF NOT EXISTS idx_members_email ON members(LOWER(email));

-- 7. MEMBER SUBSCRIPTIONS HISTORY TABLE
CREATE TABLE IF NOT EXISTS member_subscriptions (
  id SERIAL PRIMARY KEY,
  member_id VARCHAR(50) REFERENCES members(id) ON DELETE CASCADE,
  plan_id INTEGER REFERENCES membership_plans(id) ON DELETE SET NULL,
  gym_id VARCHAR(50) REFERENCES gyms(id) ON DELETE CASCADE,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  amount_paid NUMERIC(10, 2) NOT NULL,
  status VARCHAR(50) DEFAULT 'ACTIVE',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE member_subscriptions ALTER COLUMN plan_id DROP NOT NULL;
ALTER TABLE member_subscriptions ADD COLUMN IF NOT EXISTS gym_id VARCHAR(50) REFERENCES gyms(id) ON DELETE CASCADE;
ALTER TABLE member_subscriptions ADD COLUMN IF NOT EXISTS plan_name VARCHAR(255);
ALTER TABLE member_subscriptions ADD COLUMN IF NOT EXISTS membership_type VARCHAR(100);
ALTER TABLE member_subscriptions ADD COLUMN IF NOT EXISTS duration_months INTEGER DEFAULT 1;
ALTER TABLE member_subscriptions ADD COLUMN IF NOT EXISTS payment_date DATE;
ALTER TABLE member_subscriptions ADD COLUMN IF NOT EXISTS total_amount NUMERIC(10, 2) DEFAULT 0.00;
ALTER TABLE member_subscriptions ADD COLUMN IF NOT EXISTS balance_amount NUMERIC(10, 2) DEFAULT 0.00;
ALTER TABLE member_subscriptions ADD COLUMN IF NOT EXISTS payment_mode VARCHAR(50) DEFAULT 'Cash';
ALTER TABLE member_subscriptions ADD COLUMN IF NOT EXISTS receipt_number VARCHAR(50);
ALTER TABLE member_subscriptions ADD COLUMN IF NOT EXISTS action_type VARCHAR(30) DEFAULT 'NEW';
ALTER TABLE member_subscriptions ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE member_subscriptions ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;

CREATE INDEX IF NOT EXISTS idx_subscriptions_member_id ON member_subscriptions(member_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_member_start ON member_subscriptions(member_id, start_date DESC);
CREATE INDEX IF NOT EXISTS idx_subscriptions_gym_status ON member_subscriptions(gym_id, status);

-- 8. ATTENDANCE CHECK-IN LOGS TABLE
CREATE TABLE IF NOT EXISTS attendance (
  id SERIAL PRIMARY KEY,
  gym_id VARCHAR(50) REFERENCES gyms(id) ON DELETE CASCADE,
  member_id VARCHAR(50) REFERENCES members(id) ON DELETE CASCADE,
  member_name VARCHAR(255) NOT NULL,
  phone VARCHAR(50),
  plan_name VARCHAR(255),
  check_in_time TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  check_out_time TIMESTAMP WITH TIME ZONE,
  session_focus VARCHAR(255),
  status VARCHAR(50) DEFAULT 'IN_GYM',
  date DATE NOT NULL DEFAULT CURRENT_DATE
);

CREATE INDEX IF NOT EXISTS idx_attendance_gym_id ON attendance(gym_id);
CREATE INDEX IF NOT EXISTS idx_attendance_date ON attendance(date);
CREATE INDEX IF NOT EXISTS idx_attendance_member_id ON attendance(member_id);

-- 9. PAYMENTS & TRANSACTIONS TABLE
CREATE TABLE IF NOT EXISTS payments (
  id VARCHAR(50) PRIMARY KEY,
  gym_id VARCHAR(50) REFERENCES gyms(id) ON DELETE CASCADE,
  member_id VARCHAR(50) REFERENCES members(id) ON DELETE SET NULL,
  member_name VARCHAR(255) NOT NULL,
  plan_name VARCHAR(255),
  amount NUMERIC(10, 2) NOT NULL,
  mode VARCHAR(50) NOT NULL DEFAULT 'UPI',
  status VARCHAR(50) DEFAULT 'paid',
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  notes TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE payments ADD COLUMN IF NOT EXISTS gym_id VARCHAR(50) REFERENCES gyms(id) ON DELETE CASCADE;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS member_id VARCHAR(50) REFERENCES members(id) ON DELETE SET NULL;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS member_name VARCHAR(255);
ALTER TABLE payments ADD COLUMN IF NOT EXISTS plan_name VARCHAR(255);
ALTER TABLE payments ADD COLUMN IF NOT EXISTS mode VARCHAR(50) DEFAULT 'UPI';
ALTER TABLE payments ADD COLUMN IF NOT EXISTS status VARCHAR(50) DEFAULT 'paid';
ALTER TABLE payments ADD COLUMN IF NOT EXISTS date DATE DEFAULT CURRENT_DATE;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS notes TEXT;

CREATE INDEX IF NOT EXISTS idx_payments_gym_id ON payments(gym_id);
CREATE INDEX IF NOT EXISTS idx_payments_date ON payments(date);

-- 10. OPERATIONAL NOTIFICATIONS TABLE
CREATE TABLE IF NOT EXISTS notifications (
  id SERIAL PRIMARY KEY,
  gym_id VARCHAR(50) REFERENCES gyms(id) ON DELETE CASCADE,
  type VARCHAR(50) NOT NULL,
  title VARCHAR(255) NOT NULL,
  description TEXT NOT NULL,
  level VARCHAR(50) DEFAULT 'info',
  is_unread BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_notifications_gym_id ON notifications(gym_id);
CREATE INDEX IF NOT EXISTS idx_notifications_unread ON notifications(gym_id, is_unread);

-- 11. PASSWORD RESET TOKENS TABLE (Secure Single-Use Cryptographic Tokens for Super Admin)
CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id SERIAL PRIMARY KEY,
  user_id VARCHAR(50) NOT NULL,
  token_hash VARCHAR(255) NOT NULL,
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
  used_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_reset_token_hash ON password_reset_tokens(token_hash);
CREATE INDEX IF NOT EXISTS idx_reset_user_id ON password_reset_tokens(user_id);

-- 12. MEMBERSHIP RECEIPTS TABLE (PDF Membership Receipt System & Audit)
CREATE TABLE IF NOT EXISTS membership_receipts (
  id VARCHAR(50) PRIMARY KEY DEFAULT ('rcp_' || substr(md5(random()::text), 1, 16)),
  receipt_number VARCHAR(50) UNIQUE NOT NULL,
  gym_id VARCHAR(50) NOT NULL REFERENCES gyms(id) ON DELETE CASCADE,
  member_id VARCHAR(50) NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  membership_subscription_id INTEGER REFERENCES member_subscriptions(id) ON DELETE SET NULL,
  payment_id VARCHAR(50),
  plan_name VARCHAR(255) NOT NULL,
  amount NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  payment_status VARCHAR(50) NOT NULL DEFAULT 'PAYMENT_PENDING',
  receipt_type VARCHAR(50) NOT NULL DEFAULT 'REGISTRATION_ACKNOWLEDGEMENT',
  storage_path TEXT NOT NULL,
  download_url TEXT,
  issued_date DATE NOT NULL DEFAULT CURRENT_DATE,
  join_date DATE,
  expiry_date DATE,
  payment_reference VARCHAR(100),
  payment_mode VARCHAR(50),
  pdf_generated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_receipts_gym_id ON membership_receipts(gym_id);
CREATE INDEX IF NOT EXISTS idx_receipts_member_id ON membership_receipts(member_id);
CREATE INDEX IF NOT EXISTS idx_receipts_receipt_number ON membership_receipts(receipt_number);
CREATE INDEX IF NOT EXISTS idx_receipts_payment_status ON membership_receipts(payment_status);

-- 13. PASSWORD RESET OTPS TABLE (Secure 6-Digit Single-Use Hashed OTP System)
CREATE TABLE IF NOT EXISTS password_reset_otps (
  id SERIAL PRIMARY KEY,
  user_id VARCHAR(50) NOT NULL,
  user_type VARCHAR(50) NOT NULL,
  email VARCHAR(255) NOT NULL,
  otp_hash VARCHAR(255) NOT NULL,
  attempts INTEGER DEFAULT 0,
  max_attempts INTEGER DEFAULT 5,
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
  verified_at TIMESTAMP WITH TIME ZONE,
  reset_token_hash VARCHAR(255),
  used_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_reset_otps_email ON password_reset_otps(LOWER(email));
CREATE INDEX IF NOT EXISTS idx_reset_otps_user_id ON password_reset_otps(user_id);
CREATE INDEX IF NOT EXISTS idx_reset_otps_reset_token ON password_reset_otps(reset_token_hash);

-- 14. SOCIAL MEDIA BANNERS & GYM ASSIGNMENTS
CREATE TABLE IF NOT EXISTS social_media_banners (
  id VARCHAR(50) PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  description TEXT,
  image_url TEXT NOT NULL,
  cloudinary_public_id VARCHAR(255),
  uploaded_by VARCHAR(50),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
  status VARCHAR(50) DEFAULT 'active'
);

CREATE TABLE IF NOT EXISTS social_media_banner_assignments (
  id SERIAL PRIMARY KEY,
  banner_id VARCHAR(50) NOT NULL REFERENCES social_media_banners(id) ON DELETE CASCADE,
  gym_id VARCHAR(50) NOT NULL REFERENCES gyms(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_smb_banner_gym UNIQUE(banner_id, gym_id)
);

CREATE INDEX IF NOT EXISTS idx_sm_banners_status ON social_media_banners(status);
CREATE INDEX IF NOT EXISTS idx_sm_banners_expires_at ON social_media_banners(expires_at);
CREATE INDEX IF NOT EXISTS idx_smb_assignments_gym_id ON social_media_banner_assignments(gym_id);
CREATE INDEX IF NOT EXISTS idx_smb_assignments_banner_id ON social_media_banner_assignments(banner_id);

-- 15. GYM INQUIRIES CRM TABLE
CREATE TABLE IF NOT EXISTS inquiries (
  id VARCHAR(50) PRIMARY KEY,
  gym_id VARCHAR(50) NOT NULL REFERENCES gyms(id) ON DELETE CASCADE,
  full_name VARCHAR(255) NOT NULL,
  phone VARCHAR(50) NOT NULL,
  email VARCHAR(255),
  source VARCHAR(50) NOT NULL DEFAULT 'Walk-in',
  fitness_goal VARCHAR(100),
  interested_plan_id INTEGER REFERENCES membership_plans(id) ON DELETE SET NULL,
  interested_plan_name VARCHAR(255),
  status VARCHAR(50) NOT NULL DEFAULT 'NEW',
  inquiry_count INTEGER NOT NULL DEFAULT 1,
  first_inquiry_date DATE NOT NULL DEFAULT CURRENT_DATE,
  last_inquiry_date DATE NOT NULL DEFAULT CURRENT_DATE,
  next_follow_up_date DATE,
  last_contacted_at TIMESTAMP WITH TIME ZONE,
  notes TEXT,
  converted_member_id VARCHAR(50) REFERENCES members(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_inquiries_gym_id ON inquiries(gym_id);
CREATE INDEX IF NOT EXISTS idx_inquiries_gym_status ON inquiries(gym_id, status);
CREATE INDEX IF NOT EXISTS idx_inquiries_gym_phone ON inquiries(gym_id, phone);
CREATE INDEX IF NOT EXISTS idx_inquiries_followup ON inquiries(gym_id, next_follow_up_date);

-- 15. INQUIRY LOGS / HISTORY TABLE (Tracks repeat visits, status changes, WhatsApp sends)
CREATE TABLE IF NOT EXISTS inquiry_logs (
  id SERIAL PRIMARY KEY,
  inquiry_id VARCHAR(50) NOT NULL REFERENCES inquiries(id) ON DELETE CASCADE,
  gym_id VARCHAR(50) NOT NULL REFERENCES gyms(id) ON DELETE CASCADE,
  log_type VARCHAR(50) NOT NULL DEFAULT 'INITIAL_INQUIRY',
  inquiry_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status_at_time VARCHAR(50),
  source VARCHAR(50),
  interested_plan_name VARCHAR(255),
  notes TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_inquiry_logs_inquiry_id ON inquiry_logs(inquiry_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inquiry_logs_gym_id ON inquiry_logs(gym_id);

-- 16. INQUIRY WHATSAPP MESSAGE TEMPLATES TABLE (Customizable per gym)
CREATE TABLE IF NOT EXISTS inquiry_message_templates (
  id SERIAL PRIMARY KEY,
  gym_id VARCHAR(50) NOT NULL REFERENCES gyms(id) ON DELETE CASCADE,
  template_key VARCHAR(50) NOT NULL,
  title VARCHAR(100) NOT NULL,
  body TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (gym_id, template_key)
);

CREATE INDEX IF NOT EXISTS idx_inquiry_templates_gym_id ON inquiry_message_templates(gym_id);
