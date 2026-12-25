-- ============================================================
-- Krikbuzz Live - MySQL / TiDB Cloud Compatible Schema
-- ============================================================

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(191) NOT NULL,
  password VARCHAR(255) NOT NULL,
  role ENUM('fan', 'admin') NOT NULL DEFAULT 'fan',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS matches (
  id VARCHAR(64) PRIMARY KEY,
  title VARCHAR(200) NOT NULL,
  venue VARCHAR(160) NOT NULL DEFAULT 'Wankhede Stadium, Mumbai',
  team1 VARCHAR(120) NOT NULL,
  team2 VARCHAR(120) NOT NULL,
  team1_short VARCHAR(8) NOT NULL DEFAULT 'TM1',
  team2_short VARCHAR(8) NOT NULL DEFAULT 'TM2',
  status ENUM('upcoming', 'live', 'innings_break', 'completed') NOT NULL DEFAULT 'live',
  max_overs TINYINT UNSIGNED NOT NULL DEFAULT 20,
  current_innings TINYINT UNSIGNED NOT NULL DEFAULT 1,
  current_over INT UNSIGNED NOT NULL DEFAULT 0,
  current_ball TINYINT UNSIGNED NOT NULL DEFAULT 0,
  total_runs INT UNSIGNED NOT NULL DEFAULT 0,
  total_wickets TINYINT UNSIGNED NOT NULL DEFAULT 0,
  legal_balls INT UNSIGNED NOT NULL DEFAULT 0,
  first_innings_runs INT UNSIGNED NULL,
  first_innings_wickets TINYINT UNSIGNED NULL,
  first_innings_balls INT UNSIGNED NULL,
  target_runs INT UNSIGNED NULL,
  last_seq INT UNSIGNED NOT NULL DEFAULT 0,
  striker VARCHAR(120) NULL,
  non_striker VARCHAR(120) NULL,
  current_bowler VARCHAR(120) NULL,
  last_bowler VARCHAR(120) NULL,
  winner VARCHAR(200) NULL,
  toss_summary VARCHAR(200) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_matches_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS players (
  id INT AUTO_INCREMENT PRIMARY KEY,
  match_id VARCHAR(64) NOT NULL,
  team_name VARCHAR(120) NOT NULL,
  name VARCHAR(120) NOT NULL,
  role ENUM('batsman', 'bowler', 'allrounder', 'keeper') NOT NULL DEFAULT 'batsman',
  batting_order TINYINT UNSIGNED NOT NULL,
  UNIQUE KEY uniq_match_team_player (match_id, team_name, name),
  KEY idx_players_match_team_order (match_id, team_name, batting_order),
  CONSTRAINT fk_players_match FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS balls (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  match_id VARCHAR(64) NOT NULL,
  innings TINYINT UNSIGNED NOT NULL,
  seq INT UNSIGNED NOT NULL,
  over_number INT UNSIGNED NOT NULL,
  ball_number TINYINT UNSIGNED NOT NULL,
  batsman VARCHAR(120) NOT NULL,
  bowler VARCHAR(120) NOT NULL,
  runs TINYINT UNSIGNED NOT NULL DEFAULT 0,
  extras TINYINT UNSIGNED NOT NULL DEFAULT 0,
  extra_type ENUM('none', 'wide', 'noball', 'bye', 'legbye') NOT NULL DEFAULT 'none',
  is_legal BOOLEAN NOT NULL DEFAULT TRUE,
  wickets TINYINT UNSIGNED NOT NULL DEFAULT 0,
  dismissal_type VARCHAR(60) NULL,
  dismissed_batsman VARCHAR(120) NULL,
  score_runs INT UNSIGNED NOT NULL DEFAULT 0,
  score_wickets TINYINT UNSIGNED NOT NULL DEFAULT 0,
  score_legal_balls INT UNSIGNED NOT NULL DEFAULT 0,
  score_overs VARCHAR(16) NOT NULL DEFAULT '0.0',
  run_rate DECIMAL(6,2) NOT NULL DEFAULT 0.00,
  commentary TEXT NOT NULL,
  commentary_source ENUM('ai', 'fallback') NOT NULL DEFAULT 'fallback',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_balls_match_seq (match_id, seq),
  KEY idx_balls_match_innings_over (match_id, innings, over_number),
  KEY idx_balls_match_created (match_id, created_at),
  CONSTRAINT fk_balls_match FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS predictions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  match_id VARCHAR(64) NOT NULL,
  innings TINYINT UNSIGNED NOT NULL,
  over_number INT UNSIGNED NOT NULL,
  bucket ENUM('0-5', '6-10', '11+') NOT NULL,
  points INT NULL,
  actual_runs TINYINT UNSIGNED NULL,
  scored_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_prediction_user_over (user_id, match_id, innings, over_number),
  KEY idx_predictions_scoring (match_id, innings, over_number, scored_at),
  KEY idx_predictions_match_user (match_id, user_id),
  CONSTRAINT fk_predictions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_predictions_match FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS chats (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  match_id VARCHAR(64) NOT NULL,
  message VARCHAR(500) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_chats_match_created (match_id, created_at),
  CONSTRAINT fk_chats_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_chats_match FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
