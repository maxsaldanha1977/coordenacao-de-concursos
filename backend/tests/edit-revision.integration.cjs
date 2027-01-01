const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { PrismaClient } = require("@prisma/client");
const { reserve, startView } = require("../dist/repositories/edit-revision.repository");

if (!process.env.TEST_DATABASE_URL) throw Error("Use TEST_DATABASE_URL apontando para uma base de testes.");
const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
const prefix = randomUUID();
const a = prefix + "/1", b = prefix + "/2";
const conflict = error => error.getStatus?.() === 409 && error.getResponse().code === "EDIT_CONFLICT";

async function run() {
  const views = await Promise.all([startView(db), startView(db)]);
  const results = await Promise.allSettled(views.map(view => reserve(db, [b], view)));
  const winner = results.findIndex(result => result.status === "fulfilled");
  assert.notEqual(winner, -1);
  const other = 1 - winner;
  assert.ok(conflict(results[other].reason));
  const independent = await reserve(db, [a], views[other]);
  await independent(false);
  const during = await startView(db);
  await results[winner].value(true);
  await assert.rejects(reserve(db, [b], during), conflict);
  await assert.rejects(reserve(db, [a, b], views[other]), conflict);
  const retry = await reserve(db, [a], views[other]);
  await retry(true);
  const own = await reserve(db, [b], views[winner]);
  await own(true);
  const refresh = await reserve(db, [a, b, b], await startView(db));
  assert.equal(await refresh(true), 2);
  await assert.rejects(reserve(db, [b], views[winner]), conflict);
  const current = await startView(db);
  const failed = await reserve(db, [a], current);
  await failed(false);
  await assert.rejects(reserve(db, [a], views[other]), conflict);
  const abandoned = await reserve(db, [b], current);
  await db.$executeRaw`UPDATE "EditRevision" SET "expiresAt" = clock_timestamp() WHERE "resource" = ${b}`;
  await assert.rejects(reserve(db, [b], current), conflict);
  const recovered = await reserve(db, [b], await startView(db));
  assert.equal(await abandoned(true), 0);
  assert.equal(await recovered(true), 1);
  console.log("Concorrência, salas independentes, lote, falha e releitura validados.");
}

run().finally(async () => {
  await db.$executeRaw`DELETE FROM "EditRevision" WHERE "resource" IN (${a}, ${b})`;
  await db.$disconnect();
});
