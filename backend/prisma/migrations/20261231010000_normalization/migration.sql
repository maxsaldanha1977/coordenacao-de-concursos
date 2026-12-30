-- Aplicação atômica. Uma base nova recebe as tabelas pelo Prisma antes da segunda execução.
BEGIN;
SET LOCAL lock_timeout = '10s';
CREATE OR REPLACE FUNCTION check_assignment_scope() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT FROM "Participation" p
    JOIN "JobFunction" j ON j."eventId" = p."eventId"
    JOIN "Venue" v ON v."eventId" = p."eventId"
    JOIN "Floor" f ON f."venueId" = v.id
    JOIN "Space" s ON s."floorId" = f.id
    WHERE p.id = NEW."participationId" AND j.id = NEW."functionId" AND s.id = NEW."spaceId"
  ) THEN
    RAISE EXCEPTION 'Participação, função e ambiente devem pertencer ao mesmo evento.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DO $migration$
BEGIN
  IF to_regclass('"SubscriptionInvoice"') IS NULL THEN RETURN; END IF;

  IF NOT EXISTS (SELECT FROM pg_trigger WHERE tgrelid = '"Assignment"'::regclass AND tgname = 'assignment_scope') THEN
    IF EXISTS (
      SELECT FROM "Assignment" a JOIN "Participation" p ON p.id = a."participationId"
      JOIN "JobFunction" j ON j.id = a."functionId" JOIN "Space" s ON s.id = a."spaceId"
      JOIN "Floor" f ON f.id = s."floorId" JOIN "Venue" v ON v.id = f."venueId"
      WHERE p."eventId" <> j."eventId" OR p."eventId" <> v."eventId"
    ) THEN
      RAISE EXCEPTION 'Existem alocações entre eventos diferentes.';
    END IF;
    CREATE TRIGGER assignment_scope BEFORE INSERT OR UPDATE OF "participationId", "functionId", "spaceId"
      ON "Assignment" FOR EACH ROW EXECUTE FUNCTION check_assignment_scope();
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema()
             AND table_name = 'Assignment' AND column_name = 'additionalTime') THEN
    LOCK TABLE "Assignment", "Space", "EventAssistant", "EventAssistantFloor",
      "SubscriptionInvoice", "User" IN SHARE ROW EXCLUSIVE MODE;

    IF EXISTS (SELECT 1 FROM "Assignment" a JOIN "Space" s ON s.id = a."spaceId"
               WHERE a."additionalTime" <> s."hasAdditionalTime") THEN
      RAISE EXCEPTION 'Tempo adicional divergente. Revise as alocações antes de migrar.';
    END IF;
    IF EXISTS (SELECT 1 FROM "User" u WHERE u."subscriptionPaidUntil" IS NOT NULL AND
        u."subscriptionPaidUntil" IS DISTINCT FROM (SELECT max(i."periodEnd") FROM "SubscriptionInvoice" i
        WHERE i."coordinatorId" = u.id AND i."paidAt" IS NOT NULL)) THEN
      RAISE EXCEPTION 'Validade sem respaldo em mensalidade paga. Concilie antes de migrar.';
    END IF;
    IF EXISTS (SELECT 1 FROM "EventAssistant" a WHERE a."allFloors" AND a."floorId" IS NOT NULL) THEN
      RAISE EXCEPTION 'Há assistente com todos os andares e andar individual. Revise o escopo.';
    END IF;
    INSERT INTO "EventAssistantFloor" ("eventId","userId","floorId")
    SELECT "eventId","userId","floorId" FROM "EventAssistant" WHERE "floorId" IS NOT NULL
    ON CONFLICT DO NOTHING;
    ALTER TABLE "EventAssistant" DROP COLUMN "floorId";
    ALTER TABLE "Assignment" DROP COLUMN "additionalTime";
    ALTER TABLE "User" DROP COLUMN "subscriptionPaidUntil";
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema()
             AND table_name = 'SubscriptionInvoice' AND column_name = 'periodEnd') THEN
    IF EXISTS (SELECT FROM "SubscriptionInvoice" WHERE "periodEnd" <> "periodStart" + interval '1 month') THEN
      RAISE EXCEPTION 'Há cobranças fora da regra mensal. Concilie os períodos antes da migração.';
    END IF;
    ALTER TABLE "SubscriptionInvoice" DROP COLUMN "periodEnd";
  END IF;

  CREATE TABLE IF NOT EXISTS "AdditionalExamDay" (
    "eventId" TEXT NOT NULL REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "date" DATE NOT NULL,
    "shifts" JSONB NOT NULL,
    PRIMARY KEY ("eventId", "date")
  );
  IF EXISTS (SELECT FROM "Event" WHERE "scheduleDetails" ? 'additionalDays') THEN
    LOCK TABLE "Event" IN SHARE ROW EXCLUSIVE MODE;
    INSERT INTO "AdditionalExamDay" ("eventId", "date", shifts)
    SELECT e.id, (day->>'date')::date, day - 'date'
    FROM "Event" e CROSS JOIN LATERAL jsonb_array_elements(
      nullif(e."scheduleDetails"->'additionalDays','null'::jsonb)
    ) AS day;
    IF EXISTS (SELECT FROM "AdditionalExamDay" d JOIN "Event" e ON e.id = d."eventId"
               WHERE e.date IS NULL OR d.date <= e.date::date) THEN
      RAISE EXCEPTION 'Dia adicional inválido. Revise a ordem das datas de prova.';
    END IF;
    UPDATE "Event" SET "scheduleDetails" = "scheduleDetails" - 'additionalDays'
      WHERE "scheduleDetails" ? 'additionalDays';
  END IF;
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid = '"Event"'::regclass AND conname = 'schedule_days_separate') THEN
    ALTER TABLE "Event" ADD CONSTRAINT schedule_days_separate CHECK (NOT ("scheduleDetails" ? 'additionalDays'));
  END IF;

  DROP INDEX IF EXISTS "SubscriptionInvoice_coordinatorId_periodStart_idx";
  CREATE UNIQUE INDEX IF NOT EXISTS "Building_id_venueId_key" ON "Building" ("id","venueId");
  CREATE UNIQUE INDEX IF NOT EXISTS "Sector_id_floorId_key" ON "Sector" ("id","floorId");
  CREATE UNIQUE INDEX IF NOT EXISTS "JobFunction_eventId_coordinatorFunctionId_key"
    ON "JobFunction" ("eventId","coordinatorFunctionId");

  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid = '"Floor"'::regclass AND conname = 'Floor_buildingId_venueId_fkey') THEN
    ALTER TABLE "Floor" ADD CONSTRAINT "Floor_buildingId_venueId_fkey"
      FOREIGN KEY ("buildingId","venueId") REFERENCES "Building" ("id","venueId") ON DELETE CASCADE ON UPDATE NO ACTION;
    ALTER TABLE "Floor" DROP CONSTRAINT IF EXISTS "Floor_buildingId_fkey";
  END IF;
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid = '"Space"'::regclass AND conname = 'Space_sectorId_floorId_fkey') THEN
    ALTER TABLE "Space" ADD CONSTRAINT "Space_sectorId_floorId_fkey"
      FOREIGN KEY ("sectorId","floorId") REFERENCES "Sector" ("id","floorId") ON DELETE CASCADE ON UPDATE NO ACTION;
    ALTER TABLE "Space" DROP CONSTRAINT IF EXISTS "Space_sectorId_fkey";
  END IF;
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid = '"NotificationDelivery"'::regclass AND conname = 'NotificationDelivery_eventId_fkey') THEN
    ALTER TABLE "NotificationDelivery" ADD CONSTRAINT "NotificationDelivery_eventId_fkey"
      FOREIGN KEY ("eventId") REFERENCES "Event" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid = '"NotificationDelivery"'::regclass AND conname = 'NotificationDelivery_userId_fkey') THEN
    ALTER TABLE "NotificationDelivery" ADD CONSTRAINT "NotificationDelivery_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid = '"SubscriptionInvoice"'::regclass AND conname = 'invoice_month') THEN
    ALTER TABLE "SubscriptionInvoice" ADD CONSTRAINT invoice_month CHECK (
      "periodStart" = date_trunc('month', "periodStart")
      AND amount > 0 AND amount <> 'NaN'::numeric);
  END IF;
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid = '"Space"'::regclass AND conname = 'space_capacity') THEN
    ALTER TABLE "Space" ADD CONSTRAINT space_capacity CHECK ("requiredStaff" >= 0 AND "studentCapacity" >= 0);
  END IF;
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid = '"JobFunction"'::regclass AND conname = 'job_split') THEN
    ALTER TABLE "JobFunction" ADD CONSTRAINT job_split CHECK ("rpaFirstAmount" IS NULL OR "rpaFirstPercent" IS NULL);
  END IF;
END;
$migration$;
COMMIT;
