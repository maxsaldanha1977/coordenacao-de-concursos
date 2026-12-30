jest.mock("../dist/services/notice-delivery.service", () => ({ connectedNoticeSender: jest.fn() }));
const { connectedNoticeSender } = require("../dist/services/notice-delivery.service");
const { previewCountReport, listCountAlerts, deliverCountReport } = require("../dist/services/count-report.service");
const { EventsService } = require("../dist/services/events.service");

const zero = { studentCapacity: 0, studentsPresent: 0, studentsAbsent: 0, studentsIncluded: 0, studentsTransferred: 0 };
function database(lastRoom) {
  return { event: { findUniqueOrThrow: jest.fn().mockResolvedValue({
    venues: [{ name: "Escola", floors: [
      { name: "Térreo", spaces: [{ ...zero, id: "s1", name: "Sala 1", countsRegisteredAt: new Date(), studentCapacity: 23, studentsPresent: 20, studentsAbsent: 3 }] },
      { name: "Andar 1", spaces: [lastRoom] },
    ] }],
  }) } };
}

test.each([
  zero,
  { ...zero, studentCapacity: 5, studentsPresent: 5 },
  { ...zero, countsRegisteredAt: new Date(), studentCapacity: 10, studentsPresent: 11 },
])("aguarda o registro válido da última sala para liberar os totais", async room => {
  expect(await previewCountReport(database(room), "event")).toEqual({ status: "pending", registered: 1, rooms: 2 });
});

function fixture() {
  const room = { ...zero, id: "s2", name: "Sala 2", countsRegisteredAt: new Date() };
  const db = database(room);
  const state = { delivered: {} };
  const event = {
    id: "e", name: "Concurso", coordinator: { name: "Ana", whatsappSenderPhone: "5511912345678" },
    countReportState: state,
    boardMembers: [{ user: { id: "r", name: "Bia", phone: "11912345678" } }],
  };
  db.event.findFirst = jest.fn().mockResolvedValue({ id: "e" });
  db.event.findMany = jest.fn(async () => [{ ...event, ...await db.event.findUniqueOrThrow() }]);
  db.countReportState = {
    createMany: jest.fn(),
    updateMany: jest.fn(async ({ data }) => {
      if (data.delivered) state.delivered = data.delivered;
      return { count: 1 };
    }),
  };
  return { db, event, room };
}
const send = jest.fn();
beforeEach(() => {
  jest.clearAllMocks();
  connectedNoticeSender.mockResolvedValue(send);
});

test("a conclusão alerta apenas a coordenação e o envio manual considera cada representante", async () => {
  const { db, event, room } = fixture();
  event.boardMembers.push({ user: { id: "r2", name: "Leo", phone: "11912345679" } });
  const preview = await previewCountReport(db, "e");
  expect(preview.status).toBe("ready");
  expect(preview).not.toHaveProperty("pdf");
  const [alert] = await listCountAlerts(db, "coord");
  expect(db.event.findMany.mock.calls[0][0].where).toMatchObject({ coordinatorId: "coord", operationStatus: "EM_ANDAMENTO" });
  expect(alert.totals).toEqual({ studentsPresent: 20, studentsAbsent: 3, studentsIncluded: 0, studentsTransferred: 0 });
  expect(connectedNoticeSender).not.toHaveBeenCalled();
  const [first, second] = alert.recipients;
  expect(first).not.toHaveProperty("phone");
  await deliverCountReport(db, "coord", "e", first);
  expect(send).toHaveBeenCalledWith("5511912345678", expect.stringContaining("Presentes: 20\nAusentes: 3\nTransferências: 0\nInclusões: 0"));
  expect((await listCountAlerts(db, "coord"))[0].recipients).toEqual([second]);
  await expect(deliverCountReport(db, "coord", "e", first)).rejects.toMatchObject({ status: 409 });
  await deliverCountReport(db, "coord", "e", second);
  expect(await listCountAlerts(db, "coord")).toEqual([]);
  room.studentsIncluded++;
  expect((await listCountAlerts(db, "coord"))[0].recipients).toHaveLength(2);
  expect(send).toHaveBeenCalledTimes(2);
});

