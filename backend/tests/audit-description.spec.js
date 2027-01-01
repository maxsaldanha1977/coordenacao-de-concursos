const { of, firstValueFrom } = require("rxjs");
const { AuditInterceptor } = require("../dist/middlewares/audit.interceptor");
const { describeRequest, detailText } = require("../dist/utils/audit-description");
const routes = require("./routes.json");

test("todas as rotas auditadas têm descrição, inclusive no histórico", () => {
  for (const [method, path] of routes) {
    if (path.startsWith("auth/")) continue;
    const action = method + " /api/v1/" + path;
    expect(describeRequest(action)).toBeTruthy();
    expect(detailText({ action, details: { status: 200 } })).toContain("HTTP 200");
  }
});

test("distingue resultados de presença e de pagamento sem inferir o resultado antigo", () => {
  const action = "PUT /api/v1/events/:id/participants/:userId/payment";
  expect(describeRequest(action)).toBe("Atualizou o pagamento do participante");
  expect(describeRequest(action, {}, { paymentDone: false })).toMatch(/Desfez/);
  expect(describeRequest(action, {}, { paymentDone: true })).toMatch(/Confirmou/);
  expect(describeRequest("POST /api/v1/events/:id/presence", {}, { attendance: "FALTOU" })).toMatch(/falta/);
});

test("persiste apenas o resultado permitido e mantém GET com o status", async () => {
  const create = jest.fn().mockResolvedValue({});
  const interceptor = new AuditInterceptor({ auditLog: { create } });
  const request = {
    method: "POST", route: { path: "/api/v1/event-rsvps/respond" },
    body: { code: "segredo", confirmed: true },
  };
  const context = { switchToHttp: () => ({ getRequest: () => request }) };
  const next = { handle: () => of({ password: "segredo" }) };
  await firstValueFrom(interceptor.intercept(context, next));
  const row = create.mock.calls[0][0].data;
  expect(row.details).toEqual({ description: "Confirmou que comparecerá ao evento", status: 200 });
  expect(detailText(row)).toBe("Confirmou que comparecerá ao evento · HTTP 200");
  request.method = "GET";
  request.route.path = "/api/v1/events";
  await firstValueFrom(interceptor.intercept(context, next));
  expect(create.mock.calls[1][0].data.details).toEqual({ status: 200 });
});

const { MasterService } = require("../dist/services/master.service");
const { trackUserChanges, requestTarget } = require("../dist/utils/audit-user");

test("mostra o coordenador afetado e os campos alterados sem copiar os dados pessoais", async () => {
  const before = { id: "c", name: "Maria Silva", email: "antigo@example.org", active: true };
  const after = { ...before, email: "novo@example.org", active: false };
  const db = {
    user: {
      findFirst: jest.fn().mockResolvedValue(before),
      update: jest.fn().mockResolvedValue(after),
      findMany: jest.fn().mockResolvedValue([{ id: "m", name: "Administrador" }, { id: "c", name: before.name }]),
    },
    auditLog: { create: jest.fn().mockResolvedValue({}), findMany: jest.fn() },
    subscriptionInvoice: { groupBy: jest.fn().mockResolvedValue([]) },
  };
  const api = new MasterService(db);
  const user = { sub: "m", role: "MASTER" };
  const result = await api.updateCoordinator(user, "c", { email: after.email, active: false, name: before.name });
  const req = { user, method: "PATCH", route: { path: "/api/v1/master/coordinators/:id" }, params: { id: "c" } };
  const interceptor = new AuditInterceptor(db);
  await firstValueFrom(interceptor.intercept({ switchToHttp: () => ({ getRequest: () => req }) }, { handle: () => of(result) }));
  const entries = db.auditLog.create.mock.calls.map(([arg]) => arg.data);
  expect(entries[1].targetId).toBe("c");
  expect(entries[1].details.fields).toEqual(["email", "active"]);
  expect(JSON.stringify(entries)).not.toMatch(/Maria|example.org/);
  db.auditLog.findMany.mockResolvedValue(entries);
  const [business, http] = await api.logs(user);
  expect(http.actorName).toBe("Administrador");
  expect(http.detailText).toBe("Atualizou o cadastro do coordenador · Maria Silva · Alterações em e-mail, situação do cadastro · Conta inativa · HTTP 200");
  expect(business.detailText).toContain("Atualizou o cadastro do coordenador · Maria Silva");
  expect(db.user.findMany).toHaveBeenCalledTimes(1);
});

test("uma edição do participante não persiste nome, CPF, telefone ou chave Pix nos detalhes", async () => {
  const result = { id: "p", name: "João Silva", cpf: "123", phone: "456", pixKey: "teste@example.org" };
  trackUserChanges({ ...result, phone: "789", pixKey: "anterior" }, result);
  const create = jest.fn().mockResolvedValue({});
  const req = { method: "PUT", params: { participantId: "p" }, route: { path: "/api/v1/participants/:participantId" } };
  const interceptor = new AuditInterceptor({ auditLog: { create } });
  await firstValueFrom(interceptor.intercept({ switchToHttp: () => ({ getRequest: () => req }) }, { handle: () => of(result) }));
  const row = create.mock.calls[0][0].data;
  expect(row.targetId).toBe("p");
  expect(row.details).toEqual({ status: 200, description: "Atualizou o cadastro do participante", fields: ["phone", "pixKey"] });
  expect(detailText({ ...row, targetName: result.name })).toContain("participante · João Silva · Alterações em telefone, chave Pix");
  expect(detailText(row)).not.toContain("João");
});

