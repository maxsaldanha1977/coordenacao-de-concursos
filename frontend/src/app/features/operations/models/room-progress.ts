import type { CountAlert } from "./room-counts";

const byName = new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" });

function groupRooms(list: NonNullable<CountAlert["pendingRooms"]>) {
  const groups = new Map<string, { id: string; name: string }[]>();
  for (const { id, name, location } of list) {
    const rooms = groups.get(location) ?? [];
    rooms.push({ id, name });
    groups.set(location, rooms);
  }
  return Array.from(groups, ([name, rooms]) => ({
    name, rooms: rooms.sort((a, b) => byName.compare(a.name, b.name)),
  })).sort((a, b) => byName.compare(a.name, b.name));
}

export function roomProgress(events: CountAlert[]) {
  return events.map(event => {
    const registered = event.roomAlerts.length;
    return {
      id: event.eventId, name: event.name, date: event.date,
      totals: event.totals, recipients: event.recipients, missingContact: event.missingContact,
      total: event.roomCount, registered, pending: event.roomCount - registered,
      locations: groupRooms(event.roomAlerts),
      pendingLocations: groupRooms(event.pendingRooms ?? []),
    };
  });
}

export function roomChanges(previous: CountAlert[], current: CountAlert[]) {
  const before = new Map(previous.map(event => [event.eventId, event]));
  return current.flatMap(event => {
    const old = before.get(event.eventId);
    if (!old) return [];
    const versions = new Map(old.roomAlerts.map(room => [room.id, room.countsRegisteredAt]));
    const changed = event.roomAlerts.filter(room => versions.get(room.id) !== room.countsRegisteredAt);
    const removed = old.roomAlerts.length > event.roomAlerts.length;
    if (!changed.length && !removed && old.roomCount === event.roomCount) return [];
    const detail = changed.length === 1 ? changed[0].name
      : changed.length ? `${changed.length} salas` : "Mapa de salas";
    return [`${event.name} · ${detail}`];
  });
}
