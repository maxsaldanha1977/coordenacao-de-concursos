BEGIN;
CREATE TYPE "FunctionCategory" AS ENUM ('FISCAL', 'APOIO');
ALTER TABLE "CoordinatorFunction" ADD COLUMN "category" "FunctionCategory" NOT NULL DEFAULT 'FISCAL';
COMMIT;
