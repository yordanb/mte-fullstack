-- V83: Pelacakan sync Google Drive pada tabel imports.
-- drive_file_id + drive_modified_time dipakai untuk mendeteksi file yang
-- sudah pernah disync (mencegah pemrosesan ulang file yang tidak berubah).
ALTER TABLE imports ADD COLUMN IF NOT EXISTS drive_file_id VARCHAR(255);
ALTER TABLE imports ADD COLUMN IF NOT EXISTS drive_modified_time VARCHAR(64);

CREATE INDEX IF NOT EXISTS idx_imports_drive_file
  ON imports (drive_file_id, created_at DESC);
