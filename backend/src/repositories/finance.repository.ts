import { Prisma } from "@prisma/client";

type Tx = Prisma.TransactionClient;

export async function monthlyFinance(db: Tx, start: Date, end: Date) {
  const period = { gte: start, lt: end };
  const coordinators = await db.user.findMany({
    where: {
      role: "COORDENADOR",
      OR: [
        { active: true, vipAccess: false, createdAt: { lt: end } },
        { subscriptionInvoices: { some: { periodStart: period } } },
      ],
    },
    select: {
      id: true, name: true, email: true, monthlyFee: true,
      subscriptionInvoices: {
        where: { periodStart: period },
        select: { id: true, periodStart: true, reminderSentAt: true, amount: true, paidAt: true, note: true },
      },
    },
    orderBy: { name: "asc" },
  });
  const expenses = await db.operatingExpense.findMany({
    where: { dueDate: period }, orderBy: [{ dueDate: "asc" }, { description: "asc" }],
  });
  const expirations = await db.operatingExpense.findMany({
    where: { serviceUntil: period },
    select: { id: true, category: true, description: true, serviceUntil: true, dueDate: true },
    orderBy: [{ serviceUntil: "asc" }, { description: "asc" }],
  });
  return { coordinators, expenses, expirations };
}

export async function changeExpense(tx: Tx, actorId: string,
  change: { action: "CREATE"; data: Prisma.OperatingExpenseCreateInput }
    | { action: "UPDATE"; id: string; data: Prisma.OperatingExpenseCreateInput }
    | { action: "PAY" | "REOPEN" | "DELETE"; id: string }) {
  let id: string;
  if (change.action === "CREATE") {
    id = (await tx.operatingExpense.create({ data: change.data })).id;
  } else {
    id = change.id;
    const where = { id, paidAt: change.action === "REOPEN" ? { not: null } : null };
    const result = change.action === "DELETE"
      ? await tx.operatingExpense.deleteMany({ where })
      : await tx.operatingExpense.updateMany({
          where, data: change.action === "UPDATE" ? change.data :
            { paidAt: change.action === "PAY" ? new Date() : null },
        });
    if (!result.count) return null;
  }
  await tx.auditLog.create({ data: {
    actorId, action: "EXPENSE_" + change.action, targetType: "OPERATING_EXPENSE", targetId: id,
  } });
  return { id };
}
