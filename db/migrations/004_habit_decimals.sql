-- Run after 001_activity.sql through 003_profile.sql.
ALTER TABLE habits
  MODIFY target_count DECIMAL(16,6) UNSIGNED NOT NULL DEFAULT 1;

ALTER TABLE habit_completions
  MODIFY quantity DECIMAL(16,6) UNSIGNED NOT NULL DEFAULT 1;

-- Keep link removal transactional on legacy imports as well.
ALTER TABLE habit_goal_links ENGINE=InnoDB;
