ALTER TABLE orders ADD COLUMN reference text;
UPDATE orders SET reference = 'synthetic' WHERE reference IS NULL;
ALTER TABLE orders ALTER COLUMN reference SET NOT NULL;
