-- Allow NULL book_id in sys_jobs_export for global user uploads (e.g., user-video with scope='global')
-- Global assets are not tied to any specific book.

ALTER TABLE sys_jobs_export ALTER COLUMN book_id DROP NOT NULL;
