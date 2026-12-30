import { test } from "node:test";
import assert from "node:assert/strict";
import { venueChoices, searchVenues } from "../src/app/features/operations/models/venue-clone.ts";

const venue = { id: "v", name: "Colégio Central", address: "Rua São João", buildings: [{}], floors: [{ spaces: [{}, {}] }] };
const event = { id: "e", coordinatorId: "c", date: "2026-06-01", name: "Seleção", venues: [venue] };

test("lista somente unidades de outros eventos do mesmo coordenador e conta cada ambiente uma vez", () => {
  const choices = venueChoices([event, { ...event, id: "destino" }, { ...event, coordinatorId: "outro" },
    { ...event, id: "sem", venues: [] }], "destino", "c");
  assert.equal(choices.length, 1);
  assert.equal(choices[0].spaces, 2);
  assert.equal(choices[0].floors, 1);
  assert.equal(choices[0].buildings, 1);
});

test("ordena unidades recentes primeiro e encontra por local, endereço ou evento sem acentos", () => {
  const choices = venueChoices([{ ...event, date: null, venues: [{ ...venue, id: "outra" }] }, event], "novo", "c");
  assert.deepEqual(choices.map(v => v.id), ["v", "outra"]);
  for (const text of ["colegio", "sao joao", "SELECAO"]) assert.equal(searchVenues(choices, text).length, 2);
  assert.deepEqual(searchVenues(choices, "inexistente"), []);
});
