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
  expect(db.event.findMany.mock.calls[0][0].where.coordinatorId).toBe("coord");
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
  const service = new EventsService(db, { scoped: jest.fn() });
  await service.updateFloorRoomStudentCounts({}, "e", "andar", { rooms: [{ ...zero, spaceId: "s2" }] });
  expect(db.space.update).toHaveBeenCalledTimes(1);
  const [complete] = await listCountAlerts(db, "coord");
  expect(complete.roomAlerts).toHaveLength(2);
  expect(complete.recipients).toHaveLength(1);
  expect(connectedNoticeSender).not.toHaveBeenCalled();
});
