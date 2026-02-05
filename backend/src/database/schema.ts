import supabase from './db.js';

export async function initializeDatabase() {
  // Note: Run these SQL statements in your Supabase SQL Editor
  // Supabase doesn't support programmatic schema creation via the JS client
  
  const schema = `
    -- Enable UUID extension
    CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

    -- Users table
    CREATE TABLE IF NOT EXISTS users (
      id BIGSERIAL PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    -- Groups table
    CREATE TABLE IF NOT EXISTS groups (
      id BIGSERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      owner_id BIGINT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
    );

    -- Group members table (for user access control)
    CREATE TABLE IF NOT EXISTS group_members (
      id BIGSERIAL PRIMARY KEY,
      group_id BIGINT NOT NULL,
      user_id BIGINT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member' CHECK(role IN ('admin', 'member')),
      joined_at TIMESTAMPTZ DEFAULT NOW(),
      FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE(group_id, user_id)
    );

    -- Participants table
    CREATE TABLE IF NOT EXISTS participants (
      id BIGSERIAL PRIMARY KEY,
      group_id BIGINT NOT NULL,
      name TEXT NOT NULL,
      color TEXT,
      avatar TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE
    );

    -- Expenses table
    CREATE TABLE IF NOT EXISTS expenses (
      id BIGSERIAL PRIMARY KEY,
      group_id BIGINT NOT NULL,
      description TEXT NOT NULL,
      amount DECIMAL(10, 2) NOT NULL,
      payer_id BIGINT NOT NULL,
      expense_date DATE NOT NULL,
      split_mode TEXT NOT NULL CHECK(split_mode IN ('equal', 'custom', 'percentage')),
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE,
      FOREIGN KEY (payer_id) REFERENCES participants(id) ON DELETE RESTRICT
    );

    -- Expense splits table
    CREATE TABLE IF NOT EXISTS expense_splits (
      id BIGSERIAL PRIMARY KEY,
      expense_id BIGINT NOT NULL,
      participant_id BIGINT NOT NULL,
      amount DECIMAL(10, 2) NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      FOREIGN KEY (expense_id) REFERENCES expenses(id) ON DELETE CASCADE,
      FOREIGN KEY (participant_id) REFERENCES participants(id) ON DELETE RESTRICT
    );

    -- Create indexes
    CREATE INDEX IF NOT EXISTS idx_groups_owner ON groups(owner_id);
    CREATE INDEX IF NOT EXISTS idx_group_members_group ON group_members(group_id);
    CREATE INDEX IF NOT EXISTS idx_group_members_user ON group_members(user_id);
    CREATE INDEX IF NOT EXISTS idx_participants_group ON participants(group_id);
    CREATE INDEX IF NOT EXISTS idx_expenses_group ON expenses(group_id);
    CREATE INDEX IF NOT EXISTS idx_expense_splits_expense ON expense_splits(expense_id);
    CREATE INDEX IF NOT EXISTS idx_expense_splits_participant ON expense_splits(participant_id);

    -- Create updated_at trigger function
    CREATE OR REPLACE FUNCTION update_updated_at_column()
    RETURNS TRIGGER AS $$
    BEGIN
      NEW.updated_at = NOW();
      RETURN NEW;
    END;
    $$ language 'plpgsql';

    -- Create triggers for updated_at
    DROP TRIGGER IF EXISTS update_groups_updated_at ON groups;
    CREATE TRIGGER update_groups_updated_at
      BEFORE UPDATE ON groups
      FOR EACH ROW
      EXECUTE FUNCTION update_updated_at_column();

    DROP TRIGGER IF EXISTS update_expenses_updated_at ON expenses;
    CREATE TRIGGER update_expenses_updated_at
      BEFORE UPDATE ON expenses
      FOR EACH ROW
      EXECUTE FUNCTION update_updated_at_column();
  `;

  console.log('\n=== SUPABASE SETUP INSTRUCTIONS ===');
  console.log('1. Go to your Supabase project: https://supabase.com/dashboard');
  console.log('2. Navigate to SQL Editor');
  console.log('3. Copy and paste the following SQL schema:');
  console.log('\n' + schema);
  console.log('\n4. Click "Run" to execute the schema');
  console.log('5. Your database tables will be created!');
  console.log('\n=== END SETUP INSTRUCTIONS ===\n');

  // Test connection
  try {
    const { data, error } = await supabase.from('users').select('count').limit(0);
    if (error && !error.message.includes('relation "users" does not exist')) {
      throw error;
    }
    console.log('✅ Supabase connection successful!');
    if (error?.message.includes('relation "users" does not exist')) {
      console.log('⚠️  Tables not created yet. Please run the SQL schema in Supabase SQL Editor.');
    } else {
      console.log('✅ Database tables exist and are ready to use!');
    }
  } catch (error) {
    console.error('❌ Supabase connection failed:', error);
    throw error;
  }
}
