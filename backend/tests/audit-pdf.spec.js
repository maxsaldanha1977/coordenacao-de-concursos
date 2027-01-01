const { MasterService } = require("../dist/services/master.service");
const { PDFDocument } = require("pdf-lib");

const master = { role: "MASTER" };
const findMany = jest.fn();
const service = new MasterService({ auditLog: { findMany } });
const day = "2026-12-31";

test("restringe a exportação ao master", async () => {
  await expect(service.logsPdf({ role: "COORDINATOR" }, day, day)).rejects.toMatchObject({ status: 403 });
});

test.each([[undefined, day], ["2026-02-30", day], [day, "2026-12-30"]])(
  "recusa período inválido de %s a %s", async (start, end) => {
    await expect(service.logsPdf(master, start, end)).rejects.toMatchObject({ status: 400 });
  },
);

test("inclui o dia inteiro em UTC e pagina mais de 500 registros", async () => {
  findMany.mockResolvedValueOnce(Array(501).fill({
    createdAt: new Date(day), actorId: null, action: "POST /eventos", details: { status: 201 },
  }));
  const pdf = await PDFDocument.load(await service.logsPdf(master, day, day));
  const [query] = findMany.mock.calls[0];
  expect(query.where.createdAt).toEqual({ gte: new Date(day), lt: new Date("2027-01-01") });
  expect(query.take).toBeUndefined();
  expect(pdf.getPageCount()).toBeGreaterThan(1);
});

test("filtra antes do limite e resolve os nomes em lote", async () => {
  const user = { findMany: jest.fn().mockResolvedValue([{ id: "a", name: "Ana" }]) };
  const entry = { actorId: "a", action: "POST /api/v1/events", details: { status: 201 } };
  const auditLog = { findMany: jest.fn().mockResolvedValue([entry, entry]) };
  const api = new MasterService({ auditLog, user });
  const rows = await api.logs(master, { method: "POST", actorId: "a" });
  expect(auditLog.findMany).toHaveBeenCalledWith(expect.objectContaining({
    take: 500, where: { actorId: "a", targetType: "HTTP_REQUEST", action: { startsWith: "POST " } },
  }));
  expect(rows.map(row => row.actorName)).toEqual(["Ana", "Ana"]);
  expect(rows[0].detailText).toBe("Criou o evento · HTTP 201");
  expect(user.findMany).toHaveBeenCalledTimes(1);
});

test("combina método, anônimo e período no PDF", async () => {
  findMany.mockResolvedValueOnce([]);
  await service.logsPdf(master, day, day, "DELETE", "anonymous");
  expect(findMany.mock.lastCall[0].where).toMatchObject({
    actorId: null, action: { startsWith: "DELETE " }, createdAt: { gte: new Date(day) },
  });
});

test("rejeita método desconhecido e restringe a lista de usuários", async () => {
  await expect(service.logs(master, { method: "INVALID" })).rejects.toMatchObject({ status: 400 });
  expect(() => service.logUsers({ role: "COORDINATOR" })).toThrow("Acesso exclusivo");
});
