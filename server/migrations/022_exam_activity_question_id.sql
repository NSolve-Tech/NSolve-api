ALTER TABLE exam_activity_events
  ADD COLUMN question_id TEXT REFERENCES exam_questions(id) ON DELETE SET NULL;
