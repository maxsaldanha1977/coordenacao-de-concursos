import { nearbyRegistrations } from "./audit-context.repository";
import { auditUserId } from "../utils/audit-user";
import { Prisma } from "@prisma/client";
import { UpdateCoordinatorDto } from "../models/master.dto";
export function requireUserForUpdateMasterCredentials(
  db: Prisma.TransactionClient,
  actorId: string,
) {
  return db.user.findUniqueOrThrow({
    where: { id: actorId },
  });
}

export function findUserForUpdateMasterCredentials(db: Prisma.TransactionClient, email: string) {
  return db.user.findUnique({ where: { email } });
}

export function updateUserForUpdateMasterCredentials(
  db: Prisma.TransactionClient,
  master: { id: string },
  data: any,
) {
  return db.user.update({
    where: { id: master.id },
    data,
  });
}

export function createAuditLogForUpdateMasterCredentials(
  db: Prisma.TransactionClient,
  master: { id: string },
  nameChanged: boolean,
  emailChanged: boolean,
  passwordChanged: boolean,
) {
  return db.auditLog.create({
    data: {
      actorId: master.id,
      action: "MASTER_CREDENTIALS_CHANGED",
      targetType: "USER",
      targetId: master.id,
      details: { nameChanged, emailChanged, passwordChanged },
    },
  });
}

export function createUserForCreateCoordinator(
  db: Prisma.TransactionClient,
  request: { email: string; name: string; phone: string; passwordHash: string },
  vipAccess: boolean,
  fee: number,
) {
  return db.user.create({
    data: {
      email: request.email,
      name: request.name,
      phone: request.phone,
      passwordHash: request.passwordHash,
      role: "COORDENADOR",
      mustChangePassword: false,
      monthlyFee: vipAccess ? null : fee,
      vipAccess,
      vipGrantedAt: vipAccess ? new Date() : null,
    },
    select: { id: true, name: true, email: true, phone: true, active: true, monthlyFee: true,
      vipAccess: true, vipGrantedAt: true, createdAt: true },
  });
}

export function createSubscriptionInvoiceForCreateCoordinator(
  db: Prisma.TransactionClient,
  user: { id: string },
  start: Date,
  fee: number,
) {
  return db.subscriptionInvoice.create({
    data: {
      coordinatorId: user.id,
      periodStart: start,
      amount: fee,
      note: "Cobrança inicial",
    },
  });
}

export function createAuditLogForCreateCoordinator(
  db: Prisma.TransactionClient,
  actorId: string,
  coordinator: any,
  vipAccess: boolean,
  fee: number,
) {
  return db.auditLog.create({
    data: {
      actorId: actorId,
      action: "COORDINATOR_CREATED",
      targetType: "USER",
      targetId: coordinator.id,
      details: { vipAccess, monthlyFee: vipAccess ? null : fee },
    },
  });
}

export function listUserForCoordinators(db: Prisma.TransactionClient) {
  return db.user.findMany({
    where: { role: "COORDENADOR" },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      active: true,
      monthlyFee: true,
      vipAccess: true,
      vipGrantedAt: true,
      deletionRequestedAt: true,
      createdAt: true,
      subscriptionInvoices: { orderBy: { periodStart: "desc" }, take: 12 },
    },
    orderBy: { createdAt: "desc" },
  });
}

export function findFirstUserForUpdateCoordinator(db: Prisma.TransactionClient, id: string) {
  return db.user.findFirst({
    where: { id, role: "COORDENADOR" },
  });
}

export function updateUserForUpdateCoordinator(
  db: Prisma.TransactionClient,
  id: string,
  data: Prisma.UserUpdateInput,
) {
  return db.user.update({
    where: { id },
    data,
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      active: true,
      monthlyFee: true,
      vipAccess: true,
      vipGrantedAt: true,
      deletionRequestedAt: true,
    },
  });
}

export function createAuditLogForUpdateCoordinator(
  db: Prisma.TransactionClient,
  actorId: string,
  id: string,
  b: UpdateCoordinatorDto,
  emailChanged: boolean,
  phoneChanged: boolean,
) {
  return db.auditLog.create({
    data: {
      actorId: actorId,
      action: "COORDINATOR_UPDATED",
      targetType: "USER",
      targetId: id,
      details: {
        active: b.active,
        monthlyFee: b.monthlyFee,
        vipAccess: b.vipAccess,
        emailChanged,
        phoneChanged,
      },
    },
  });
}

export function findFirstSubscriptionInvoiceForMarkInvoicePaid(
  db: Prisma.TransactionClient,
  invoiceId: string,
  id: string,
) {
  return db.subscriptionInvoice.findFirst({
    where: { id: invoiceId, coordinatorId: id },
  });
}

export function updateSubscriptionInvoiceForMarkInvoicePaid(
  db: Prisma.TransactionClient,
  invoice: { id: string },
  paidAt: Date | null,
  b: any,
) {
  return db.subscriptionInvoice.update({
    where: { id: invoice.id },
    data: { paidAt, note: String(b.note || "").trim() || null },
  });
}

export async function latestPaidMonths(db: Prisma.TransactionClient, ids: string[]) {
  const rows = await db.subscriptionInvoice.groupBy({
    by: ["coordinatorId"],
    where: { coordinatorId: { in: ids }, paidAt: { not: null } },
    _max: { periodStart: true },
  });
  return new Map(rows.map(row => [row.coordinatorId, row._max.periodStart]));
}

