import type { CountAlert } from "./room-counts";

type Room = CountAlert["roomAlerts"][number];
export type ReadState = Record<string, { version: string; cleared: boolean }>;

export function alertStorageKey(coordinatorId: string) {
  return `count-alerts:${coordinatorId}`;
}

export function roomKey(eventId: string, room: Room) {
  return `${eventId}:${room.id}`;
}

export function visibleCountAlerts(alerts: CountAlert[], state: ReadState) {
  return alerts.flatMap(alert => {
    if (alert.hasAlert === false) return [];
    const visibleRooms = alert.roomAlerts.flatMap(room => {
      const entry = state[roomKey(alert.eventId, room)];
      const read = entry?.version === room.countsRegisteredAt;
      return read && entry.cleared ? [] : [{ ...room, read }];
    });
    if (!visibleRooms.length && !alert.totals) return [];
    return [{ ...alert, visibleRooms, readCount: visibleRooms.filter(room => room.read).length }];
  });
}

export function clearReadRooms(alert: CountAlert, state: ReadState): ReadState {
  const next = { ...state };
  for (const room of alert.roomAlerts) {
    const key = roomKey(alert.eventId, room);
    if (next[key]?.version === room.countsRegisteredAt)
      next[key] = { ...next[key], cleared: true };
  }
  return next;
}
