-- Dressage Performance Hub: initial schema (D1 / SQLite)
-- Timestamps are UTC ISO 8601 strings.

-- Every upload lands here first. raw_json is the model's transcription;
-- corrected_json is what the user confirmed after review.
CREATE TABLE sheet_uploads (
  id              TEXT PRIMARY KEY,
  r2_key          TEXT NOT NULL,
  media_type      TEXT NOT NULL,
  original_name   TEXT,
  status          TEXT NOT NULL CHECK (status IN ('processing', 'reconciled', 'needs_review', 'confirmed', 'failed')),
  model           TEXT,
  raw_json        TEXT,
  corrected_json  TEXT,
  validation_json TEXT,
  error           TEXT,
  input_tokens    INTEGER,
  output_tokens   INTEGER,
  duration_ms     INTEGER,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  confirmed_at    TEXT
);
CREATE INDEX idx_sheet_uploads_status ON sheet_uploads (status);

-- Core records, written only when a sheet is confirmed.
CREATE TABLE horses (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  name_key    TEXT NOT NULL UNIQUE,  -- lower-cased, trimmed name for matching
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE riders (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  name_key    TEXT NOT NULL UNIQUE,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- Test structure only (numbers, short labels, coefficients). Built up from
-- confirmed sheets; no copied test directions.
CREATE TABLE tests (
  id          TEXT PRIMARY KEY,
  organiser   TEXT,
  test_name   TEXT NOT NULL,
  test_key    TEXT NOT NULL UNIQUE,  -- lower(organiser|test_name)
  max_total   REAL,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE test_rows (
  test_id      TEXT NOT NULL REFERENCES tests(id),
  section      TEXT NOT NULL CHECK (section IN ('movement', 'collective')),
  position     INTEGER NOT NULL,
  number       TEXT NOT NULL,
  label        TEXT,
  max_mark     REAL NOT NULL DEFAULT 10,
  coefficient  REAL NOT NULL DEFAULT 1,
  PRIMARY KEY (test_id, section, position)
);

CREATE TABLE results (
  id               TEXT PRIMARY KEY,
  sheet_upload_id  TEXT NOT NULL REFERENCES sheet_uploads(id),
  horse_id         TEXT REFERENCES horses(id),
  rider_id         TEXT REFERENCES riders(id),
  test_id          TEXT REFERENCES tests(id),
  competition_date TEXT,
  venue            TEXT,
  class_name       TEXT,
  judge_name       TEXT,
  judge_position   TEXT,
  total_marks      REAL,
  max_marks        REAL,
  percentage       REAL,
  placing          TEXT,
  errors_of_course INTEGER,
  general_comments TEXT,
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX idx_results_horse_date ON results (horse_id, competition_date);

CREATE TABLE marks (
  result_id    TEXT NOT NULL REFERENCES results(id) ON DELETE CASCADE,
  section      TEXT NOT NULL CHECK (section IN ('movement', 'collective')),
  position     INTEGER NOT NULL,
  number       TEXT NOT NULL,
  label        TEXT,
  mark         REAL,
  max_mark     REAL,
  coefficient  REAL,
  comment      TEXT,
  PRIMARY KEY (result_id, section, position)
);
