-- =====================================================
--  ACITY CONNECT — Database Schema
--  HOW TO USE IN pgAdmin 4:
--  1. Open pgAdmin 4
--  2. Click on your "acityconnect" database
--  3. Click "Query Tool" in the top toolbar
--  4. Copy ALL of this file and paste it in
--  5. Press F5 (or click the Play button) to run
--  6. You will see "Query returned successfully"
--  7. Then run: npm run seed  (in VS Code terminal)
-- =====================================================


-- ─────────────────────────────────────────────────────
-- STEP 1: Drop old tables if they exist (clean start)
-- ─────────────────────────────────────────────────────
DROP TABLE IF EXISTS notifications  CASCADE;
DROP TABLE IF EXISTS messages       CASCADE;
DROP TABLE IF EXISTS interactions   CASCADE;
DROP TABLE IF EXISTS listings       CASCADE;
DROP TABLE IF EXISTS users          CASCADE;


-- ─────────────────────────────────────────────────────
-- STEP 2: Create Tables
-- ─────────────────────────────────────────────────────

-- USERS
CREATE TABLE users (
  id               SERIAL PRIMARY KEY,
  full_name        VARCHAR(150)  NOT NULL,
  email            VARCHAR(255)  UNIQUE NOT NULL,
  password_hash    VARCHAR(255)  NOT NULL,
  role             VARCHAR(20)   NOT NULL DEFAULT 'student'
                   CHECK (role IN ('student', 'admin')),
  bio              TEXT,
  department       VARCHAR(100),
  year_of_study    VARCHAR(20),
  profile_picture  VARCHAR(255),
  skills_offered   TEXT[],
  skills_needed    TEXT[],
  is_active        BOOLEAN       NOT NULL DEFAULT true,
  created_at       TIMESTAMP     NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMP     NOT NULL DEFAULT NOW()
);


-- LISTINGS
CREATE TABLE listings (
  id            SERIAL PRIMARY KEY,
  user_id       INTEGER       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title         VARCHAR(200)  NOT NULL,
  description   TEXT          NOT NULL,
  category      VARCHAR(20)   NOT NULL CHECK (category IN ('item', 'skill')),
  listing_type  VARCHAR(20)   NOT NULL DEFAULT 'sale'
                CHECK (listing_type IN ('sale', 'offer', 'request')),
  price         DECIMAL(10,2),
  status        VARCHAR(20)   NOT NULL DEFAULT 'available'
                CHECK (status IN ('available', 'swapped', 'sold', 'pending')),
  images        TEXT[],
  tags          TEXT[],
  is_approved   BOOLEAN       NOT NULL DEFAULT false,
  is_flagged    BOOLEAN       NOT NULL DEFAULT false,
  flag_reason   TEXT,
  view_count    INTEGER       NOT NULL DEFAULT 0,
  created_at    TIMESTAMP     NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMP     NOT NULL DEFAULT NOW()
);


-- INTERACTIONS
CREATE TABLE interactions (
  id           SERIAL PRIMARY KEY,
  listing_id   INTEGER  NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  sender_id    INTEGER  NOT NULL REFERENCES users(id)    ON DELETE CASCADE,
  receiver_id  INTEGER  NOT NULL REFERENCES users(id)    ON DELETE CASCADE,
  type         VARCHAR(30) NOT NULL DEFAULT 'interest'
               CHECK (type IN ('interest', 'trade_request', 'accepted', 'rejected', 'completed')),
  message      TEXT,
  status       VARCHAR(20) NOT NULL DEFAULT 'pending'
               CHECK (status IN ('pending', 'accepted', 'rejected', 'completed')),
  created_at   TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMP NOT NULL DEFAULT NOW(),
  UNIQUE (listing_id, sender_id)
);


-- MESSAGES
CREATE TABLE messages (
  id              SERIAL PRIMARY KEY,
  sender_id       INTEGER  NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  receiver_id     INTEGER  NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  interaction_id  INTEGER  REFERENCES interactions(id)   ON DELETE SET NULL,
  content         TEXT     NOT NULL,
  is_read         BOOLEAN  NOT NULL DEFAULT false,
  created_at      TIMESTAMP NOT NULL DEFAULT NOW()
);


-- NOTIFICATIONS
CREATE TABLE notifications (
  id              SERIAL PRIMARY KEY,
  user_id         INTEGER       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type            VARCHAR(50)   NOT NULL,
  title           VARCHAR(200)  NOT NULL,
  body            TEXT,
  reference_id    INTEGER,
  reference_type  VARCHAR(30),
  is_read         BOOLEAN  NOT NULL DEFAULT false,
  created_at      TIMESTAMP NOT NULL DEFAULT NOW()
);


-- ─────────────────────────────────────────────────────
-- STEP 3: Indexes
-- ─────────────────────────────────────────────────────

CREATE INDEX idx_listings_user_id      ON listings(user_id);
CREATE INDEX idx_listings_category     ON listings(category);
CREATE INDEX idx_listings_status       ON listings(status);
CREATE INDEX idx_listings_is_approved  ON listings(is_approved);
CREATE INDEX idx_listings_is_flagged   ON listings(is_flagged);

CREATE INDEX idx_interactions_listing_id  ON interactions(listing_id);
CREATE INDEX idx_interactions_sender_id   ON interactions(sender_id);
CREATE INDEX idx_interactions_receiver_id ON interactions(receiver_id);
CREATE INDEX idx_interactions_status      ON interactions(status);

CREATE INDEX idx_messages_sender_id    ON messages(sender_id);
CREATE INDEX idx_messages_receiver_id  ON messages(receiver_id);
CREATE INDEX idx_messages_is_read      ON messages(is_read);

CREATE INDEX idx_notifications_user_id ON notifications(user_id);
CREATE INDEX idx_notifications_is_read ON notifications(is_read);


-- ─────────────────────────────────────────────────────
-- STEP 4: Auto-update updated_at trigger
-- ─────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_users_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER trg_listings_updated_at
  BEFORE UPDATE ON listings
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER trg_interactions_updated_at
  BEFORE UPDATE ON interactions
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();


-- ─────────────────────────────────────────────────────
-- DONE! Tables created successfully.
-- Now go to VS Code terminal and run:   npm run seed
-- ─────────────────────────────────────────────────────
