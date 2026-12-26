export const noticeFunction = { select: { name: true, payAmount: true, rpaFirstAmount: true, rpaFirstPercent: true } } as const;
export const noticeAssignments = {
  select: { function: noticeFunction },
} as const;
