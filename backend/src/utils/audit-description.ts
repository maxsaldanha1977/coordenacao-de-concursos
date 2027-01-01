import { label, reference } from "./audit-operation";
import { auditRoute, fieldNames } from "./audit-user";

const operations: Record<string, string> = {
  // Rotas descontinuadas ainda presentes no histórico.
  "PUT users/me/participant-registration-links": "Atualizou os links de cadastro de participantes",
  "POST users/me/google-forms/connect": "Solicitou a conexão com o Google Forms",
  "GET master/board-members": "Listou os membros da banca",
  "POST master/board-members": "Cadastrou um membro da banca",
  "PUT master/board-members/:id": "Atualizou o membro da banca",
  "DELETE master/board-members/:id": "Excluiu o membro da banca",

  "GET events/organizers": "Consultou as bancas organizadoras",
  "GET events/count-alerts": "Consultou os alertas de quantitativos",
  "GET events": "Listou os eventos",
  "GET events/:id/function-catalog": "Consultou o catálogo de funções disponíveis no evento",
  "GET events/:id/team-candidates": "Consultou os candidatos à equipe do evento",
  "GET events/:id/dashboard": "Consultou o painel do evento",
  "GET events/:id/notifications": "Consultou os envios de notificações",
  "GET events/:id/mailbags": "Consultou os malotes",
  "GET banca/board-members": "Listou os membros da banca",
  "GET banca/events": "Consultou os eventos da banca",
  "GET participants": "Listou os participantes cadastrados",
  "GET participants/directory": "Consultou o catálogo de participantes",
  "GET participants/registration-requests": "Listou as solicitações de cadastro de participantes",
  "GET event-rsvps/:eventId/team": "Consultou as confirmações de presença da equipe",
  "GET events/:eventId/notices/messages": "Consultou os modelos de mensagens do evento",
  "GET whatsapp/settings": "Consultou a conexão do WhatsApp",
  "GET whatsapp/settings/backups": "Listou os comprovantes de envio do WhatsApp",
  "GET whatsapp/settings/backups/:id": "Baixou um comprovante do WhatsApp",
  "GET functions": "Consultou o catálogo de funções",
  "GET dashboard/absences": "Consultou o painel de ausências",
  "GET dashboard/me": "Consultou o próprio painel",
  "GET dashboard/attendance-changes": "Acompanhou as alterações de presença",
  "GET users/me": "Consultou o próprio perfil",
  "GET users/me/rpa-template": "Consultou o modelo de RPA",
  "GET privacy/subscription": "Consultou a situação da assinatura",
  "GET master/coordinator-registrations": "Listou os pedidos de cadastro de coordenadores",
  "GET master/coordinators": "Listou os coordenadores e as mensalidades",
  "GET master/finance": "Consultou o financeiro administrativo",
  "GET master/logs/users": "Consultou os usuários disponíveis no filtro de auditoria",
  "GET master/logs/pdf": "Exportou os logs do sistema em PDF",
  "GET master/logs": "Consultou os logs do sistema",
  "POST events/:id/count-reports": "Solicitou o envio do relatório de quantitativos",
  "POST events": "Criou o evento",
  "POST events/:id/expenses": "Registrou uma despesa do evento",
  "PUT events/:id/expenses/:expenseId/reverse": "Estornou uma despesa do evento",
  "PUT events/:id": "Atualizou o evento",
  "PUT events/:id/coordinator-space": "Alterou o espaço da coordenação",
  "DELETE events/:id": "Excluiu o evento",
  "POST events/:id/venues": "Cadastrou um local de prova",
  "POST events/:id/venues/clone/:sourceVenueId": "Copiou um local de prova",
  "PUT events/:id/venues/:venueId": "Atualizou o local de prova",
  "DELETE events/:id/venues/:venueId": "Excluiu o local de prova",
  "POST events/:id/venues/:venueId/buildings": "Cadastrou um prédio",
  "PUT events/:id/venues/:venueId/buildings/:buildingId": "Atualizou o prédio",
  "DELETE events/:id/venues/:venueId/buildings/:buildingId": "Excluiu o prédio",
  "POST events/:id/buildings/:buildingId/floors": "Cadastrou um andar",
  "PUT events/:id/buildings/:buildingId/floors/:floorId": "Atualizou o andar",
  "DELETE events/:id/buildings/:buildingId/floors/:floorId": "Excluiu o andar",
  "POST events/:id/floors/:floorId/sectors": "Cadastrou um setor",
  "PUT events/:id/floors/:floorId/sectors/:sectorId": "Atualizou o setor",
  "DELETE events/:id/floors/:floorId/sectors/:sectorId": "Excluiu o setor",
  "POST events/:id/floors/:floorId/spaces": "Cadastrou um espaço",
  "PUT events/:id/floors/:floorId/spaces/:spaceId": "Atualizou o espaço",
  "PUT events/:id/floors/:floorId/student-counts": "Registrou os quantitativos de alunos das salas",
  "DELETE events/:id/floors/:floorId/spaces/:spaceId": "Excluiu o espaço",
  "POST events/:id/functions": "Cadastrou uma função no evento",
  "PUT events/:id/functions/:functionId": "Atualizou a função do evento",
  "DELETE events/:id/functions/:functionId": "Excluiu a função do evento",
  "POST events/:id/participant-invitations": "Solicitou o convite de um participante",
  "POST events/:id/participations": "Incluiu um participante no evento",
  "POST events/:id/participants": "Cadastrou um participante no evento",
  "POST events/:id/assistants": "Adicionou um auxiliar",
  "PUT events/:id/assistants/:userId/floor": "Alterou o andar do auxiliar",
  "DELETE events/:id/assistants/:userId": "Removeu o auxiliar",
  "POST events/:id/participants/:userId/credentials/retry": "Solicitou o reenvio das credenciais do participante",
  "PUT events/:id/participants/:userId": "Atualizou o participante do evento",
  "DELETE events/:id/participants/:userId": "Removeu o participante do evento",
  "DELETE events/:id/participants/:userId/assignment": "Desfez a alocação do participante",
  "DELETE events/:id/assignments/:assignmentId": "Removeu uma alocação",
  "POST events/:id/assignments": "Registrou uma alocação",
  "POST events/:id/checklist": "Criou um item da lista de verificação",
  "POST events/:id/checklist/coordination": "Adicionou a lista de verificação da coordenação",
  "PUT events/:id/coordination-phases/:prefix": "Atualizou a fase da coordenação",
  "DELETE events/:id/coordination-phases/:prefix": "Excluiu a fase da coordenação",
  "POST events/:id/coordination-steps": "Criou uma etapa da coordenação",
  "PUT events/:id/coordination-steps/:stepId": "Atualizou a etapa da coordenação",
  "DELETE events/:id/coordination-steps/:stepId": "Excluiu a etapa da coordenação",
  "POST events/:id/coordination-steps/:stepId/toggle": "Alterou a conclusão da etapa da coordenação",
  "PUT events/:id/checklist/:itemId": "Atualizou o item da lista de verificação",
  "DELETE events/:id/checklist/:itemId": "Excluiu o item da lista de verificação",
  "POST events/:id/checklist/:itemId/toggle": "Alterou a conclusão do item da lista de verificação",
  "POST events/:id/presence": "Atualizou a frequência do participante",
  "PUT events/:id/participants/:userId/payment": "Atualizou o pagamento do participante",
  "POST events/:id/participants/:userId/payment-notification/retry": "Solicitou o reenvio do aviso de pagamento",
  "POST events/:id/open": "Abriu o evento",
  "POST events/:id/reopen": "Reabriu o evento",
  "POST events/:id/mailbags/restart/:stage": "Reiniciou a conferência dos malotes",
  "PUT events/:id/mailbags/:bagId/checks/:checkId": "Atualizou a conferência do malote",
  "POST events/:id/mailbags": "Cadastrou um malote",
  "POST events/:id/mailbags/:bagId/close-check": "Encerrou a conferência do malote",
  "POST events/:id/close": "Encerrou o evento",
  "POST banca/board-members": "Cadastrou um membro da banca",
  "PUT banca/board-members/:id": "Atualizou o membro da banca",
  "DELETE banca/board-members/:id": "Excluiu o membro da banca",
  "POST banca/events/:id/responsaveis": "Vinculou um responsável ao evento",
  "DELETE banca/events/:id/responsaveis/:userId": "Removeu um responsável do evento",
  "POST participants": "Cadastrou um participante",
  "PUT participants/:participantId": "Atualizou o cadastro do participante",
  "DELETE participants/:participantId": "Removeu o participante da lista do coordenador",
  "POST participants/registration-requests/:requestId/approve": "Aprovou o cadastro do participante",
  "POST participants/registration-requests/:requestId/reject": "Recusou o cadastro do participante",
  "POST participants/registration-requests/:requestId/retry-notification": "Solicitou o reenvio da notificação de cadastro",
  "POST participants/registration-requests/:requestId/retry-credentials": "Solicitou o reenvio das credenciais",
  "POST event-invitations/preview": "Consultou a prévia do convite",
  "POST event-invitations/confirm": "Confirmou o convite",
  "POST event-rsvps/preview": "Consultou a solicitação de confirmação de presença",
  "POST event-rsvps/respond": "Respondeu à solicitação de confirmação de presença",
  "PUT events/:eventId/notices/messages": "Atualizou as mensagens do evento",
  "PUT events/:eventId/notices/reminder": "Configurou o lembrete do evento",
  "POST events/:eventId/notices": "Solicitou o envio de avisos do evento",
  "POST whatsapp/settings/pair": "Iniciou o pareamento do WhatsApp",
  "DELETE whatsapp/settings/connection": "Desconectou o WhatsApp",
  "PUT whatsapp/settings/invitation-url": "Atualizou o link de convite do WhatsApp",
  "POST functions": "Cadastrou uma função",
  "PUT functions/:functionId": "Atualizou a função",
  "DELETE functions/:functionId": "Desativou a função do catálogo",
  "PUT users/me/rpa-template": "Atualizou o modelo de RPA",
  "PATCH users/me": "Atualizou o próprio perfil",
  "POST privacy/deletion-request": "Solicitou a exclusão dos próprios dados",
  "DELETE privacy/participants/:userId": "Excluiu os dados do participante",
  "PATCH master/credentials": "Atualizou as credenciais do administrador",
  "DELETE master/coordinator-registrations/:id": "Recusou o cadastro do coordenador",
  "POST master/coordinators": "Cadastrou um coordenador",
  "PATCH master/coordinators/:id": "Atualizou o cadastro do coordenador",
  "POST master/coordinators/:id/invoices/:invoiceId/paid": "Atualizou o pagamento da mensalidade",
  "POST master/coordinators/:id/invoices": "Gerou uma cobrança de mensalidade",
  "DELETE master/coordinators/:id": "Excluiu o coordenador",
  "POST master/expenses": "Registrou uma despesa administrativa",
  "PATCH master/expenses/:id": "Atualizou a despesa administrativa",
  "POST master/expenses/:id/paid": "Confirmou o pagamento da despesa administrativa",
  "DELETE master/expenses/:id/paid": "Reabriu a despesa administrativa",
  "DELETE master/expenses/:id": "Excluiu a despesa administrativa",
};

