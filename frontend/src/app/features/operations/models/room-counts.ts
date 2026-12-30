type Counts = Partial<Record<
  "studentsPresent" | "studentsAbsent" | "studentsIncluded" | "studentsTransferred", number
>>;

interface Space extends Counts { id: string; name: string; type: string }
interface Floor { name: string; spaces?: Space[]; sectors?: { spaces: Space[] }[] }
export interface CountVenue {
  name: string;
  buildings?: { name: string; floors: Floor[] }[];
  floors?: Floor[];
}

export function parseRoomCountInput(raw: string | undefined): number | null {
  if (!raw?.trim()) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value >= 0 && value <= 2147483647 ? value : null;
}

export function roomOccupancy(room: Counts) {
  return Number(room.studentsPresent || 0) + Number(room.studentsAbsent || 0)
    + Number(room.studentsIncluded || 0) - Number(room.studentsTransferred || 0);
}

export function roomCountError(initial: number, counts: Counts): string | null {
  const classified = Number(counts.studentsPresent ?? 0) + Number(counts.studentsAbsent ?? 0);
  if (classified !== initial)
    return `presentes e ausentes somam ${classified}, mas devem somar ${initial} (total inicial de candidatos).`;
  if (roomOccupancy(counts) < 0)
    return `as transferências não podem superar ${initial + Number(counts.studentsIncluded ?? 0)} candidatos (total inicial mais inclusões).`;
  return null;
}

export function roomReport(venues: CountVenue[]) {
  const rows = [];
  const seen = new Set<string>();
  const totals = { present: 0, absent: 0, included: 0, transferred: 0, total: 0 };
  for (const venue of venues) {
    const buildings = venue.buildings?.length ? venue.buildings : [{ name: "", floors: venue.floors ?? [] }];
    for (const building of buildings) {
      for (const floor of building.floors ?? []) {
        const spaces = floor.spaces?.length ? floor.spaces : (floor.sectors ?? []).flatMap(s => s.spaces);
        for (const space of spaces) {
          if (space.type !== "SALA" || seen.has(space.id)) continue;
          seen.add(space.id);
          const row = {
            id: space.id,
            location: [venue.name, building.name, floor.name].filter(Boolean).join(" · "),
            name: space.name,
            present: Number(space.studentsPresent || 0),
            absent: Number(space.studentsAbsent || 0),
            included: Number(space.studentsIncluded || 0),
            transferred: Number(space.studentsTransferred || 0),
            total: roomOccupancy(space),
          };
          rows.push(row);
          totals.present += row.present;
          totals.absent += row.absent;
          totals.included += row.included;
          totals.transferred += row.transferred;
          totals.total += row.total;
        }
      }
    }
  }
  const order = new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" });
  rows.sort((a, b) => order.compare(a.location, b.location) || order.compare(a.name, b.name));
  return { rows, totals };
}

export interface CountRecipient {
  userId: string;
  name: string;
  version: string;
}

export interface CountAlert {
  hasAlert: boolean;
  eventId: string;
  name: string;
  date: string | null;
  roomCount: number;
  pendingRooms?: { id: string; name: string; location: string }[];
  roomAlerts: (Required<Counts> & {
    id: string; name: string; location: string; countsRegisteredAt: string;
  })[];
  totals: Required<Counts> | null;
  recipients: CountRecipient[];
  missingContact: boolean;
}

export type CountReport =
  | { status: "pending"; registered: number; rooms: number }
  | { status: "ready"; totals: Required<Counts> }
  | { status: "unavailable" };

export function countReportAlert(report: CountReport) {
  const title = "Quantitativos registrados";
  if (report.status === "pending") return {
    icon: "info" as const, title,
    text: `${report.registered} de ${report.rooms} salas registradas. O envio à banca aguarda as demais salas.`,
  };
  if (report.status === "unavailable") return {
    icon: "warning" as const, title,
    text: "Os dados foram salvos, mas não foi possível conferir os totais. Verifique o registro das salas.",
  };
  return {
    icon: "success" as const, title,
    text: "Todas as salas foram registradas. Durante o evento, o coordenador pode revisar os totais e enviá-los à banca na Visão Geral.",
  };
}
