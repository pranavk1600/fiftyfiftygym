import db, { getClient } from '../config/db.js';

export async function runExcelColumnsMigration() {
  console.log('[Migration] Verifying and applying Excel alignment columns to members table...');

  let client = null;
  try {
    client = await getClient();
    await client.query('BEGIN');

    // 1. Add Excel columns to members table
    await client.query(`
      ALTER TABLE members ADD COLUMN IF NOT EXISTS custom_member_id VARCHAR(50);
      ALTER TABLE members ADD COLUMN IF NOT EXISTS payment_date DATE DEFAULT CURRENT_DATE;
      ALTER TABLE members ADD COLUMN IF NOT EXISTS duration_months INTEGER DEFAULT 1;
      ALTER TABLE members ADD COLUMN IF NOT EXISTS membership_type VARCHAR(100) DEFAULT 'Gym + Cardio';
      ALTER TABLE members ADD COLUMN IF NOT EXISTS total_amount NUMERIC(10, 2) DEFAULT 0.00;
      ALTER TABLE members ADD COLUMN IF NOT EXISTS paid_amount NUMERIC(10, 2) DEFAULT 0.00;
      ALTER TABLE members ADD COLUMN IF NOT EXISTS balance_amount NUMERIC(10, 2) DEFAULT 0.00;
      ALTER TABLE members ADD COLUMN IF NOT EXISTS receipt_number VARCHAR(50);
      ALTER TABLE members ADD COLUMN IF NOT EXISTS first_join_date DATE;
    `);

    // 1b. Ensure subscription history & receipt date columns
    await client.query(`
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
      ALTER TABLE membership_receipts ADD COLUMN IF NOT EXISTS join_date DATE;
      ALTER TABLE membership_receipts ADD COLUMN IF NOT EXISTS expiry_date DATE;
    `);

    // 1c. Ensure Inquiries CRM tables
    await client.query(`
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
    `);

    // 2. Add indices for optimal performance
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_members_custom_id ON members(custom_member_id);
      CREATE INDEX IF NOT EXISTS idx_members_receipt_no ON members(receipt_number);
      CREATE INDEX IF NOT EXISTS idx_members_payment_date ON members(payment_date);
    `);

    await client.query('COMMIT');
    console.log('[Migration] Excel alignment columns on members table verified successfully.');
    return { success: true };
  } catch (error) {
    if (client) {
      await client.query('ROLLBACK').catch(() => {});
    }
    console.warn('[Migration Notice] Could not apply Excel columns to database (database may be offline):', error.message);
    return { success: false, error: error.message };
  } finally {
    if (client) {
      client.release();
    }
  }
}

if (process.argv[1]?.endsWith('create_excel_columns_migration.js')) {
  runExcelColumnsMigration()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
