-- Some older imports use MyISAM. Convert the tables used by check-in transactions.
ALTER TABLE goals ENGINE=InnoDB;
ALTER TABLE habits ENGINE=InnoDB;
ALTER TABLE habit_completions ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS goal_checkins (
  goal_id BIGINT UNSIGNED NOT NULL,
  checked_on DATE NOT NULL,
  progress TINYINT UNSIGNED NOT NULL CHECK (progress <= 100),
  PRIMARY KEY (goal_id, checked_on),
  FOREIGN KEY (goal_id) REFERENCES goals(id) ON DELETE CASCADE
) ENGINE=InnoDB;

INSERT IGNORE INTO emotions (slug,label,color) VALUES
 ('very_happy','Muito Feliz','#27836b'), ('neutral','Neutro','#877131'),
 ('very_sad','Muito Triste','#9d4463');