test("bloqueia assistentes, outro coordenador e versões desatualizadas", async () => {
  const { db, room } = fixture();
  const service = new EventsService(db);
  const actor = { sub: "p", role: "PARTICIPANTE" };
  await expect(service.countAlerts(actor)).rejects.toMatchObject({ status: 403 });
  await expect(service.sendCountReport(actor, "e", {})).rejects.toMatchObject({ status: 403 });
  const [alert] = await listCountAlerts(db, "coord");
  db.event.findFirst.mockResolvedValueOnce(null);
  await expect(deliverCountReport(db, "outro", "e", alert.recipients[0])).rejects.toMatchObject({ status: 403 });
  room.studentsIncluded++;
  await expect(deliverCountReport(db, "coord", "e", alert.recipients[0])).rejects.toMatchObject({ status: 409 });
  expect(send).not.toHaveBeenCalled();
});

test("sem contato ou com falha de envio o alerta permanece", async () => {
  const { db, event } = fixture();
  const [alert] = await listCountAlerts(db, "coord");
  send.mockRejectedValueOnce(new Error("offline"));
  await expect(deliverCountReport(db, "coord", "e", alert.recipients[0])).rejects.toThrow("offline");
  expect(await listCountAlerts(db, "coord")).toEqual([alert]);
  event.boardMembers = [];
  expect((await listCountAlerts(db, "coord"))[0]).toMatchObject({ missingContact: true, recipients: [] });
});

test("uma sala pendente em outro local mantém os alertas por sala e bloqueia o envio com versão anterior", async () => {
  const { db } = fixture();
  const [alert] = await listCountAlerts(db, "coord");
  const data = await db.event.findUniqueOrThrow();
  const extra = { ...zero, countsRegisteredAt: null };
  data.venues.push({ floors: [{ spaces: [extra] }] });
  const [partial] = await listCountAlerts(db, "coord");
  expect(partial).toMatchObject({ roomCount: 3, totals: null, recipients: [] });
  expect(partial.roomAlerts).toHaveLength(2);
  await expect(deliverCountReport(db, "coord", "e", alert.recipients[0])).rejects.toThrow(/todas as salas/);
  expect(connectedNoticeSender).not.toHaveBeenCalled();
  extra.countsRegisteredAt = new Date();
  expect(await listCountAlerts(db, "coord")).toHaveLength(1);
});

test.each([undefined, null, "", " ", false, -1, 1.5])("um campo incompleto ou inválido (%p) impede o registro do andar", async value => {
  const db = {
    floor: { findFirst: jest.fn().mockResolvedValue({ id: "andar" }) },
    space: { findMany: jest.fn().mockResolvedValue([{ ...zero, id: "s", name: "Sala 1" }]), update: jest.fn() },
  };
  const service = new EventsService(db, { scoped: jest.fn() });
  const rooms = [{ ...zero, spaceId: "s", studentsIncluded: value }];
  await expect(service.updateFloorRoomStudentCounts({}, "e", "andar", { rooms })).rejects.toMatchObject({ status: 400 });
  expect(db.space.update).not.toHaveBeenCalled();
});

test("cada sala registrada gera um alerta antes de concluir o andar, sem envio à banca", async () => {
  const { db } = fixture();
  const data = await db.event.findUniqueOrThrow();
  const [first, second] = data.venues[0].floors;
  const room = second.spaces.pop();
  first.spaces.push(room);
  room.countsRegisteredAt = null;
  const [partial] = await listCountAlerts(db, "coord");
  expect(partial).toMatchObject({
    roomCount: 2, totals: null, recipients: [],
    roomAlerts: [{ id: "s1", name: "Sala 1", location: "Escola · Térreo", studentsPresent: 20, studentsAbsent: 3 }],
  });
  db.floor = { findFirst: jest.fn().mockResolvedValue({ id: "andar" }) };
  db.space = {
    findMany: jest.fn().mockResolvedValue(first.spaces),
    update: jest.fn(({ data }) => Object.assign(room, data)),
  };
  db.$transaction = updates => Promise.all(updates);
  const changes = { publishRooms: jest.fn() };
  const service = new EventsService(db, { scoped: jest.fn().mockResolvedValue({ coordinatorId: "coord" }) }, changes);
  await service.updateFloorRoomStudentCounts({}, "e", "andar", { rooms: [{ ...zero, spaceId: "s2" }] });
  expect(changes.publishRooms).toHaveBeenCalledWith("coord");
  expect(db.space.update).toHaveBeenCalledTimes(1);
  const [complete] = await listCountAlerts(db, "coord");
  expect(complete.roomAlerts).toHaveLength(2);
  expect(complete.recipients).toHaveLength(1);
  expect(connectedNoticeSender).not.toHaveBeenCalled();
});

