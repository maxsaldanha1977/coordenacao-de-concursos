import { normalizeWhatsApp } from "../utils/phone";
import { Prisma } from "@prisma/client";
import { ProfileDto } from "../models/profile.dto";

// O vínculo aninhado em User limita o histórico ao titular do perfil.
export function workedEvents(userId: string, today: Date) {
  const tomorrow = new Date(today);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  return {
    where: {
      attendance: "PRESENTE",
      event: {
        assistants: { none: { userId } },
        date: { lt: tomorrow },
        OR: [
          { operationStatus: "ENCERRADO" },
          { date: { lt: today }, additionalExamDays: { none: { date: { gte: today } } } },
        ],
      },
    },
    select: {
      paymentDone: true,
      event: { select: {
        id: true, name: true, organizer: true, date: true,
        additionalExamDays: { select: { date: true }, orderBy: { date: "asc" } },
      } },
    },
    orderBy: [{ event: { date: "desc" } }, { eventId: "asc" }],
  } satisfies Prisma.User$participationsArgs;
}

export function requireUserForRead(db: Prisma.TransactionClient, actorId: string, select: any) {
  return db.user.findUniqueOrThrow({
    where: { id: actorId },
    select,
  });
}

export function requireUserForReadRpaTemplate(db: Prisma.TransactionClient, actorId: string) {
  return db.user.findUniqueOrThrow({
    where: { id: actorId },
    select: { rpaTemplate: true },
  });
}

export function updateUserForUpdateRpaTemplate(
  db: Prisma.TransactionClient,
  actorId: string,
  rpaTemplate: {
    html?: string;
    title: string;
    firstStatement: string;
    firstSignature: string;
    secondStatement: string;
    secondSignature: string;
  },
) {
  return db.user.update({
    where: { id: actorId },
    data: { rpaTemplate },
    select: { rpaTemplate: true },
  });
}

export function requireUserForUpdate(db: Prisma.TransactionClient, actorId: string) {
  return db.user.findUniqueOrThrow({
    where: { id: actorId },
    select: { phone: true, recoveryPhone: true, whatsappSenderPhone: true },
  });
}

export function updateUserForUpdate(
  db: Prisma.TransactionClient,
  actorId: string,
  actorRole: string,
  d: ProfileDto,
  pixKey: string,
  type: string,
  recoveryDestinationChanged: boolean,
) {
  return db.user.update({
    where: { id: actorId },
    data: {
      name: d.name.trim(),
      phone: normalizeWhatsApp(d.phone),
      ...(actorRole === "PARTICIPANTE" ? { recoveryPhone: null } : {}),
      ...(actorRole === "COORDENADOR" || actorRole === "MASTER" ? {} : {
        pixKey: pixKey || null,
        pixKeyType: pixKey ? type : null,
      }),
      ...(recoveryDestinationChanged
        ? { coordinatorRecoveryHash: null, coordinatorRecoveryExpiresAt: null }
        : {}),
    },
    select:
      actorRole === "MASTER"
        ? {
            id: true,
            name: true,
            email: true,
            role: true,
            deletionRequestedAt: true,
          }
        : {
            id: true,
            name: true,
            email: true,
            phone: true,
            ...(actorRole === "COORDENADOR" ? {} : { pixKey: true, pixKeyType: true }),
            role: true,
            deletionRequestedAt: true,
          },
  });
}
