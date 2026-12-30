import type { CountAlert } from "./room-counts";

const byName = new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" });

export function roomProgress(events: CountAlert[]) {
  return events.map(event => {
    const groups = new Map<string, { id: string; name: string }[]>();
    for (const { id, name, location } of event.roomAlerts) {
      const rooms = groups.get(location) ?? [];
      rooms.push({ id, name });
      groups.set(location, rooms);
    }
    const registered = event.roomAlerts.length;
    return {
      id: event.eventId, name: event.name, date: event.date,
      total: event.roomCount, registered, pending: event.roomCount - registered,
      locations: Array.from(groups, ([name, rooms]) => ({
        name, rooms: rooms.sort((a, b) => byName.compare(a.name, b.name)),
      })).sort((a, b) => byName.compare(a.name, b.name)),
    };
  });
}
