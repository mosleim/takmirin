ALTER TABLE positions
  ADD COLUMN category text NOT NULL DEFAULT 'harian' CHECK (category IN ('dewan','harian','seksi'));
