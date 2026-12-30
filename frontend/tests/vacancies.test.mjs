import { test } from "node:test";
import assert from "node:assert/strict";
import { withVacancies } from "../src/app/features/operations/models/vacancies.ts";

test("oculta ambientes lotados e sem vagas, mantendo a alocação atual na edição", () => {
  const spaces = [0, 1, 2].map(requiredStaff => ({ id: String(requiredStaff), requiredStaff, type: "SALA" }));
  const members = [{ userId: "a", assignments: [{ spaceId: "1" }] }];
  assert.deepEqual(withVacancies(spaces, members), [spaces[2]]);
  assert.deepEqual(withVacancies(spaces, members, "a"), spaces.slice(1));
});
