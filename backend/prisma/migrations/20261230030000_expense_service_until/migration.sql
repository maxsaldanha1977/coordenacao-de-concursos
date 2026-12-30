ALTER TABLE "OperatingExpense" ADD COLUMN IF NOT EXISTS "serviceUntil" DATE;
CREATE INDEX IF NOT EXISTS "OperatingExpense_serviceUntil_idx" ON "OperatingExpense"("serviceUntil");
