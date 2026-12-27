import test from "node:test";
import assert from "node:assert/strict";
import { overviewAbsences } from "../src/app/features/dashboard/models/overview-absences.ts";

test("a visão geral oculta faltas pelo status do evento e preserva a lista de pagamentos", () => {
  const closed = { event: "A", operationStatus: "ENCERRADO", date: "2030-01-01" };
  const active = { event: "B", operationStatus: "EM_ANDAMENTO", date: "2020-01-01" };
  const planned = { event: "C", operationStatus: "NAO_INICIADO", date: null };
  const rows = [planned, closed, active];
  assert.deepEqual(overviewAbsences(rows), [active, planned]);
  assert.deepEqual(rows, [planned, closed, active]);
  assert.deepEqual(overviewAbsences([closed]), []);
});