export function createAuditLogForMarkInvoicePaid(
  db: Prisma.TransactionClient,
  actorId: string,
  paidAt: Date | null,
  invoice: { id: string },
) {
  return db.auditLog.create({
    data: {
      actorId: actorId,
      action: paidAt ? "SUBSCRIPTION_INVOICE_PAID" : "SUBSCRIPTION_PAYMENT_REVERTED",
      targetType: "SUBSCRIPTION_INVOICE",
      targetId: invoice.id,
    },
  });
}

export function findFirstUserForCreateInvoice(db: Prisma.TransactionClient, id: string) {
  return db.user.findFirst({
    where: { id, role: "COORDENADOR" },
  });
}

export function upsertSubscriptionInvoiceForCreateInvoice(
  db: Prisma.TransactionClient,
  id: string,
  start: Date,
  amount: number,
  b: any,
) {
  return db.subscriptionInvoice.upsert({
    where: {
      coordinatorId_periodStart: { coordinatorId: id, periodStart: start },
    },
    create: {
      coordinatorId: id,
      periodStart: start,
      amount,
      note: String(b.note || "").trim() || null,
    },
    update: { amount, note: String(b.note || "").trim() || null },
  });
}

export function createAuditLogForCreateInvoice(
  db: Prisma.TransactionClient,
  actorId: string,
  invoice: { id: string },
  amount: number,
) {
  return db.auditLog.create({
    data: {
      actorId: actorId,
      action: "SUBSCRIPTION_INVOICE_CREATED",
      targetType: "SUBSCRIPTION_INVOICE",
      targetId: invoice.id,
      details: { amount },
    },
  });
}

export function findFirstUserForDeleteCoordinator(db: Prisma.TransactionClient, id: string) {
  return db.user.findFirst({
    where: { id, role: "COORDENADOR" },
  });
}

export function createAuditLogForDeleteCoordinator(
  db: Prisma.TransactionClient,
  actorId: string,
  id: string,
  target: { deletionRequestedAt: Date | null },
) {
  return db.auditLog.create({
    data: {
      actorId: actorId,
      action: "COORDINATOR_DATA_DELETED",
      targetType: "USER",
      targetId: id,
      details: {
        requestedAt: target.deletionRequestedAt?.toISOString() || null,
      },
    },
  });
}

export function listEventForDeleteCoordinator(db: Prisma.TransactionClient, id: string) {
  return db.event.findMany({
    where: { coordinatorId: id },
    select: { id: true },
  });
}

export function deleteManyAssignmentForDeleteCoordinator(
  db: Prisma.TransactionClient,
  eventIds: string[],
) {
  return db.assignment.deleteMany({
    where: {
      OR: [
        { function: { eventId: { in: eventIds } } },
        { participation: { eventId: { in: eventIds } } },
      ],
    },
  });
}

export function deleteManyNotificationDeliveryForDeleteCoordinator(
  db: Prisma.TransactionClient,
  eventIds: string[],
) {
  return db.notificationDelivery.deleteMany({
    where: { eventId: { in: eventIds } },
  });
}

export function deleteCoordinatorDeliveries(db: Prisma.TransactionClient, id: string) {
  return db.notificationDelivery.deleteMany({ where: { userId: id } });
}

export function deleteManyEventForDeleteCoordinator(db: Prisma.TransactionClient, id: string) {
  return db.event.deleteMany({ where: { coordinatorId: id } });
}

export function updateManyAuditLogForDeleteCoordinator(db: Prisma.TransactionClient, id: string) {
  return db.auditLog.updateMany({
    where: { OR: [{ actorId: id }, { targetId: id }] },
    data: { actorId: null, targetId: null },
  });
}

export function deleteUserForDeleteCoordinator(db: Prisma.TransactionClient, id: string) {
  return db.user.delete({ where: { id } });
}

export function logUsers(db: Prisma.TransactionClient) {
  return db.user.findMany({
    select: { id: true, name: true, email: true },
    orderBy: [{ name: "asc" }, { email: "asc" }],
  });
}

export async function listLogs(db: Prisma.TransactionClient, where: Prisma.AuditLogWhereInput, take?: number) {
  const rows = await db.auditLog.findMany({
    where, take, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  const nearby = await nearbyRegistrations(db, rows);
  const ids = [...new Set([...rows, ...nearby.values()].flatMap(row => [row.actorId, auditUserId(row)])
    .filter((id): id is string => !!id))];
  const users = ids.length ? await db.user.findMany({
    where: { id: { in: ids } }, select: { id: true, name: true },
  }) : [];
  const names = new Map(users.map(user => [user.id, user.name]));
  return rows.map(row => {
    const prior = nearby.get(row.id);
    const nearbyName = prior && names.get(auditUserId(prior) ?? "");
    return {
      ...row,
      targetName: names.get(auditUserId(row) ?? ""),
      actorName: row.actorId ? names.get(row.actorId) ?? "Usuário removido" : "Anônimo",
      nearbyName,
    };
  });
}

export function invoiceForPeriod(tx: Prisma.TransactionClient, id: string, start: Date) {
  return tx.subscriptionInvoice.findUnique({
    where: { coordinatorId_periodStart: { coordinatorId: id, periodStart: start } },
  });
}

export function hasMailbags(tx: Prisma.TransactionClient, eventIds: string[]) {
  return tx.mailbag.findFirst({ where: { eventId: { in: eventIds } }, select: { id: true } });
}
