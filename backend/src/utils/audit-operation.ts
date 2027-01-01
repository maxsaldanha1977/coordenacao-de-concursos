import { auditRoute } from "./audit-user";

// O objeto retornado mantém os metadados apenas durante a requisição.
type Operation = { notes: string[]; targetId?: string };
const operations = new WeakMap<object, Operation>();
const scopedEvents = new WeakMap<object, { id: string; name: string }>();

export function rememberEvent(actor: object, event: { id: string; name: string }) {
  scopedEvents.set(actor, { id: event.id, name: event.name });
}

export function annotate<T extends object>(result: T, notes: string[], targetId?: string): T {
  if (!result || typeof result !== "object") return result;
  operations.set(result, { notes: notes.filter(Boolean), targetId });
  return result;
}

export function annotation(result: unknown) {
  return result && typeof result === "object" ? operations.get(result) : undefined;
}

// Somente rótulos operacionais, nunca observações, mensagens ou dados de contato.
export function label(value: unknown) {
  if (typeof value !== "string" || /@|https?:|(?:\d[.()\s/-]*){9}/i.test(value)) return "";
  return value.replace(/\s+/g, " ").trim().slice(0, 100);
}

export function named(kind: string, value: unknown) {
  const text = label(value);
  return text ? kind + " “" + text + "”" : "";
}

export function reference(id: unknown) {
  return typeof id === "string" && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(id)
    ? id.slice(-12).toUpperCase() : "";
}

const structuralFields = {
  category: "Categoria", spaceType: "Escopo", quantity: "Quantidade", name: "Nome", code: "Código", requiredStaff: "Equipe necessária", studentCapacity: "Capacidade",
  hasAdditionalTime: "Tempo adicional", active: "Ativa", studentsPresent: "Presentes",
  studentsAbsent: "Ausentes", studentsIncluded: "Incluídos", studentsTransferred: "Transferidos",
  mailbagsEnabled: "Uso de malotes", onlineTraining: "Treinamento on-line",
  entryTime: "Entrada", exitNormal: "Saída", exitExtra: "Saída com tempo adicional",
  teamArrival: "Chegada da equipe", teamDeparture: "Saída da equipe", rsvpLeadDays: "Antecedência do lembrete (dias)",
};

function display(value: unknown) {
  if (typeof value === "boolean") return value ? "sim" : "não";
  if (typeof value === "number") return String(value);
  if (value == null || value === "") return "sem valor";
  return label(value) || "omitido";
}

const privateFields = {
  description: "descrição", address: "endereço", notes: "observações", venueContact: "contato do local", venueWhatsapp: "WhatsApp do local",
  trainingLink: "link de treinamento", managementBudget: "orçamento", paymentDate: "data de pagamento",
  organizer: "banca", payAmount: "remuneração", rpaFirstAmount: "valor do primeiro RPA",
  rpaFirstPercent: "percentual do primeiro RPA", date: "data da prova", scheduleDetails: "cronograma",
  type: "tipo de espaço", sectorId: "setor", spaceId: "espaço", functionId: "função",
  arrivalTime: "horário de chegada", additionalPayAmount: "adicional",
};

export function differences(before: object, after: object) {
  const notes: string[] = [];
  for (const [key, title] of Object.entries(structuralFields)) {
    if (!(key in before && key in after)) continue;
    const from = display(Reflect.get(before, key)), to = display(Reflect.get(after, key));
    if (from !== to) notes.push(title + " de " + from + " para " + to);
  }
  const changed = Object.entries(privateFields).filter(([key]) =>
    key in before && key in after &&
    JSON.stringify(Reflect.get(before, key)) !== JSON.stringify(Reflect.get(after, key)));
  if (changed.length) notes.push("Alterações em " + changed.map(([, title]) => title).join(", "));
  return notes;
}

type Data = Record<string, unknown>;
function record(value: unknown): Data {
  return value && typeof value === "object" ? value as Data : {};
}

