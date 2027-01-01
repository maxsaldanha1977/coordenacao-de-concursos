import { ConflictException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { Db } from "./database.repository";

export const editHeader = "X-Edit-View";

export async function assignmentMember(db: Db, eventId: string, id: string) {
  const assignment = await db.assignment.findFirst({
    where: { id, participation: { eventId } },
    select: { participation: { select: { userId: true } } },
  });
  return assignment && "events/" + encodeURIComponent(eventId) + "/participants/" +
    encodeURIComponent(assignment.participation.userId);
}

export async function startView(db: Db) {
  const [row] = await db.$queryRaw<{ revision: bigint }[]>`
    SELECT (extract(epoch FROM clock_timestamp()) * 1000000)::bigint AS revision`;
  return row.revision + "." + randomUUID();
}

export async function reserve(db: Db, resources: string[], view: string) {
  const claim = randomUUID();
  const keys = [...new Set(resources)].sort();
  const revision = BigInt(view.split(".")[0]);
  // Uma transação curta reserva o lote inteiro antes de chamar os serviços.
  await db.$transaction(async tx => {
    const count = await tx.$executeRaw`
      INSERT INTO "EditRevision" AS current_edit ("resource", "claim", "expiresAt")
      SELECT key, ${claim}, clock_timestamp() + interval '10 minutes'
      FROM unnest(ARRAY[${Prisma.join(keys)}]::text[]) AS key ORDER BY key
      ON CONFLICT ("resource") DO UPDATE
      SET "claim" = EXCLUDED."claim", "expiresAt" = EXCLUDED."expiresAt"
      WHERE (current_edit."claim" IS NULL OR (current_edit."expiresAt" < clock_timestamp()
        AND (extract(epoch FROM current_edit."expiresAt") * 1000000)::bigint < ${revision}::bigint))
        AND (current_edit."writer" = ${view}
          OR current_edit."revision" < ${revision}::bigint)`;
    if (count !== keys.length) {
      throw new ConflictException({
        code: "EDIT_CONFLICT",
        message: "Outra tela está salvando ou já alterou este registro. Copie suas alterações, recarregue a página e confira os dados antes de salvar novamente.",
      });
    }
  });
  return async (saved: boolean) => {
    if (!saved) {
      await db.$executeRaw`
        DELETE FROM "EditRevision" WHERE "resource" IN (${Prisma.join(keys)})
          AND "claim" = ${claim} AND "revision" = 0`;
    }
    const completed = saved ? Prisma.sql`
      "revision" = (extract(epoch FROM clock_timestamp()) * 1000000)::bigint,
      "writer" = ${view},` : Prisma.empty;
    return db.$executeRaw`
      UPDATE "EditRevision" SET ${completed} "claim" = NULL, "expiresAt" = NULL
      WHERE "resource" IN (${Prisma.join(keys)}) AND "claim" = ${claim}`;
  };
}
