-- The contractor's currency is the default for new quotes. Each quote keeps its own copy,
-- like its tax rate, so changing the setting never relabels a price a customer already has.
ALTER TABLE contractor ADD COLUMN currency TEXT NOT NULL DEFAULT 'USD';
ALTER TABLE quote ADD COLUMN currency TEXT NOT NULL DEFAULT 'USD';
