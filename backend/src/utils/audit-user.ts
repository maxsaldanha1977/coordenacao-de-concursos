import type { AuditLog } from "@prisma/client";

const labels = {
  name: "nome", email: "e-mail", phone: "telefone", cpf: "CPF",
  pixKey: "chave Pix", pixKeyType: "tipo de chave Pix",
  active: "situação do cadastro", vipAccess: "acesso VIP", monthlyFee: "mensalidade",
};

// Metadados transitórios para o interceptor, sem alterar o JSON da resposta.
const changes = new WeakMap<object, string[]>();

export function trackUserChanges<T extends object>(before: object, response: T, after: object = response): T {
  const fields = Object.keys(labels).filter(key =>
    Object.prototype.hasOwnProperty.call(before, key) && Object.prototype.hasOwnProperty.call(after, key) &&
    String(Reflect.get(before, key) ?? "") !== String(Reflect.get(after, key) ?? ""));
  changes.set(response, fields);
  return response;
}

export function auditFields(result: unknown) {
  return result && typeof result === "object" ? changes.get(result) : undefined;
}

export function fieldNames(data: Record<string, unknown>) {
  const fields = Array.isArray(data.fields) ? data.fields : [];
  return (Object.keys(labels) as (keyof typeof labels)[])
    .filter(key => fields.includes(key) || data[key + "Changed"] === true)
    .map(key => labels[key]);
}

export function auditRoute(action: string) {
  return action.replace(/^([A-Z]+) \/(?:api\/v1\/)?/, "$1 ").replace(/\/$/, "");
}

// Usar somente IDs dos cadastros validados pela operação, nunca o corpo da requisição.
export function requestTarget(action: string, params: Record<string, string> = {}, response?: unknown): string | undefined {
  const result = response as {
    id?: string;
    participantId?: string;
    userId?: string;
    coordinator?: { id: string };
    participant?: { id: string };
    user?: { id: string };
  } | undefined;
  switch (auditRoute(action)) {
    case "POST master/coordinators": return result?.coordinator?.id;
    case "PATCH master/coordinators/:id":
    case "POST master/coordinators/:id/invoices":
    case "POST master/coordinators/:id/invoices/:invoiceId/paid":
    case "PUT banca/board-members/:id": return params.id;
    case "POST banca/board-members":
    case "POST banca/events/:id/responsaveis": return result?.id;
    case "POST participants": return result?.participant?.id;
    case "PUT participants/:participantId":
    case "DELETE participants/:participantId": return params.participantId;
    case "POST participants/registration-requests/:requestId/approve": return result?.participantId;
    case "POST events/:id/participants": return result?.user?.id;
    case "DELETE events/:id/assignments/:assignmentId":
    case "POST events/:id/participations":
    case "POST events/:id/assistants":
    case "POST events/:id/presence": return result?.userId;
    case "PUT events/:id/assistants/:userId/floor":
    case "DELETE events/:id/assistants/:userId":
    case "PUT events/:id/participants/:userId":
    case "DELETE events/:id/participants/:userId":
    case "DELETE events/:id/participants/:userId/assignment":
    case "PUT events/:id/participants/:userId/payment":
    case "POST events/:id/participants/:userId/payment-notification/retry":
    case "POST events/:id/participants/:userId/credentials/retry": return params.userId;
  }
}

export function auditUserId(row: AuditLog) {
  if (row.targetType === "HTTP_REQUEST" || row.targetType === "USER") return row.targetId;
  const details = row.details;
  if (row.action === "PARTICIPANT_REGISTRATION_APPROVED" && details &&
      typeof details === "object" && !Array.isArray(details) && typeof details.participantId === "string")
    return details.participantId;
  return null;
}
