import type { AuditLog, Prisma } from "@prisma/client";

// Não altera o histórico nem atribui um alvo à requisição por proximidade temporal.
const pairs = new Map([
  ["PATCH /api/v1/master/coordinators/:id", "COORDINATOR_UPDATED"],
  ["POST /api/v1/master/coordinators", "COORDINATOR_CREATED"],
  ["POST /api/v1/participants/registration-requests/:requestId/approve", "PARTICIPANT_REGISTRATION_APPROVED"],
]);
const windowMs = 250;

export async function nearbyRegistrations(db: Prisma.TransactionClient, rows: AuditLog[]) {
  const legacy = rows.filter(row => row.actorId && !row.targetId && pairs.has(row.action));
  const matches = new Map<string, AuditLog>();
  if (!legacy.length) return matches;

  // Inclui as bordas da consulta para detectar ambiguidades mesmo fora da página.
  const entries = await db.auditLog.findMany({
    where: {
      actorId: { in: [...new Set(legacy.map(row => row.actorId!))] },
      action: { in: [...pairs.keys(), ...pairs.values()] },
      createdAt: {
        gte: new Date(legacy[legacy.length - 1].createdAt.getTime() - windowMs),
        lte: new Date(legacy[0].createdAt.getTime() + windowMs),
      },
    },
    orderBy: { createdAt: "asc" },
  });
  const candidates = new Map<string, AuditLog[]>();
  const uses = new Map<string, number>();
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const action = pairs.get(entry.action);
    if (!action) continue;
    const nearby: AuditLog[] = [];
    for (let j = i - 1; j >= 0; j--) {
      const prior = entries[j];
      const elapsed = entry.createdAt.getTime() - prior.createdAt.getTime();
      if (elapsed > windowMs) break;
      if (!elapsed || prior.actorId !== entry.actorId || prior.action !== action) continue;
      nearby.push(prior);
      uses.set(prior.id, (uses.get(prior.id) ?? 0) + 1);
    }
    candidates.set(entry.id, nearby);
  }
  for (const row of legacy) {
    const found = candidates.get(row.id);
    if (found?.length === 1 && uses.get(found[0].id) === 1) matches.set(row.id, found[0]);
  }
  return matches;
}