const businessActions: Record<string, string> = {
  MASTER_INITIAL_CREDENTIALS_CHANGED: "Alterou as credenciais iniciais do administrador",
  MASTER_CREDENTIALS_CHANGED: "Atualizou as credenciais do administrador",
  COORDINATOR_CREATED: "Cadastrou um coordenador",
  COORDINATOR_UPDATED: "Atualizou o cadastro do coordenador",
  COORDINATOR_DATA_DELETED: "Excluiu os dados do coordenador",
  COORDINATOR_REGISTRATION_REJECTED: "Recusou o cadastro do coordenador",
  PARTICIPANT_REGISTRATION_APPROVED: "Aprovou o cadastro do participante",
  PARTICIPANT_REGISTRATION_REJECTED: "Recusou o cadastro do participante",
  PARTICIPANT_DATA_DELETION: "Excluiu os dados do participante",
  BOARD_MEMBER_UPDATED: "Atualizou o membro da banca",
  BOARD_MEMBER_DELETED: "Excluiu o membro da banca",
  SUBSCRIPTION_INVOICE_PAID: "Confirmou o pagamento da mensalidade",
  SUBSCRIPTION_PAYMENT_REVERTED: "Desfez a confirmação de pagamento da mensalidade",
  SUBSCRIPTION_INVOICE_CREATED: "Gerou uma cobrança de mensalidade",
  EXPENSE_CREATE: "Registrou uma despesa administrativa",
  EXPENSE_UPDATE: "Atualizou a despesa administrativa",
  EXPENSE_PAY: "Confirmou o pagamento da despesa administrativa",
  EXPENSE_REOPEN: "Reabriu a despesa administrativa",
  EXPENSE_DELETE: "Excluiu a despesa administrativa",
};

