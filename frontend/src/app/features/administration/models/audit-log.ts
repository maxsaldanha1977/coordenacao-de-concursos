export type LogFilters = { start: string; end: string; method: string; actorId: string };

export interface AuditLog {
  createdAt: string;
  action: string;
  actorId: string | null;
  actorName: string;
  detailText?: string;
  details: unknown;
}

export function visibleLogs(rows: AuditLog[], filters: LogFilters) {
  const { start, end, method, actorId } = filters;
  if (!!start !== !!end || start > end) return [];
  const from = start ? Date.parse(start) : -Infinity;
  const until = end ? Date.parse(end) + 86_400_000 : Infinity;
  return rows.filter(row => {
    if (method && !row.action.startsWith(method + " ")) return false;
    if (actorId && row.actorId !== (actorId === "anonymous" ? null : actorId)) return false;
    if (!start) return true;
    const instant = Date.parse(row.createdAt);
    return instant >= from && instant < until;
  });
}
