import { test } from "node:test";
import assert from "node:assert/strict";
import { alertStorageKey, clearReadRooms, roomKey, visibleCountAlerts } from "../src/app/features/operations/models/count-alert-read.ts";

const first = { id: "1", countsRegisteredAt: "2026-12-29T10:00:00Z" };
const second = { ...first, id: "2" };
const alert = { eventId: "evento", roomAlerts: [first, second], totals: null };
const state = { [roomKey(alert.eventId, first)]: { version: first.countsRegisteredAt, cleared: false } };

test("limpa apenas as salas lidas do evento e preserva o progresso", () => {
  const [before] = visibleCountAlerts([alert], state);
  assert.equal(before.readCount, 1);
  const cleared = clearReadRooms(alert, state);
  const [after] = visibleCountAlerts([alert], JSON.parse(JSON.stringify(cleared)));
  assert.deepEqual(after.visibleRooms.map(room => room.id), ["2"]);
  assert.equal(after.roomAlerts.length, 2);
  assert.equal(after.readCount, 0);
  assert.equal(visibleCountAlerts([{ ...alert, eventId: "outro" }], cleared)[0].visibleRooms.length, 2);
  assert.notEqual(alertStorageKey("ana"), alertStorageKey("bia"));
});

test("correção da sala reaparece como não lida", () => {
  const corrected = { ...first, countsRegisteredAt: "2026-12-29T10:01:00Z" };
  const [updated] = visibleCountAlerts([{ ...alert, roomAlerts: [corrected] }], clearReadRooms(alert, state));
  assert.equal(updated.visibleRooms[0].read, false);
});

test("limpar o último alerta preserva os totais e o envio manual", () => {
  const partial = { ...alert, roomAlerts: [first] };
  const cleared = clearReadRooms(partial, state);
  assert.deepEqual(visibleCountAlerts([partial], cleared), []);
  const complete = { ...partial, totals: { studentsPresent: 20 }, recipients: [{ userId: "r" }] };
  const [result] = visibleCountAlerts([complete], cleared);
  assert.deepEqual(result.visibleRooms, []);
  assert.deepEqual(result.recipients, complete.recipients);
  assert.deepEqual(result.totals, complete.totals);
});