test("o progresso de cada evento inclui salas sem registro e permanece após o envio", async () => {
  const { db } = fixture();
  const [event] = await db.event.findMany();
  const empty = { ...event, id: "vazio", venues: [] };
  const pending = { ...event, id: "pendente", venues: [{ name: "Escola", floors: [{ name: "Piso", spaces: [{ ...zero, id: "p", name: "Sala 3" }] }] }] };
  const partial = { ...event, id: "parcial", venues: [...event.venues, ...pending.venues] };
  db.event.findMany.mockResolvedValueOnce([empty, pending, partial, event]);
  const reports = await listCountAlerts(db, "coord", true);
  expect(reports.map(r => [r.eventId, r.roomCount, r.roomAlerts.length, r.hasAlert])).toEqual([
    ["vazio", 0, 0, false], ["pendente", 1, 0, false], ["parcial", 3, 2, true], ["e", 2, 2, true],
  ]);
  expect(reports[2].roomAlerts.map(room => room.id).sort()).toEqual(["s1", "s2"]);
  expect(reports[2].pendingRooms).toEqual([{ id: "p", name: "Sala 3", location: "Escola · Piso" }]);
  expect(reports[2].recipients).toEqual([]);
  await deliverCountReport(db, "coord", "e", reports[3].recipients[0]);
  expect(await listCountAlerts(db, "coord")).toEqual([]);
  const [progress] = await listCountAlerts(db, "coord", true);
  expect(progress).toMatchObject({ roomCount: 2, hasAlert: false, recipients: [] });
  expect(progress.roomAlerts).toHaveLength(2);
  expect(progress.totals).toEqual(reports[3].totals);
});

test("o aviso das salas atualiza apenas a coordenação responsável sem disparar o aviso de frequência", () => {
  const { AttendanceChangesService } = require("../dist/services/attendance-changes.service");
  const changes = new AttendanceChangesService();
  const received = [];
  const listeners = [
    changes.wait("coord", true).subscribe(() => received.push("salas")),
    changes.wait("coord").subscribe(() => received.push("frequência")),
    changes.wait("outro", true).subscribe(() => received.push("outro")),
  ];
  changes.publishRooms("coord");
  expect(received).toEqual(["salas"]);
  listeners.forEach(listener => listener.unsubscribe());
});

test("bloqueia o envio com uma tela antiga se o evento foi encerrado", async () => {
  const { db } = fixture();
  const [active] = await listCountAlerts(db, "coord", true);
  db.event.findMany.mockResolvedValueOnce([]);
  await expect(deliverCountReport(db, "coord", "e", active.recipients[0])).rejects.toThrow(/em andamento/);
  expect(db.event.findMany.mock.calls[1][0].where).toMatchObject({ id: "e", operationStatus: "EM_ANDAMENTO" });
  expect(connectedNoticeSender).not.toHaveBeenCalled();
});

test("avisa a coordenação ao iniciar e encerrar a operação", async () => {
  const changes = { publishRooms: jest.fn() };
  const event = { id: "e", coordinatorId: "coord", operationStatus: "NAO_INICIADO" };
  const db = { event: {
    findUniqueOrThrow: jest.fn().mockResolvedValue(event),
    update: jest.fn(async ({ data }) => ({ ...event, ...data })),
  } };
  const service = new EventsService(db, { scoped: jest.fn().mockResolvedValue(event) }, changes);
  await service.openEvent({}, event.id);
  expect(changes.publishRooms).toHaveBeenCalledWith("coord");
  db.$transaction = jest.fn().mockResolvedValue({ ...event, operationStatus: "ENCERRADO" });
  await service.closeEvent({}, event.id);
  expect(changes.publishRooms).toHaveBeenCalledTimes(2);
  expect(changes.publishRooms).toHaveBeenLastCalledWith("coord");
});
