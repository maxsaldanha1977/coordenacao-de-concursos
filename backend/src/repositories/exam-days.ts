import type { Prisma } from "@prisma/client";
import type { EventScheduleDetailsDto } from "../models/events.dto";

export const examDays = {
  orderBy: { date: "asc" },
  select: { date: true, shifts: true },
} as const;

export function splitSchedule(schedule?: EventScheduleDetailsDto) {
  const { additionalDays, ...primary } = schedule ?? {};
  return {
    scheduleDetails: schedule ? JSON.parse(JSON.stringify(primary)) as Prisma.InputJsonObject : undefined,
    days: (additionalDays ?? []).map(({ date, ...shifts }) => ({
      date: new Date(date), shifts: JSON.parse(JSON.stringify(shifts)) as Prisma.InputJsonObject,
    })),
  };
}

export function presentSchedule<T extends { scheduleDetails: Prisma.JsonValue; additionalExamDays: { date: Date; shifts: Prisma.JsonValue }[] }>(row: T) {
  const { additionalExamDays, ...event } = row;
  if (!additionalExamDays || (!additionalExamDays.length && !event.scheduleDetails)) return event;
  return {
    ...event,
    scheduleDetails: {
      ...(event.scheduleDetails as Prisma.JsonObject),
      additionalDays: additionalExamDays.map(day => ({
        ...(day.shifts as Prisma.JsonObject), date: day.date.toISOString().slice(0, 10),
      })),
    },
  };
}
