const { MasterService } = require("../dist/services/master.service");
const { ExpenseDto } = require("../dist/models/finance.dto");
const { validateSync } = require("class-validator");
const master = { role: "MASTER", sub: "admin" };

test("o financeiro é exclusivo do master e exige um mês válido", async () => {
  const service = new MasterService({});
  const actor = { role: "COORDENADOR" };
  expect(() => service.finance(actor, "2026-12")).toThrow(/exclusivo/);
  await expect(service.expenseAction(actor, "id", "PAY")).rejects.toThrow(/exclusivo/);
  expect(() => service.finance(master, "2026-13")).toThrow(/competência/);
});

test("a competência de dezembro exclui o primeiro dia do ano seguinte", async () => {
  const findMany = jest.fn().mockResolvedValue([]);
  const service = new MasterService({ $transaction: fn => fn({ user: { findMany }, operatingExpense: { findMany } }) });
  await service.finance(master, "2026-12");
  const range = { gte: new Date("2026-12-01"), lt: new Date("2027-01-01") };
  expect(findMany.mock.calls[0][0].select.subscriptionInvoices.where.periodStart).toEqual(range);
  expect(findMany.mock.calls[1][0].where.dueDate).toEqual(range);
  expect(findMany.mock.calls[2][0].where.serviceUntil).toEqual(range);
});

test("rejeita data inexistente, descrição vazia e valor inválido", () => {
  const dto = Object.assign(new ExpenseDto(), { category: "VPS", description: "Servidor", dueDate: "2026-12-01", amount: 42.5 });
  expect(validateSync(dto)).toHaveLength(0);
  Object.assign(dto, { dueDate: "2026-02-30", description: " ", amount: -1 });
  expect(validateSync(dto)).toHaveLength(3);
});

test("despesa paga exige estorno antes da exclusão e gera auditoria", async () => {
  const tx = { operatingExpense: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    updateMany: jest.fn().mockResolvedValue({ count: 1 }) }, auditLog: { create: jest.fn() } };
  const service = new MasterService({ $transaction: fn => fn(tx) });
  await expect(service.expenseAction(master, "id", "DELETE")).rejects.toThrow(/indisponível/);
  expect(tx.operatingExpense.deleteMany).toHaveBeenCalledWith({ where: { id: "id", paidAt: null } });
  await service.expenseAction(master, "id", "REOPEN");
  expect(tx.auditLog.create).toHaveBeenCalledTimes(1);
});

test("pagamento antecipado, vencimento e fim da vigência são independentes", async () => {
  const create = jest.fn().mockResolvedValue({ id: "dominio" });
  const tx = { operatingExpense: { create }, auditLog: { create: jest.fn() } };
  const service = new MasterService({ $transaction: fn => fn(tx) });
  const dto = Object.assign(new ExpenseDto(), {
    category: "Domínio", description: "Site", amount: 72, paymentDate: "2025-12-20",
    dueDate: "2026-01-05", serviceUntil: "2028-01-05",
  });
  expect(validateSync(dto)).toHaveLength(0);
  await service.saveExpense(master, dto);
  expect(create.mock.calls[0][0].data).toMatchObject({
    paidAt: new Date("2025-12-20T15:00:00Z"), dueDate: new Date("2026-01-05"), serviceUntil: new Date("2028-01-05"),
  });
  expect(() => service.saveExpense(master, { ...dto, paymentDate: "9999-01-01" })).toThrow(/futura/);
  dto.serviceUntil = "2027-02-29";
  expect(validateSync(dto)).toHaveLength(1);
});

test("aceita pró-labore sem exigir vigência de serviço", () => {
  const dto = Object.assign(new ExpenseDto(), {
    category: "Pró-labore", description: "Retirada mensal", dueDate: "2027-01-05", amount: 1500,
  });
  expect(validateSync(dto)).toHaveLength(0);
});
