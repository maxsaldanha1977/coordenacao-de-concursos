import { Prisma } from "@prisma/client";

type Tx = Prisma.TransactionClient;

export function readyForReminder(periodStart: Date, dayStart: Date, now: Date): Prisma.SubscriptionInvoiceWhereInput {
  return {
    periodStart, paidAt: null, amount: { gt: 0 },
    coordinator: { active: true, role: "COORDENADOR", vipAccess: false, phone: { not: null } },
    AND: [
      { OR: [{ reminderSentAt: null }, { reminderSentAt: { lt: dayStart } }] },
      { OR: [{ reminderAttemptedAt: null }, { reminderAttemptedAt: { lt: new Date(now.getTime() - 15 * 60_000) } }] },
    ],
  };
}

export function candidates(db: Tx, where: Prisma.SubscriptionInvoiceWhereInput) {
  return db.subscriptionInvoice.findMany({
    where, select: { id: true }, orderBy: { id: "asc" }, take: 100,
  });
}

export function administrativeSender(db: Tx) {
  return db.user.findFirst({
    where: { role: "MASTER", active: true },
    select: { whatsappSenderPhone: true, phone: true },
  });
}

export async function claimReminder(db: Tx, where: Prisma.SubscriptionInvoiceWhereInput, id: string, now: Date) {
  const claimed = await db.subscriptionInvoice.updateMany({
    where: { ...where, id }, data: { reminderAttemptedAt: now },
  });
  if (!claimed.count) return null;
  return db.subscriptionInvoice.findFirst({
    where: {
      id, reminderAttemptedAt: now, paidAt: null, amount: { gt: 0 },
      coordinator: { active: true, role: "COORDENADOR", vipAccess: false },
    },
    select: { periodStart: true, amount: true, coordinator: { select: { name: true, phone: true } } },
  });
}

export function confirmReminder(db: Tx, id: string, attemptedAt: Date) {
  return db.subscriptionInvoice.updateMany({
    where: { id, reminderAttemptedAt: attemptedAt }, data: { reminderSentAt: new Date() },
  });
}
