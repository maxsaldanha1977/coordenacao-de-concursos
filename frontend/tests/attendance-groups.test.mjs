import test from "node:test";
import assert from "node:assert/strict";
import { attendanceCategory, attendanceGroups } from "../src/app/features/operations/models/attendance-groups.ts";

test("todos começam presentes, exceto faltas confirmadas", () => {
  const members = [
    { attendance: "NAO_REGISTRADO", rsvpConfirmedFor: "2026-12-20" },
    { attendance: "PRESENTE" }, { attendance: "FALTOU" }, {},
  ];
  const groupIds = () => Object.values(attendanceGroups(members)).map(group => group.map(m => members.indexOf(m)));
  assert.deepEqual(groupIds(), [[0, 1, 3], [2]]);
  members[0].attendance = "PRESENTE";
  members[1].attendance = "FALTOU";
  members[2].attendance = "NAO_REGISTRADO";
  assert.deepEqual(groupIds(), [[0, 2, 3], [1]]);
  assert.deepEqual(attendanceGroups([]), { present: [], absent: [] });
});

test("a designação de assistente prevalece sobre alocação, convite e categoria padrão", () => {
  const jobs = [{ id: "limpeza", coordinatorFunction: { category: "APOIO" } }];
  const invitedFunction = { id: "limpeza" };
  const member = { invitedFunction, assignments: [{ function: { id: "sala" } }] };
  assert.equal(attendanceCategory({}, false), "Fiscal");
  assert.equal(attendanceCategory({ invitedFunction }, false, jobs), "Apoio");
  assert.equal(attendanceCategory(member, false, jobs), "Fiscal");
  member.assignments[0].function = invitedFunction;
  assert.equal(attendanceCategory(member, false, jobs), "Apoio");
  assert.equal(attendanceCategory(member, true, jobs), "Assistente da coordenação");
});