// Apenas valores específicos da operação podem integrar a descrição persistida.
export function describeRequest(action: string, body?: Record<string, unknown>, result?: Record<string, unknown>) {
  const route = auditRoute(action);
  switch (route) {
    case "POST participants":
      if (result?.createdAccount === false) return "Atualizou o cadastro do participante";
      break;
    case "POST events/:id/presence":
      if (result?.attendance === "PRESENTE") return "Registrou a presença do participante";
      if (result?.attendance === "FALTOU") return "Registrou a falta do participante";
      break;
    case "PUT events/:id/participants/:userId/payment":
      if (typeof result?.paymentDone === "boolean")
        return result.paymentDone ? "Confirmou o pagamento do participante" : "Desfez o pagamento do participante";
      break;
    case "POST master/coordinators/:id/invoices/:invoiceId/paid":
      if (body) return body.paid === false ? "Desfez a confirmação de pagamento da mensalidade" : "Confirmou o pagamento da mensalidade";
      break;
    case "POST event-rsvps/respond":
      if (typeof body?.confirmed === "boolean")
        return body.confirmed ? "Confirmou que comparecerá ao evento" : "Informou que não comparecerá ao evento";
      break;
    case "POST events/:id/checklist/:itemId/toggle":
      if (typeof result?.checked === "boolean")
        return result.checked ? "Concluiu o item da lista de verificação" : "Reabriu o item da lista de verificação";
      break;
    case "POST events":
    case "PUT events/:id":
      if (label(result?.name)) return operations[route] + " “" + label(result?.name) + "”";
      break;
  }
  return operations[route];
}

