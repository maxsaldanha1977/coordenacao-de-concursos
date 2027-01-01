import { test } from "node:test";
import assert from "node:assert/strict";
import { visibleLogs } from "../src/app/features/administration/models/audit-log.ts";

const filters = { method: "PUT", start: "2026-12-01", end: "2026-12-31", actorId: "" };
const rows = [
  { action: "GET /events", createdAt: "2026-12-04T10:00:00Z" },
  { action: "POST /events", createdAt: "2026-12-05T12:00:00Z" },
  { action: "PUT /events/1", createdAt: "2026-11-30T23:59:59Z" },
  { action: "PUT /events/2", createdAt: "2026-12-01T00:00:00Z", actorId: "ana" },
  { action: "PUT /events/3", createdAt: "2026-12-31T23:59:59.999Z", actorId: null },
  { action: "PUT /events/4", createdAt: "2027-01-01T00:00:00Z" },
];

test("a tabela exibe somente PUT no período mesmo com uma resposta mista", () => {
  assert.deepEqual(visibleLogs(rows, filters), [rows[3], rows[4]]);
  assert.deepEqual(visibleLogs(rows, { ...filters, actorId: "ana" }), [rows[3]]);
  assert.deepEqual(visibleLogs(rows, { ...filters, actorId: "anonymous" }), [rows[4]]);
});

test("período incompleto ou invertido não exibe resultados anteriores", () => {
  assert.deepEqual(visibleLogs(rows, { ...filters, end: "" }), []);
  assert.deepEqual(visibleLogs(rows, { ...filters, end: "2026-11-01" }), []);
  assert.deepEqual(visibleLogs(rows, { start: "", end: "", method: "", actorId: "" }), rows);
});