export function operationNotes(action: string, req: {
  user?: object; params?: Data; body?: Data; query?: Data;
}, result: unknown): string[] {
  const route = auditRoute(action);
  const params = record(req.params), body = record(req.body), query = record(req.query);
  const row = record(result);
  const notes: string[] = [];
  const eventId = / (?:banca\/)?events\/:id(?:\/|$)/.test(route) ? params.id : params.eventId;
  const event = req.user && scopedEvents.get(req.user);
  if (eventId && event?.id === eventId && route !== "PUT events/:id") notes.push(named("Evento", event.name));
  if (reference(eventId)) notes.push("Evento #" + reference(eventId));
  notes.push(...(annotation(result)?.notes ?? []));

  if (route.startsWith("GET ")) {
    if (Array.isArray(result)) notes.push("Registros retornados: " + result.length);
    if (route === "GET master/logs" || route === "GET master/logs/pdf") {
      for (const key of ["start", "end"] as const) {
        const date = query[key];
        if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date))
          notes.push((key === "start" ? "De " : "Até ") + date.split("-").reverse().join("/"));
      }
      if (typeof query.method === "string" && /^(GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS)$/.test(query.method))
        notes.push("Método " + query.method);
      if (query.actorId) notes.push(query.actorId === "anonymous" ? "Somente anônimos" : "Filtro por usuário");
    }
    if (route === "GET master/finance" && typeof query.month === "string" && /^\d{4}-\d{2}$/.test(query.month))
      notes.push("Competência " + query.month);
    if (route === "GET events/:id/mailbags") notes.push(query.archived === "true" ? "Arquivados" : "Atuais");
  }

  if (/^(POST|PUT) (events\/:id\/.*|functions\/:functionId|functions)$/.test(route) &&
      /\/(venues|buildings|floors|sectors|spaces|functions)(\/:\w+)?$| functions(\/:functionId)?$/.test(route))
    notes.push(named("Identificação", row.name));

  const resourceKeys = {
    venueId: "Local", buildingId: "Prédio", floorId: "Andar", sectorId: "Setor", spaceId: "Espaço",
    functionId: "Função", itemId: "Item", stepId: "Passo", bagId: "Malote", checkId: "Conferência",
    expenseId: "Despesa", invoiceId: "Cobrança", assignmentId: "Alocação",
  };
  for (const [key, title] of Object.entries(resourceKeys)) {
    const code = reference(params[key]);
    if (code) notes.push(title + " #" + code);
  }
  if (route.includes("/expenses") && reference(row.id)) notes.push("Despesa #" + reference(row.id));
  if (route === "GET whatsapp/settings/backups/:id" && reference(params.id))
    notes.push("Comprovante #" + reference(params.id));
  if (route === "POST events/:id/coordination-steps" && Array.isArray(body.steps))
    notes.push("Passos enviados: " + body.steps.length);
  if (route === "DELETE events/:id/coordination-phases/:prefix" && Number.isInteger(row.steps))
    notes.push("Passos removidos: " + row.steps);
  if (route === "PUT events/:eventId/notices/messages") {
    const models = Object.entries({ invitation: "convite", registration: "cadastro", payment: "pagamento",
      training: "treinamento", rsvp: "presença" }).filter(([key]) => key in body).map(([, title]) => title);
    if (models.length) notes.push("Modelos enviados: " + models.join(", "));
  }
  if (route === "POST events/:id/assistants" || route === "PUT events/:id/assistants/:userId/floor") {
    if (row.allFloors === true) notes.push("Todos os andares");
    else if (Array.isArray(row.floorAssignments)) {
      const floors = row.floorAssignments.map(item => label(record(record(item).floor).name)).filter(Boolean);
      notes.push(floors.length ? "Andares: " + floors.join(", ") : "Sem andar designado");
    }
  }
  if (route === "POST events/:id/mailbags" && reference(row.id)) notes.push("Malote #" + reference(row.id));
  if (route.includes("/mailbags")) {
    const stage = row.stage ?? params.stage;
    if (stage === "ABERTURA" || stage === "FECHAMENTO") notes.push("Etapa " + stage.toLowerCase());
    const seal = row.sealStatus ?? body.sealStatus;
    if (seal === "INTEGRO" || seal === "VIOLADO" || seal === "AUSENTE")
      notes.push("Lacre " + (seal === "INTEGRO" ? "íntegro" : seal.toLowerCase()));
  }
  if (route.includes("/mailbags/restart/") && Number.isInteger(row.count))
    notes.push("Conferências arquivadas: " + row.count);
  if (route === "GET whatsapp/settings/backups" && Array.isArray(row.items))
    notes.push("Comprovantes retornados: " + row.items.length);
  if (route === "POST events/:id/participant-invitations" && row.expiresAt instanceof Date)
    notes.push("Validade até " + row.expiresAt.toLocaleString("pt-BR", { timeZone: "UTC" }) + " UTC");
  if (typeof row.sent === "boolean") notes.push(row.sent ? "Envio confirmado" : "Envio não confirmado");
  if (route.endsWith("/payment") && row.paymentDone === true && typeof row.notificationSent === "boolean")
    notes.push(row.notificationSent ? "Aviso enviado" : "Envio do aviso não confirmado");
  if (route === "POST events/:eventId/notices" && Array.isArray(row.results)) {
    const sent = row.results.filter(item => record(item).sent === true).length;
    notes.push(body.type === "training" ? "Treinamento" : "Confirmação de presença",
      "Envios confirmados: " + sent + " de " + row.results.length);
  }
  if (route.endsWith("/notices/reminder") && Number.isInteger(body.rsvpLeadDays))
    notes.push("Antecedência em dias: " + body.rsvpLeadDays);
  if (route.endsWith("/toggle") && typeof row.checked === "boolean")
    notes.push(row.checked ? "Concluído" : "Reaberto");
  if (route.includes("/checklist") && Number.isInteger(row.quantity)) notes.push("Quantidade: " + row.quantity);
  if (route.includes("/invoices") && row.periodStart instanceof Date)
    notes.push("Competência " + row.periodStart.toISOString().slice(0, 7));
  if (route.includes("/expenses") && typeof body.dueDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.dueDate))
    notes.push("Vencimento " + body.dueDate.split("-").reverse().join("/"));
  if (route === "POST participants/registration-requests/:requestId/approve")
    notes.push(row.createdAccount ? "Conta criada" : "Conta existente vinculada");
  if (route === "POST whatsapp/settings/pair") notes.push(row.qrCode ? "QR Code gerado" : "Conexão existente");
  if (route === "PUT whatsapp/settings/invitation-url") notes.push(row.publicUrl ? "Link configurado" : "Link removido");
  if (route === "PATCH master/coordinators/:id" || route === "POST master/coordinators") {
    const user = route.startsWith("POST") ? record(row.coordinator) : row;
    if (typeof user.vipAccess === "boolean") notes.push(user.vipAccess ? "Acesso VIP" : "Plano mensal");
    if (typeof user.active === "boolean") notes.push(user.active ? "Conta ativa" : "Conta inativa");
  }
  if (route === "PATCH users/me" || route.includes("banca/board-members")) {
    const fields = Object.entries({ name: "nome", email: "e-mail", phone: "telefone", password: "senha",
      pixKey: "chave Pix", cpf: "CPF" }).filter(([key]) => key in body).map(([, title]) => title);
    if (fields.length) notes.push("Campos enviados: " + fields.join(", "));
  }
  return notes.filter(Boolean);
}
