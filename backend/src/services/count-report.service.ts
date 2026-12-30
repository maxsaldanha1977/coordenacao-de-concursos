import { ConflictException, ForbiddenException } from "@nestjs/common";
import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import type { SendCountReportDto } from "../models/team.dto";
import { claimReport, coordinatorCountReports, findCountReportData, releaseReport } from "../repositories/event-board.repository";
import { findFirstEventForUpdate } from "../repositories/events.repository";
import { hasRoomCounts } from "../utils/coordination-actions";
import { connectedNoticeSender } from "./notice-delivery.service";
import { whatsappRecipient } from "./whatsapp-invitations.service";

type ReportEvent = Awaited<ReturnType<typeof coordinatorCountReports>>[number];
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

export async function previewCountReport(db: Prisma.TransactionClient, eventId: string) {
  return summarize(await findCountReportData(db, eventId));
}

function summarize(event: Pick<ReportEvent, "venues">) {
  const rooms = event.venues.flatMap(v => v.floors.flatMap(f => f.spaces));
  const registered = rooms.filter(hasRoomCounts).length;
  if (!rooms.length || registered < rooms.length)
    return { status: "pending" as const, registered, rooms: rooms.length };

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
  return { status: "ready" as const, totals, summary: rows.map(([label, value]) => `${label}: ${value}`).join("\n") };
}

function pendingReport(event: ReportEvent, report: Extract<ReturnType<typeof summarize>, { status: "ready" }>) {
  const delivered = { ...(event.countReportState?.delivered as Record<string, string>) };
  const fingerprint = hash(report.summary);
  const missingContact = !event.boardMembers.length || event.boardMembers.some(({ user }) => !whatsappRecipient(user.phone));
  const recipients = event.boardMembers.flatMap(({ user }) => {
    const phone = whatsappRecipient(user.phone);
    if (!phone || delivered[hash(phone)] === fingerprint) return [];
    const version = hash(JSON.stringify([event.id, event.name, event.date, fingerprint, user.id, phone]));
    return [{ userId: user.id, name: user.name, phone, version }];
  });
  if (!recipients.length && !missingContact) return null;
  return { ...report, missingContact, recipients, delivered, fingerprint };
}

export async function listCountAlerts(db: Prisma.TransactionClient, coordinatorId: string, includeProgress = false) {
  const events = await coordinatorCountReports(db, coordinatorId);
  return events.flatMap(event => {
    const summary = summarize(event);
    const report = summary.status === "ready" ? pendingReport(event, summary) : null;

    const rooms = event.venues.flatMap(venue => venue.floors.flatMap(floor =>
      floor.spaces.map(room => ({
        ...room,
        location: [venue.name, floor.building?.name, floor.name].filter(Boolean).join(" · "),
      })),
    ));
    const pendingRooms = rooms.filter(room => !hasRoomCounts(room)).map(({ id, name, location }) => ({ id, name, location }));
    const roomAlerts = rooms.filter(hasRoomCounts).sort((a, b) => Number(b.countsRegisteredAt) - Number(a.countsRegisteredAt));
    const hasAlert = roomAlerts.length > 0 && (summary.status === "pending" || !!report);
    if (!includeProgress && !hasAlert) return [];
    return [{
      eventId: event.id, name: event.name, date: event.date,
      ...(includeProgress ? { hasAlert, pendingRooms } : {}),
      roomAlerts, roomCount: summary.status === "pending" ? summary.rooms : roomAlerts.length,
      totals: summary.status === "ready" ? summary.totals : null, missingContact: report?.missingContact ?? false,
      recipients: report?.recipients.map(({ userId, name, version }) => ({ userId, name, version })) ?? [],
    }];
  });
}

export async function deliverCountReport(db: Prisma.TransactionClient, coordinatorId: string, eventId: string, body: SendCountReportDto) {
  const owned = await findFirstEventForUpdate(db, eventId, coordinatorId);
  if (!owned) throw new ForbiddenException("Evento indisponível para envio.");
  const lockedAt = await claimReport(db, eventId);
  if (!lockedAt) throw new ConflictException("Já há um envio em andamento neste evento.");
  let delivered: Record<string, string> | undefined;
  try {
    const [event] = await coordinatorCountReports(db, coordinatorId, eventId);
    if (!event) throw new ConflictException("O evento não está mais em andamento.");
    const summary = summarize(event);
    if (summary.status !== "ready")
      throw new ConflictException("Preencha os quantitativos de todas as salas de aplicação do evento antes de enviar à banca.");
    const report = pendingReport(event, summary);
    const recipient = report?.recipients.find(r => r.userId === body.userId && r.version === body.version);
    if (!report || !recipient)
      throw new ConflictException("Os dados mudaram ou os totais já foram enviados. Confira o alerta atualizado.");
    const send = await connectedNoticeSender(coordinatorId, event.coordinator.whatsappSenderPhone, db, "Relatório de presença");
    const date = event.date?.toLocaleDateString("pt-BR", { timeZone: "UTC" }) ?? "A definir";
    await send(recipient.phone, [
      "*Relatório de presença*", `Evento: ${event.name}`, `Data: ${date}`,
      `Coordenador: ${event.coordinator.name}`, "", report.summary,
    ].join("\n"));
    delivered = { ...report.delivered, [hash(recipient.phone)]: report.fingerprint };
    return { sent: true };
  } finally {
    await releaseReport(db, eventId, lockedAt, delivered);
  }
}
