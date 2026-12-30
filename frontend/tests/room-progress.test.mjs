import { test } from "node:test";
import assert from "node:assert/strict";
import { roomProgress } from "../src/app/features/operations/models/room-progress.ts";
import { visibleCountAlerts } from "../src/app/features/operations/models/count-alert-read.ts";

const room = { id: "a", name: "Sala 10", location: "Bloco A", countsRegisteredAt: "2026-12-30" };
const event = { eventId: "e", name: "Prova", roomCount: 4, roomAlerts: [room], hasAlert: true };

test("separa eventos, locais e salas de mesmo nome e ordena sem mudar os alertas", () => {
  const rooms = [room, { ...room, id: "b", name: "Sala 2" }, { ...room, id: "c", location: "Bloco B" }];
  const [first, second] = roomProgress([{ ...event, roomAlerts: rooms }, { ...event, eventId: "e2", roomAlerts: [], roomCount: 0 }]);
  assert.deepEqual([first.total, first.registered, first.pending], [4, 3, 1]);
  assert.deepEqual(first.locations.map(g => g.rooms.map(r => r.name)), [["Sala 2", "Sala 10"], ["Sala 10"]]);
  assert.equal(rooms[0].id, "a");
  assert.deepEqual([second.total, second.registered, second.pending], [0, 0, 0]);
});

test("o progresso sobrevive à limpeza dos alertas e ao envio sem reabrir notificações", () => {
  const state = { "e:a": { version: room.countsRegisteredAt, cleared: true } };
  assert.deepEqual(visibleCountAlerts([event], state), []);
  assert.equal(roomProgress([event])[0].registered, 1);
  const sent = { ...event, hasAlert: false, roomCount: 1 };
  assert.deepEqual(visibleCountAlerts([sent], {}), []);
  assert.equal(roomProgress([sent])[0].pending, 0);
});
