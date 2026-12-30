ALTER TABLE "SubscriptionInvoice"
  ADD COLUMN IF NOT EXISTS "reminderAttemptedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "reminderSentAt" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "SubscriptionInvoice_periodStart_paidAt_idx"
  ON "SubscriptionInvoice" ("periodStart", "paidAt");