export function detailText({ id, action, details, targetName }: {
  id?: string; action: string; details: unknown; targetName?: string;
}) {
  const data = details && typeof details === "object" ? details as Record<string, unknown> : {};
  const name = targetName?.replace(/\s+/g, " ").trim();
  const fields = fieldNames(data);
  let subject = name ? " · " + name : "";
  if (!name && ["PATCH master/coordinators/:id", "POST master/coordinators",
      "PUT participants/:participantId", "POST participants", "PUT events/:id/participants/:userId",
      "POST events/:id/participants"].includes(auditRoute(action))) {
    subject = " · Nome indisponível no histórico";
  }
  const parts: string[] = [];
  if (fields.length) parts.push("Alterações em " + fields.join(", "));
  else if (Array.isArray(data.fields)) parts.push("Nenhuma mudança nos campos comparados");
  if (Array.isArray(data.notes)) parts.push(...data.notes.filter((note): note is string => typeof note === "string"));
  if (action === "COORDINATOR_UPDATED" || action === "COORDINATOR_CREATED") {
    if (typeof data.active === "boolean") parts.push(data.active ? "Conta ativa" : "Conta inativa");
    if (typeof data.vipAccess === "boolean") parts.push(data.vipAccess ? "Acesso VIP" : "Plano mensal");
    if (data.monthlyFee != null) parts.push("Mensalidade informada");
  }
  if (data.passwordChanged === true) parts.push("Senha alterada");
  if (typeof data.status === "number") parts.push("HTTP " + data.status);
  if (reference(id)) parts.push("Ref. " + reference(id));
  const operation = describeRequest(action);
  const business = action.endsWith("_DELETION_REQUESTED")
    ? "Solicitou a exclusão dos próprios dados" : businessActions[action];
  const title = operation && typeof data.description === "string" ? data.description
    : operation || business || "Operação registrada";
  return [title + subject, ...new Set(parts)].join(" · ");
}
