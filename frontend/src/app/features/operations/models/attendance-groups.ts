export function attendanceGroups<T extends { attendance?: string | null }>(members: readonly T[]) {
  const present: T[] = [];
  const absent: T[] = [];
  for (const member of members) {
    if (member.attendance === "FALTOU") absent.push(member);
    else present.push(member);
  }
  return { present, absent };
}

type AttendanceJob = {
  id: string;
  coordinatorFunction?: { category?: string } | null;
};

export function attendanceCategory(
  member: { assignments?: { function?: AttendanceJob }[]; invitedFunction?: AttendanceJob | null },
  assistant: boolean,
  jobs: readonly AttendanceJob[] = [],
) {
  if (assistant) return "Assistente da coordenação";
  const job = member.assignments?.[0]?.function ?? member.invitedFunction;
  const category = job?.coordinatorFunction?.category ??
    jobs.find(entry => entry.id === job?.id)?.coordinatorFunction?.category;
  return category === "APOIO" ? "Apoio" : "Fiscal";
}
