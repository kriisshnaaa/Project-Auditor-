ALTER TABLE scans ADD COLUMN cancel_requested boolean NOT NULL DEFAULT false;
ALTER TABLE findings ADD COLUMN review_status text NOT NULL DEFAULT 'open';
ALTER TABLE findings ADD CONSTRAINT findings_review_status_valid CHECK (review_status IN ('open','resolved','false-positive','accepted-risk'));
