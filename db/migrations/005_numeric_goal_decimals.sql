ALTER TABLE goals
  MODIFY target_amount DECIMAL(16,6) NULL,
  MODIFY current_amount DECIMAL(16,6) NULL;

ALTER TABLE goal_checkins
  MODIFY amount DECIMAL(16,6) NULL;