test("usa o vínculo da inclusão e evita exibir identificadores internos no histórico", () => {
  expect(requestTarget("POST /api/v1/participants", {}, { participant: { id: "p" } })).toBe("p");
  expect(requestTarget("POST /api/v1/master/coordinators", {}, { coordinator: { id: "c" } })).toBe("c");
  expect(requestTarget("POST /api/v1/events/:id/participants", {}, { user: { id: "u" } })).toBe("u");
  expect(detailText({ action: "PARTICIPANT_REGISTRATION_APPROVED", details: { participantId: "123" } }))
    .toBe("Aprovou o cadastro do participante");
});

test("a proximidade no tempo não identifica o titular de uma operação antiga", async () => {
  const patch = {
    id: "req", action: "PATCH /api/v1/master/coordinators/:id", targetType: "HTTP_REQUEST",
    actorId: "a", targetId: null, createdAt: new Date(1000), details: { status: 200 },
  };
  const prior = {
    id: "cad", action: "COORDINATOR_UPDATED", actorId: "a", targetType: "USER",
    targetId: "b", createdAt: new Date(980),
  };
  const findMany = jest.fn().mockResolvedValueOnce([patch]).mockResolvedValueOnce([prior, patch]);
  const user = { findMany: jest.fn().mockResolvedValue([{ id: "b", name: "Nome Exemplo" }]) };
  const [row] = await new MasterService({ auditLog: { findMany }, user }).logs({ role: "MASTER" }, { method: "PATCH" });
  expect(row.targetId).toBeNull();
  expect(row.targetName).toBeUndefined();
  expect(row.detailText).toContain("Nome indisponível no histórico");
  expect(row.detailText).not.toContain("Nome Exemplo");
  expect(findMany).toHaveBeenCalledTimes(1);
});

test("exibe o evento e as alterações operacionais sem copiar valores privados", () => {
  const { annotate, differences, operationNotes, rememberEvent } = require("../dist/utils/audit-operation");
  const user = { sub: "a" };
  rememberEvent(user, { id: "e", name: "Concurso municipal" });
  const before = { studentCapacity: 20, requiredStaff: 1, notes: "observação privada" };
  const after = { studentCapacity: 30, requiredStaff: 2, name: "Sala 2", notes: "sigilo" };
  const action = "PUT /api/v1/events/:id/floors/:floorId/spaces/:spaceId";
  const notes = operationNotes(action, { user, params: { id: "e" } }, annotate(after, differences(before, after)));
  const text = detailText({ action, details: { notes, status: 200 }, id: "12345678-aaaa-bbbb-cccc-123456789abc" });
  expect(text).toContain("Evento “Concurso municipal”");
  expect(text).toContain("Sala 2");
  expect(text).toContain("Capacidade de 20 para 30");
  expect(text).toContain("Equipe necessária de 1 para 2");
  expect(text).toContain("Ref. 123456789ABC");
  expect(text).not.toMatch(/privada|sigilo/);
});

test("a consulta informa filtros e total sem gravar usuário, token ou corpo da resposta", () => {
  const { operationNotes } = require("../dist/utils/audit-operation");
  const action = "GET /api/v1/master/logs";
  const notes = operationNotes(action, { query: { actorId: "privado", method: "PUT", start: "2026-11-01",
    end: "2026-12-30", token: "segredo" } }, [{ email: "pessoa@example.org" }]);
  const text = detailText({ action, details: { notes, status: 200 } });
  expect(text).toContain("Consultou os logs do sistema");
  expect(text).toContain("Registros retornados: 1");
  expect(text).toContain("01/11/2026");
  expect(text).toContain("Método PUT");
  expect(text).not.toMatch(/privado|segredo|@/);
});

test("distingue o resultado do pagamento do resultado do aviso", () => {
  const { operationNotes } = require("../dist/utils/audit-operation");
  const action = "PUT /api/v1/events/:id/participants/:userId/payment";
  const result = { paymentDone: true, notificationSent: false, paymentSnapshot: { cpf: "123" } };
  const text = detailText({ action, details: { description: describeRequest(action, {}, result),
    notes: operationNotes(action, {}, result) } });
  expect(text).toContain("Confirmou o pagamento");
  expect(text).toContain("Envio do aviso não confirmado");
  expect(text).not.toContain("123");
});

test("detalha todos os métodos sem registrar mensagens, fotos ou dados de contato", () => {
  const { operationNotes } = require("../dist/utils/audit-operation");
  const req = { params: {}, body: {
    type: "training", registration: "segredo", training: "segredo", sealStatus: "INTEGRO",
    sealPhotoData: "segredo", description: "segredo", email: "segredo", phone: "segredo",
  } };
  const result = { results: [{ sent: true, name: "segredo" }, { sent: false }], email: "segredo", phone: "segredo" };
  for (const [method, path] of routes) {
    if (path.startsWith("auth/")) continue;
    const action = method + " /api/v1/" + path;
    const notes = operationNotes(action, req, result);
    expect(detailText({ action, details: { notes } })).not.toContain("segredo");
  }
  expect(operationNotes("POST /api/v1/events/:eventId/notices", req, result))
    .toEqual(["Treinamento", "Envios confirmados: 1 de 2"]);
  expect(operationNotes("PUT /api/v1/events/:id/mailbags/:bagId/checks/:checkId", req, result))
    .toContain("Lacre íntegro");
});

test("mantém a descrição das rotas anteriores à reorganização da banca e do cadastro", () => {
  expect(describeRequest("PUT /api/v1/users/me/participant-registration-links")).toContain("links de cadastro");
  expect(describeRequest("GET /api/v1/master/board-members")).toContain("Listou os membros");
  expect(describeRequest("POST /api/v1/master/board-members")).toContain("Cadastrou um membro");
});
