CREATE TABLE IF NOT EXISTS users (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  first_name    VARCHAR(50) NOT NULL,
  last_name     VARCHAR(50) NOT NULL,
  email         VARCHAR(150) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role          ENUM('student', 'admin') NOT NULL DEFAULT 'student',
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  phone         VARCHAR(16) NULL,
  failed_logins SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  locked_until  DATETIME NULL,
  -- raised on a password change, so older sessions stop working
  session_version INT UNSIGNED NOT NULL DEFAULT 0,
  -- the secret is encrypted; the last counter stops a code being reused
  totp_secret   VARCHAR(255) NULL,
  totp_enabled  BOOLEAN NOT NULL DEFAULT FALSE,
  totp_last_counter BIGINT UNSIGNED NULL,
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
  -- private: only served through GET /claims/:id/photo
  proof_photo_path VARCHAR(255) NULL,
  -- the claimant's own lost report, closed together with this item when it is returned
  lost_item_id INT UNSIGNED NULL,
  status      ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  decided_at  TIMESTAMP NULL DEFAULT NULL,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_claims_item_claimant (item_id, claimant_id),
  FOREIGN KEY (item_id) REFERENCES items (id) ON DELETE CASCADE,
  FOREIGN KEY (claimant_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_claims_lost_item FOREIGN KEY (lost_item_id) REFERENCES items (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS notifications (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id    INT UNSIGNED NOT NULL,
  item_id    INT UNSIGNED NULL,
  type       ENUM('new_claim', 'claim_approved', 'claim_rejected', 'match') NOT NULL,
  message    VARCHAR(255) NOT NULL,
  is_read    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_notifications_user_read (user_id, is_read, created_at),
  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  FOREIGN KEY (item_id) REFERENCES items (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS reports (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  item_id     INT UNSIGNED NOT NULL,
  reporter_id INT UNSIGNED NOT NULL,
  kind        ENUM('suspicious', 'handover') NOT NULL DEFAULT 'suspicious',
  reason      VARCHAR(255) NOT NULL,
  status      ENUM('pending', 'dismissed', 'actioned') NOT NULL DEFAULT 'pending',
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_reports_item_reporter_kind (item_id, reporter_id, kind),
  FOREIGN KEY (item_id) REFERENCES items (id) ON DELETE CASCADE,
  FOREIGN KEY (reporter_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- summary is a text copy and target_id has no foreign key, so entries still read right after a delete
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

-- recovery codes are stored hashed only
CREATE TABLE IF NOT EXISTS recovery_codes (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id    INT UNSIGNED NOT NULL,
  code_hash  VARCHAR(255) NOT NULL,
  used_at    TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_recovery_codes_user (user_id),
  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- detail is fixed text, never a password or a code
CREATE TABLE IF NOT EXISTS security_events (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id    INT UNSIGNED NULL,
  event      VARCHAR(40) NOT NULL,
  ip         VARCHAR(45) NULL,
  detail     VARCHAR(255) NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_security_events_created (created_at),
  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- layout fixed by express-mysql-session, hence no id or created_at
CREATE TABLE IF NOT EXISTS sessions (
  session_id VARCHAR(128) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  expires    INT UNSIGNED NOT NULL,
  data       MEDIUMTEXT COLLATE utf8mb4_bin
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
