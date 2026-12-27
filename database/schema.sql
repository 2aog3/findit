-- Source of truth for the tables. Run with: npm run db:setup

CREATE TABLE IF NOT EXISTS users (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  first_name    VARCHAR(50) NOT NULL,
  last_name     VARCHAR(50) NOT NULL,
  email         VARCHAR(150) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role          ENUM('student', 'admin') NOT NULL DEFAULT 'student',
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  -- Optional WhatsApp number in international (E.164) format, such as +962791234567.
  phone         VARCHAR(16) NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS items (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id     INT UNSIGNED NOT NULL,
  type        ENUM('lost', 'found') NOT NULL,
  title       VARCHAR(120) NOT NULL,
  category    VARCHAR(50) NOT NULL,
  color       VARCHAR(30) NOT NULL,
  campus      VARCHAR(30) NOT NULL,
  building    VARCHAR(50) NOT NULL,
  spot        VARCHAR(30) NOT NULL,
  room        VARCHAR(5) NULL,
  event_date  DATE NOT NULL,
  description TEXT NOT NULL,
  photo_path  VARCHAR(255) NULL,
  status      ENUM('open', 'claimed', 'returned') NOT NULL DEFAULT 'open',
  is_hidden   BOOLEAN NOT NULL DEFAULT FALSE,
  -- When the item became 'returned' (NULL for any other status). The admin dashboard counts these per month.
  returned_at TIMESTAMP NULL DEFAULT NULL,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_items_search (type, status, category),
  INDEX idx_items_user (user_id),
  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS claims (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  item_id     INT UNSIGNED NOT NULL,
  claimant_id INT UNSIGNED NOT NULL,
  proof       TEXT NOT NULL,
  -- Optional photo of the proof. Private: see GET /claims/:id/photo.
  proof_photo_path VARCHAR(255) NULL,
  status      ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  decided_at  TIMESTAMP NULL DEFAULT NULL,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_claims_item_claimant (item_id, claimant_id),
  FOREIGN KEY (item_id) REFERENCES items (id) ON DELETE CASCADE,
  FOREIGN KEY (claimant_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS notifications (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id    INT UNSIGNED NOT NULL,
  item_id    INT UNSIGNED NULL,
  type       ENUM('new_claim', 'claim_approved', 'claim_rejected', 'match') NOT NULL,
  message    VARCHAR(255) NOT NULL,
  is_read    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  -- The unread count on every page, and the newest-first list of one user.
  INDEX idx_notifications_user_read (user_id, is_read, created_at),
  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  FOREIGN KEY (item_id) REFERENCES items (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS reports (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  item_id     INT UNSIGNED NOT NULL,
  reporter_id INT UNSIGNED NOT NULL,
  reason      VARCHAR(255) NOT NULL,
  status      ENUM('pending', 'dismissed', 'actioned') NOT NULL DEFAULT 'pending',
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_reports_item_reporter (item_id, reporter_id),
  FOREIGN KEY (item_id) REFERENCES items (id) ON DELETE CASCADE,
  FOREIGN KEY (reporter_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- What admins did, newest first on the dashboard. summary is a text snapshot ("Hid item "Blue
-- backpack""), and target_id has no foreign key, so an entry still reads correctly after its
-- item is deleted.
CREATE TABLE IF NOT EXISTS admin_actions (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  admin_id    INT UNSIGNED NOT NULL,
  action      VARCHAR(30) NOT NULL,
  target_type ENUM('user', 'item', 'report') NOT NULL,
  target_id   INT UNSIGNED NOT NULL,
  summary     VARCHAR(255) NOT NULL,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_admin_actions_created (created_at),
  FOREIGN KEY (admin_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Used by express-mysql-session. The layout is fixed by that package,
-- so it has no id or created_at columns.
CREATE TABLE IF NOT EXISTS sessions (
  session_id VARCHAR(128) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  expires    INT UNSIGNED NOT NULL,
  data       MEDIUMTEXT COLLATE utf8mb4_bin
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
