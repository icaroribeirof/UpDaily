ALTER TABLE habits
  MODIFY frequency ENUM('daily','weekly','annual') NOT NULL DEFAULT 'daily',
  MODIFY target_count INT UNSIGNED NOT NULL DEFAULT 1;

ALTER TABLE goals
  ADD goal_type ENUM('percentage','numeric','financial') NOT NULL DEFAULT 'percentage',
  ADD currency CHAR(3) NULL,
  ADD target_amount DECIMAL(12,2) NULL,
  ADD current_amount DECIMAL(12,2) NULL;

ALTER TABLE goal_checkins ADD amount DECIMAL(12,2) NULL;
