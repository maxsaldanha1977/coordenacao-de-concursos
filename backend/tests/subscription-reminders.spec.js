jest.mock("../dist/config/environment", () => ({ environment: { EVOLUTION_INSTANCE_NAME: "admin" } }));
const { SubscriptionRemindersService, reminderWindow } = require("../dist/services/subscription-reminders.service");
const whatsapp = require("../dist/services/whatsapp-invitations.service");

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test.each([
  ["2026-12-29", "2027-01-01"], ["2027-01-01", "2027-01-01"],
  ["2028-02-27", "2028-03-01"], ["2027-02-26", "2027-03-01"], ["2027-04-28", "2027-05-01"],
])("em %s avisa sobre a competência iniciada em %s", (day, due) => {
  const window = reminderWindow(new Date(day + "T12:00:00Z"));
  expect(window.periodStart).toEqual(new Date(due));
  expect(window.dueToday).toBe(day === due);
});

test.each(["2026-12-29T11:59:59Z", "2026-12-29T21:00:00Z", "2026-12-30T14:00:00Z"])(
  "não envia fora do horário ou dia em %s", time => expect(reminderWindow(new Date(time))).toBeNull());

function setup() {
  jest.useFakeTimers().setSystemTime(new Date("2026-12-29T12:00:00Z"));
  const send = jest.fn().mockResolvedValue(undefined);
  jest.spyOn(whatsapp, "prepareWhatsAppTextSender").mockReturnValue(send);
  jest.spyOn(whatsapp, "evolutionInstance").mockResolvedValue({
    connectionStatus: "open", ownerJid: "5511999990000@s.whatsapp.net",
  });
  const invoice = {
    findMany: jest.fn().mockResolvedValue([{ id: "i" }]),
    updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    findFirst: jest.fn().mockResolvedValue({
      periodStart: new Date("2027-01-01"), amount: { toNumber: () => 60 },
      coordinator: { name: "Ana", phone: "21999990000" },
    }),
  };
  const db = { subscriptionInvoice: invoice, user: { findFirst: async () => ({ whatsappSenderPhone: "5511999990000", phone: null }) } };
  return { invoice, send, db, service: new SubscriptionRemindersService(db) };
}

test("filtra contas ativas sem VIP e confirma o aviso apenas depois do envio", async () => {
  const { invoice, send, service } = setup();
  await service.dispatch();
  const { where } = invoice.findMany.mock.calls[0][0];
  expect(where).toMatchObject({ paidAt: null, periodStart: new Date("2027-01-01"),
    coordinator: { active: true, role: "COORDENADOR", vipAccess: false } });
  expect(invoice.updateMany.mock.calls[0][0].where).toEqual({ ...where, id: "i" });
  expect(send).toHaveBeenCalledWith("5521999990000", expect.stringContaining("vence em 3 dias (01/01/2027)"));
  expect(invoice.updateMany.mock.calls[1][0].data.reminderSentAt).toEqual(new Date());
  jest.setSystemTime(new Date("2027-01-01T14:00:00Z"));
  await service.dispatch();
  expect(send).toHaveBeenLastCalledWith("5521999990000", expect.stringContaining("vence hoje (01/01/2027)"));
});

test("só a instância que reservou a cobrança envia o aviso", async () => {
  const { invoice, send, db, service } = setup();
  invoice.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
  await Promise.all([service.dispatch(), new SubscriptionRemindersService(db).dispatch()]);
  expect(send).toHaveBeenCalledTimes(1);
});

test("não envia se a cobrança deixou de estar pendente após a reserva", async () => {
  const { invoice, send, service } = setup();
  invoice.findFirst.mockResolvedValue(null);
  await service.dispatch();
  expect(send).not.toHaveBeenCalled();
});

test("uma falha não registra o aviso como enviado", async () => {
  const { invoice, send, service } = setup();
  send.mockRejectedValueOnce(new Error("offline"));
  await service.dispatch();
  expect(invoice.updateMany).toHaveBeenCalledTimes(1);
});
