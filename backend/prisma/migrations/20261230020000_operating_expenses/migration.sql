CREATE TABLE IF NOT EXISTS "OperatingExpense" (
  "id" TEXT PRIMARY KEY,
  "category" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "amount" DECIMAL(10,2) NOT NULL CHECK ("amount" > 0),
  "dueDate" DATE NOT NULL,
  "paidAt" TIMESTAMP(3),
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX IF NOT EXISTS "OperatingExpense_dueDate_idx" ON "OperatingExpense"("dueDate");
