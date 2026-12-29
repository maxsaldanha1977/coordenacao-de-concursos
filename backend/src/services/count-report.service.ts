import { countReportPdf } from "../utils/count-report-pdf";
import type { Prisma } from "@prisma/client";
import { findCountReportData } from "../repositories/event-board.repository";
import { hasRoomCounts } from "../utils/coordination-actions";

export async function previewCountReport(db: Prisma.TransactionClient, eventId: string) {
  const event = await findCountReportData(db, eventId);
  const rooms = event.venues.flatMap(v => v.floors.flatMap(f => f.spaces));
  const registered = rooms.filter(hasRoomCounts).length;
  if (!rooms.length || registered < rooms.length)
    return { status: "pending", registered, rooms: rooms.length };

  const totals = { studentsPresent: 0, studentsAbsent: 0, studentsIncluded: 0, studentsTransferred: 0 };
  for (const room of rooms) {
    totals.studentsPresent += room.studentsPresent;
    totals.studentsAbsent += room.studentsAbsent;
    totals.studentsIncluded += room.studentsIncluded;
    totals.studentsTransferred += room.studentsTransferred;
  }
  const rows: [string, number][] = [
    ["Presentes", totals.studentsPresent],
    ["Ausentes", totals.studentsAbsent],
    ["Transferências", totals.studentsTransferred],
    ["Inclusões", totals.studentsIncluded],
  ];
  const pdf = await countReportPdf(rows);
  return { status: "ready", pdf };
}
