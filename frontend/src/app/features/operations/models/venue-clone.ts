interface SourceEvent {
  id: string;
  coordinatorId: string;
  name: string;
  date: string | null;
  venues?: {
    id: string;
    name: string;
    address: string | null;
    buildings: unknown[];
    floors: { spaces: unknown[] }[];
  }[];
}

export function venueChoices(events: SourceEvent[], targetId: string, coordinatorId: string) {
  return events
    .filter(event => event.id !== targetId && event.coordinatorId === coordinatorId)
    .flatMap(event => (event.venues ?? []).map(venue => ({
      id: venue.id,
      name: venue.name,
      address: venue.address,
      eventName: event.name,
      date: event.date,
      buildings: venue.buildings.length,
      floors: venue.floors.length,
      spaces: venue.floors.reduce((total, floor) => total + floor.spaces.length, 0),
    })))
    .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || a.name.localeCompare(b.name, "pt-BR"));
}

export type VenueChoice = ReturnType<typeof venueChoices>[number];

export function searchVenues(choices: VenueChoice[], query: string) {
  const normalize = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const term = normalize(query.trim());
  return choices.filter(item => normalize([item.name, item.eventName, item.address].join(" ")).includes(term));
}
