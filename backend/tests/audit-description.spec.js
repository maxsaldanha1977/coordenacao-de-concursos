const { of, firstValueFrom } = require("rxjs");
const { AuditInterceptor } = require("../dist/middlewares/audit.interceptor");
const { describeRequest, detailText } = require("../dist/utils/audit-description");
const routes = require("./routes.json");

test("todas as rotas de escrita auditadas têm descrição, inclusive no histórico", () => {
  for (const [method, path] of routes) {
    if (method === "GET" || path.startsWith("auth/")) continue;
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
