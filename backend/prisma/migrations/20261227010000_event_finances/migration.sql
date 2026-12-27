CREATE TABLE "EventFunding" (
  "eventId" TEXT PRIMARY KEY REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "managementBudget" DECIMAL(12,2)
);

CREATE TABLE "EventExpense" (
  "id" TEXT PRIMARY KEY,
  "eventId" TEXT NOT NULL REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "description" TEXT NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reversedAt" TIMESTAMP(3)
);
CREATE INDEX "EventExpense_eventId_createdAt_idx" ON "EventExpense"("eventId", "createdAt");
