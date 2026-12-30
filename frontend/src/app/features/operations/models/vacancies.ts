type Member = { userId: string; assignments?: { spaceId?: string; space?: { id: string } }[] };

export function withVacancies<T extends { id: string; type: string; requiredStaff: number }>(
  spaces: T[], members: Member[], editingId?: string | null,
) {
  const occupied = new Map<string, number>();
  for (const member of members) {
    if (member.userId === editingId) continue;
    for (const assignment of member.assignments ?? []) {
      const id = assignment.spaceId ?? assignment.space?.id;
      if (id) occupied.set(id, (occupied.get(id) ?? 0) + 1);
    }
  }
  return spaces.filter(space => space.type !== "SALA_COORDENACAO" &&
    (occupied.get(space.id) ?? 0) < space.requiredStaff);
}
