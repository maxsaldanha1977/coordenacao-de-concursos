import { Prisma } from "@prisma/client";

type Job = {
  name: string;
  payAmount: Prisma.Decimal | null;
  rpaFirstAmount?: Prisma.Decimal | null;
  rpaFirstPercent?: Prisma.Decimal | null;
};
type Member = {
  invitedFunction: Job | null;
  assignments: { function: Job; space: { hasAdditionalTime: boolean }; additionalPayAmount: Prisma.Decimal | null }[];
  event: { assistants: { function: Job | null }[] };
};

export function paymentSnapshot(member: Member, actorId: string) {
  const assistant = member.event.assistants[0];
  const assignment = assistant ? undefined : member.assignments[0];
  const job = assistant ? assistant.function : assignment?.function ?? member.invitedFunction;
  const extra = assignment?.space.hasAdditionalTime ? assignment.additionalPayAmount : null;
  return {
    name: job?.name ?? null,
    payAmount: job?.payAmount?.toString() ?? null,
    rpaFirstAmount: job?.rpaFirstAmount?.toString() ?? null,
    rpaFirstPercent: job?.rpaFirstPercent?.toString() ?? null,
    additionalPayAmount: extra?.toString() ?? "0",
    total: job?.payAmount == null ? null : new Prisma.Decimal(job.payAmount).plus(extra ?? 0).toString(),
    paidAt: new Date().toISOString(), actorId,
  };
}
