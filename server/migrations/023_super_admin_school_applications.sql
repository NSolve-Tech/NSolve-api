ALTER TABLE users
  DROP CONSTRAINT IF EXISTS users_role_check;

ALTER TABLE users
  ADD CONSTRAINT users_role_check
  CHECK (role IN ('student', 'teacher', 'admin', 'super_admin'));

ALTER TABLE schools
  ADD COLUMN npsn TEXT,
  ADD COLUMN education_level TEXT NOT NULL DEFAULT '',
  ADD COLUMN phone TEXT NOT NULL DEFAULT '',
  ADD COLUMN city TEXT NOT NULL DEFAULT '',
  ADD COLUMN province TEXT NOT NULL DEFAULT '';

CREATE UNIQUE INDEX schools_npsn_unique
  ON schools (npsn)
  WHERE npsn IS NOT NULL AND npsn <> '';

ALTER TABLE classes
  ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE school_applications (
  id TEXT PRIMARY KEY,
  school_name TEXT NOT NULL,
  npsn TEXT NOT NULL,
  education_level TEXT NOT NULL,
  address TEXT NOT NULL,
  city TEXT NOT NULL,
  province TEXT NOT NULL,
  official_email TEXT NOT NULL,
  school_phone TEXT NOT NULL,
  representative_name TEXT NOT NULL,
  representative_position TEXT NOT NULL,
  representative_email TEXT NOT NULL,
  representative_phone TEXT NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'in_review', 'approved', 'rejected')),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ,
  reviewed_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  rejection_reason TEXT NOT NULL DEFAULT '',
  approved_school_id TEXT REFERENCES schools(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX school_applications_open_npsn_unique
  ON school_applications (npsn)
  WHERE status IN ('pending', 'in_review');
CREATE INDEX school_applications_status_submitted
  ON school_applications (status, submitted_at DESC);

CREATE TABLE school_admin_invites (
  token_hash TEXT PRIMARY KEY,
  application_id TEXT NOT NULL UNIQUE
    REFERENCES school_applications(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  accepted_at TIMESTAMPTZ
);
