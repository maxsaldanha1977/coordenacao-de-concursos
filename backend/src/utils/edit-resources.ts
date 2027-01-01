type EditRequest = {
  method: string;
  route: { path: string };
  params: Record<string, string>;
  body?: { rooms?: { spaceId: string }[]; checkIds?: string[]; userId?: string; participantId?: string };
  user: { sub: string };
};

// Usa o caminho da rota Nest, sem query string, e une operações sobre o mesmo registro.
export function editResources({ route, params, body, user, method }: EditRequest): string[] {
  const path = route.path.replace(/^\/(api\/v1\/)?/, "").replace(/\/:([\w]+)/g,
    (_, name) => "/" + encodeURIComponent(params[name]));
  const key = (id: string) => encodeURIComponent(id);
  const event = "events/" + key(params.id || params.eventId);
  const member = params.userId || (path.endsWith("/participant-invitations") ? body?.participantId :
    /\/(assignments|assistants|participants|participations|presence)$/.test(path) && body?.userId);
  if (path.startsWith("events/")) {
    if (path.endsWith("/student-counts") && Array.isArray(body?.rooms)) {
      return body.rooms.filter(room => typeof room?.spaceId === "string")
        .map(room => event + "/spaces/" + key(room.spaceId));
    }
    if (params.spaceId) return [event + "/spaces/" + key(params.spaceId)];
    if (member) return [event + "/participants/" + key(member)];
    if (/\/(open|reopen|close)$/.test(path)) return [event];
    if (params.stage && Array.isArray(body?.checkIds))
      return body.checkIds.map(id => event + "/checks/" + key(id));
    if (params.checkId) return [event + "/checks/" + key(params.checkId)];
    if (params.bagId) return [event + "/mailbags/" + key(params.bagId)];
  }
  if (path === "users/me/rpa-template") return ["templates/" + key(user.sub)];
  if (path.startsWith("users/me") || path.startsWith("auth/") || path === "master/credentials")
    return ["users/" + key(user.sub)];
  if (params.participantId || path.startsWith("privacy/participants/"))
    return ["users/" + key(params.participantId || params.userId)];
  if (params.requestId) return ["requests/" + key(params.requestId)];
  if (params.invoiceId) return ["invoices/" + key(params.invoiceId)];
  if (path.startsWith("master/coordinators/") || path.startsWith("banca/board-members/"))
    return ["users/" + key(params.id)];
  if (path.startsWith("whatsapp/")) return ["whatsapp/" + key(user.sub)];
  if (path.startsWith("privacy/")) return ["privacy/" + key(user.sub)];
  if (path.startsWith("banca/events/")) return [path.replace(/\/responsaveis.*$/, "/responsaveis")];
  if (path.endsWith("/coordination-steps")) return [path];
  // Inclusões independentes não substituem registros existentes.
  if (method === "POST" && !/\/(toggle|paid|coordination)$/.test(path)) return [];
  return [path.replace(/\/(toggle|paid)$/, "")];
}
