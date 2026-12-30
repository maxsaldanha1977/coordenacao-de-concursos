import { test } from "node:test";
import assert from "node:assert/strict";
import { roomChanges, roomProgress } from "../src/app/features/operations/models/room-progress.ts";

const room = { id: "a", name: "Sala 10", location: "Bloco A", countsRegisteredAt: "2026-12-30" };
const event = { eventId: "e", name: "Prova", roomCount: 4, roomAlerts: [room], hasAlert: true };

test("separa eventos, locais e salas de mesmo nome e ordena sem mudar os alertas", () => {
  const rooms = [room, { ...room, id: "b", name: "Sala 2" }, { ...room, id: "c", location: "Bloco B" }];
  const [first, second] = roomProgress([{ ...event, roomAlerts: rooms, pendingRooms: [{ ...room, id: "d" }] }, { ...event, eventId: "e2", roomAlerts: [], roomCount: 0 }]);
  assert.deepEqual([first.total, first.registered, first.pending], [4, 3, 1]);
  assert.deepEqual(first.locations.map(g => g.rooms.map(r => r.name)), [["Sala 2", "Sala 10"], ["Sala 10"]]);
  assert.equal(first.pendingLocations[0].rooms[0].id, "d");
  assert.equal(rooms[0].id, "a");
  assert.deepEqual([second.total, second.registered, second.pending], [0, 0, 0]);
});

test("cada evento reúne os próprios totais e destinatários, inclusive após o envio", () => {
  const complete = { ...event, roomCount: 1, totals: { studentsPresent: 30 }, recipients: [{ userId: "r" }] };
  const sent = { ...complete, eventId: "outro", totals: { studentsPresent: 12 }, recipients: [] };
  const [a, b] = roomProgress([complete, sent]);
  assert.equal(a.totals.studentsPresent, 30);
  assert.equal(a.recipients[0].userId, "r");
  assert.equal(b.totals.studentsPresent, 12);
  assert.deepEqual(b.recipients, []);
});

test("avisa sobre novos registros e correções, sem repetir mensagens na atualização ou envio", () => {
  const blank = { ...event, roomAlerts: [] };
  assert.deepEqual(roomChanges([], [event]), []);
  assert.deepEqual(roomChanges([blank], [event]), ["Prova · Sala 10"]);
  const correction = { ...event, roomAlerts: [{ ...room, countsRegisteredAt: "2026-12-31" }] };
  assert.deepEqual(roomChanges([event], [correction]), ["Prova · Sala 10"]);
  assert.deepEqual(roomChanges([event], [{ ...event, recipients: [] }]), []);
  assert.deepEqual(roomChanges([event], []), []);
});

test("agrupa mudanças simultâneas por evento", () => {
  const batch = { ...event, roomAlerts: [room, { ...room, id: "b" }] };
  assert.deepEqual(roomChanges([{ ...event, roomAlerts: [] }], [batch]), ["Prova · 2 salas"]);
});
