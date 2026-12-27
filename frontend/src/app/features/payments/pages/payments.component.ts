import { EventFinanceComponent } from "../components/event-finance.component";
import { rpaParts } from "../models/rpa-split";
import { RPA_STYLES } from "../models/rpa-styles";
import { RpaEditorComponent } from "../components/rpa-editor.component";
import { templateHtml, rpaContent } from "../models/rpa-document";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { DashboardService } from "../../dashboard/services/dashboard.service";
import { PhoneNumberComponent } from "../../../shared/components/phone-number.component";
import Swal from "sweetalert2";
import { DEFAULT_RPA_TEMPLATE } from "../models/payments.model";
import { OperationsService } from "../../operations/services/operations.service";
import { PaymentsService } from "../services/payments.service";
import { Component, inject } from "@angular/core";
import { WorkspaceViewModel } from "../../../core/layout/workspace.viewmodel";
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { MatButtonModule } from "@angular/material/button";
import { MatIconModule } from "@angular/material/icon";
import { MatTooltipModule } from "@angular/material/tooltip";
import { MatExpansionModule } from "@angular/material/expansion";

@Component({
  selector: "app-payments",
  standalone: true,
  imports: [EventFinanceComponent, PhoneNumberComponent, RpaEditorComponent,
    CommonModule,
    FormsModule,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    MatExpansionModule,
  ],
  styleUrl: "./payments.component.scss",
  templateUrl: "./payments.component.html",
})
export class PaymentsComponent {
  readonly app = inject(WorkspaceViewModel);
  private readonly paymentsApi = inject(PaymentsService);
  private readonly operationsApi = inject(OperationsService);

  constructor() {
    const dashboard = inject(DashboardService);
    if (this.app.user?.role !== "COORDENADOR") return;
    dashboard.liveAttendance("COORDENADOR").pipe(takeUntilDestroyed()).subscribe(rows => {
      const absent = new Set(rows.map((row: { participationId: string }) => row.participationId));
      for (const event of this.app.paymentEvents) {
        for (const member of event.participations) {
          if (member.id) member.attendance = absent.has(member.id) ? "FALTOU" : "PRESENTE";
        }
      }
    });
  }

  paymentBlocked(participant: any): boolean {
    return participant.attendance === "FALTOU" && !participant.paymentDone;
  }

  saveRpaTemplate() {
    const html = rpaContent(templateHtml(this.app.rpaTemplate));
    const check = document.createElement("template");
    check.innerHTML = html;
    if (!check.content.textContent?.trim() || html.length > 80000) {
      this.app.showError(null, "Preencha o recibo ou reduza o tamanho do modelo.");
      return;
    }
    this.app.rpaTemplateSaving = true;
    this.paymentsApi.saveRpaTemplate({ ...this.app.rpaTemplate, html })
      .subscribe({
        next: (response) => {
          this.app.rpaTemplate = this.app.normalizeRpaTemplate(response.rpaTemplate);
          this.app.rpaTemplateSaving = false;
          this.app.successAlert(
            "Modelo salvo",
            "O modelo do RPA será usado nas próximas impressões.",
          );
        },
        error: (e) => {
          this.app.rpaTemplateSaving = false;
          this.app.showError(e, "Não foi possível salvar o modelo do RPA.");
        },
      });
  }

  restoreDefaultRpaTemplate() {
    this.app.rpaTemplate = { ...DEFAULT_RPA_TEMPLATE };
  }

  private participantPaymentFunction(event: any, participant: any) {
    if (participant.paymentDone) return participant.paymentSnapshot ?? null;
    const assistant = event?.assistants?.find((entry: any) => entry.userId === participant.userId);
    if (assistant) return assistant.function ?? null;
    return participant.assignments?.[0]?.function ?? participant.invitedFunction ?? null;
  }

  participantPaymentFunctionName(event: any, participant: any): string {
    return (
      this.participantPaymentFunction(event, participant)?.name ||
      "Função não definida"
    );
  }

  paymentParts(event: any, participant: any) {
    const parts = rpaParts(this.participantPaymentFunction(event, participant));
    return parts?.second ? parts : null;
  }

  participantPaymentAmount(event: any, participant: any): number | null {
    if (participant.paymentDone) {
      const total = participant.paymentSnapshot?.total;
      return total == null ? null : Number(total);
    }
    const paymentFunction = this.participantPaymentFunction(event, participant);
    const rawAmount = paymentFunction?.payAmount;
    if (rawAmount === null || rawAmount === undefined || rawAmount === "")
      return null;
    const amount = Number(rawAmount);
    if (!Number.isFinite(amount) || amount < 0) return null;
    return amount + this.participantAdditionalPayAmount(participant);
  }

  participantAdditionalPayAmount(participant: any): number {
    if (participant.paymentDone) return Number(participant.paymentSnapshot?.additionalPayAmount ?? 0);
    const assignment = participant?.assignments?.[0];
    if (!assignment?.additionalTime) return 0;
    const rawAdditional = assignment?.additionalPayAmount;
    if (
      rawAdditional === null ||
      rawAdditional === undefined ||
      rawAdditional === ""
    )
      return 0;
    const amount = Number(rawAdditional);
    return Number.isFinite(amount) && amount >= 0 ? amount : 0;
  }

  eventKey(_: number, event: { id: string }) { return event.id; }

  paymentSummary(event: any) {
    const participants = event?.participations || [];
    let due = 0;
    let paid = 0;
    let paidCount = 0;
    let pendingCount = 0;
    let unknownCount = 0;
    for (const participant of participants) {
      if (this.paymentBlocked(participant)) continue;
      const amount = this.participantPaymentAmount(event, participant);
      if (amount === null) unknownCount++;
      else {
        due += Math.round(amount * 100);
        if (participant.paymentDone) paid += Math.round(amount * 100);
      }
      if (participant.paymentDone) paidCount++;
      else pendingCount++;
    }
    for (const row of event.paymentHistory || []) {
      if (!["DESLIGAMENTO", "RECUSA"].includes(row.action) || !row.snapshot) continue;
      paidCount++;
      if (row.snapshot.total == null) unknownCount++;
      else {
        due += Math.round(Number(row.snapshot.total) * 100);
        paid += Math.round(Number(row.snapshot.total) * 100);
      }
    }
    return { due: due / 100, paid: paid / 100, open: Math.max(due - paid, 0) / 100, paidCount, pendingCount, unknownCount };
  }

  private participantRpaMarkup(event: any, participant: any): string | null {
    if (this.paymentBlocked(participant)) return null;
    const total = this.participantPaymentAmount(event, participant);
    if (total === null) return null;
    const assignment = participant.assignments?.[0];
    const paymentFunction = this.participantPaymentFunction(event, participant);
    const assistant = (event.assistants || []).find(
      (entry: any) => entry.userId === participant?.userId,
    );
    const space = assignment?.space;
    const baseAmount = Number(paymentFunction?.payAmount);
    const additionalAmount = this.participantAdditionalPayAmount(participant);
    const currency = (amount: number) =>
      new Intl.NumberFormat("pt-BR", {
        style: "currency",
        currency: "BRL",
      }).format(amount);
    const eventDate = event.date
      ? new Date(event.date).toLocaleDateString("pt-BR", { timeZone: "UTC" })
      : "Não informada";
    const location = space
      ? [
          space.floor?.venue?.name,
          space.floor?.building?.name,
          space.floor?.name,
          space.name,
        ]
          .filter(Boolean)
          .join(" · ")
      : assistant
        ? this.app.assistantFloorLabel(assistant)
        : "";
    const participantName =
      participant.user?.name || "Participante sem nome";
    const functionName =
      paymentFunction?.name || "Função não definida";
    const coordinatorName =
      event.coordinator?.name || this.app.user?.name || "Não informado";
    const paymentStatus = participant.paymentDone
      ? "PAGAMENTO CONFIRMADO"
      : "PAGAMENTO PENDENTE";
    const parts = rpaParts(paymentFunction);
    const templateValues = {
      nome: participantName,
      email: participant.user?.email || "Não informado",
      contratante: coordinatorName,
      data_emissao: new Date().toLocaleDateString("pt-BR"),
      cpf: this.app.formatBrazilianCpf(participant.user?.cpf) || "Não informado",
      evento: event.name || "Evento",
      data_evento: eventDate,
      funcao: functionName,
      ambiente: location || "Não informado",
      valor_base: currency(baseAmount),
      valor_parte_1: currency(parts?.first ?? baseAmount),
      valor_parte_2: currency(parts?.second ?? 0),
      adicional: currency(additionalAmount),
      valor_total: currency(total),
      status: paymentStatus,
    };
    const template = this.app.normalizeRpaTemplate(this.app.rpaTemplate);
    const content = rpaContent(templateHtml(template), templateValues, additionalAmount <= 0);
    return `<article class="rpa-document">${content}</article>`;
  }

  previewRpaTemplate(dialog: HTMLDialogElement, frame: HTMLIFrameElement) {
    const receipt = this.participantRpaMarkup(
      { name: "Concurso de exemplo", date: "2026-10-18", coordinator: { name: "Coordenação de exemplo" } },
      {
        user: { name: "Ana Silva", cpf: "00000000000", email: "ana@example.com" },
        assignments: [{
          function: { name: "Fiscal de sala", payAmount: 150, rpaFirstPercent: 60 },
          space: { name: "Sala 12", floor: { name: "1º andar", building: { name: "Bloco A" } } },
          additionalTime: true,
          additionalPayAmount: 30,
        }],
      },
    );
    if (!receipt) return;
    frame.srcdoc = this.rpaDocumentHtml("Prévia do RPA", [receipt]);
    dialog.showModal();
  }

  private rpaDocumentHtml(title: string, documents: string[]) {
    return `<!doctype html>
      <html lang="pt-BR">
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1">
          <title>${this.app.escapePopupHtml(title)}</title>
          <style>
            ${RPA_STYLES}
          </style>
        </head>
        <body>${documents.join("")}</body>
      </html>`;
  }

  private printRpaDocuments(title: string, documents: string[]) {
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      this.app.showError(
        null,
        "Não foi possível abrir os RPAs. Permita pop-ups para este site e tente novamente.",
      );
      return;
    }
    const html = this.rpaDocumentHtml(title, documents);
    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.focus();
    window.setTimeout(() => {
      if (!printWindow.closed) printWindow.print();
    }, 250);
  }

  participantsWithRpaAmount(event: any): any[] {
    return (event?.participations || []).filter(
      (participant: any) =>
        !this.paymentBlocked(participant) && this.participantPaymentAmount(event, participant) !== null,
    );
  }

  private paymentEventFromButton(clickEvent: MouseEvent): any | null {
    const button = clickEvent.currentTarget;
    if (!(button instanceof HTMLButtonElement)) return null;
    return (
      this.app.paymentEvents.find((event) => event.id === button.dataset.eventId) ||
      null
    );
  }

  printEventRpasFromButton(clickEvent: MouseEvent) {
    const event = this.paymentEventFromButton(clickEvent);
    if (!event) {
      this.app.showError(null, "Não foi possível identificar o evento para impressão.");
      return;
    }
    this.printEventRpas(event);
  }

  printParticipantRpaFromButton(clickEvent: MouseEvent) {
    const button = clickEvent.currentTarget;
    const event = this.paymentEventFromButton(clickEvent);
    const participantIndex =
      button instanceof HTMLButtonElement
        ? Number(button.dataset.participantIndex)
        : Number.NaN;
    const participant = Number.isInteger(participantIndex)
      ? event?.participations?.[participantIndex]
      : null;
    if (!event || !participant) {
      this.app.showError(
        null,
        "Não foi possível identificar o participante para gerar o RPA.",
      );
      return;
    }
    this.printParticipantRpa(event, participant);
  }

  printParticipantRpa(event: any, participant: any) {
    const document = this.participantRpaMarkup(event, participant);
    if (!document) {
      this.app.showError(
        null,
        "Defina o valor base da função antes de gerar o RPA.",
      );
      return;
    }
    this.printRpaDocuments(
      `RPA - ${participant.user?.name || "Participante"}`,
      [document],
    );
  }

  printEventRpas(event: any) {
    const participants = this.participantsWithRpaAmount(event);
    if (!participants.length) {
      this.app.showError(
        null,
        "Nenhum participante tem valor definido para gerar o RPA.",
      );
      return;
    }
    this.printRpaDocuments(
      `RPAs - ${event.name || "Evento"}`,
      participants
        .map((participant) => this.participantRpaMarkup(event, participant))
        .filter((document): document is string => document !== null),
    );
  }

  get paymentTotals() {
    const totals = this.app.paymentEvents.reduce(
      (total, event) => {
        const summary = this.paymentSummary(event);
        total.due += summary.due;
        total.paid += summary.paid;
        total.paidCount += summary.paidCount;
        total.pendingCount += summary.pendingCount;
        total.unknownCount += summary.unknownCount;
        return total;
      },
      { due: 0, paid: 0, open: 0, paidCount: 0, pendingCount: 0, unknownCount: 0 },
    );
    totals.open = Math.max(totals.due - totals.paid, 0);
    return totals;
  }

  async copyPixKey(participant: any) {
    if (this.paymentBlocked(participant)) return;
    const pixKey = String(participant.user?.pixKey || "").trim();
    if (!pixKey) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(pixKey);
      } else {
        const input = document.createElement("textarea");
        input.value = pixKey;
        input.style.position = "fixed";
        input.style.opacity = "0";
        document.body.appendChild(input);
        input.select();
        const copied = document.execCommand("copy");
        input.remove();
        if (!copied) throw new Error("Clipboard indisponível");
      }
      void Swal.fire({
        toast: true,
        position: "top-end",
        icon: "success",
        title: "Chave Pix copiada",
        showConfirmButton: false,
        timer: 1800,
        timerProgressBar: true,
      });
    } catch {
      this.app.showError(null, "Não foi possível copiar a chave Pix.");
    }
  }

  retryPaymentNotification(event: any, p: any) {
    if (!p?.paymentDone) {
      this.app.showError(
        null,
        "Só é possível reenviar o aviso após confirmar o pagamento.",
      );
      return;
    }
    this.operationsApi.retryPaymentNotification(event.id, p.userId, {})
      .subscribe({
        next: (r) => {
          if (r.sent) {
            p.paymentNotificationFailed = false;
            this.app.successAlert(
              "Aviso enviado pelo WhatsApp",
              "A confirmação de pagamento foi reenviada.",
            );
          } else
            this.app.showError(
              null,
              r.message || "Não foi possível enviar o aviso pelo WhatsApp.",
            );
        },
        error: (e) => this.app.showError(e, "Não foi possível reenviar o aviso pelo WhatsApp."),
      });
  }

  async setPaymentFromReport(event: any, participant: any, paymentDone: boolean) {
    if (paymentDone && this.paymentBlocked(participant)) return;
    if (!paymentDone) {
      const decision = await Swal.fire({
        title: "Estornar registro de pagamento?",
        text: "O lançamento ficará no histórico.",
        showCancelButton: true, confirmButtonText: "Registrar estorno", cancelButtonText: "Cancelar",
      });
      if (decision.isConfirmed) this.savePaymentStatus(event.id, participant, false);
      return;
    }
    const amount = this.participantPaymentAmount(event, participant);
    const amountText = amount == null
      ? "Atenção! O pagamento ficará sem valor histórico e sem RPA. Defina a remuneração em Equipe antes de confirmar se quiser registrar o valor."
      : "Valor a registrar: " + amount.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
    const result = await Swal.fire({
      title: "Confirmar pagamento",
      text: `Confirme o pagamento de ${participant.user?.name || "membro da equipe"}. ${amountText}`,
      focusConfirm: false,
      showCancelButton: true,
      confirmButtonText: "Confirmar pagamento",
      cancelButtonText: "Cancelar",
    });
    if (result.isConfirmed) this.savePaymentStatus(event.id, participant, true);
  }

  private savePaymentStatus(eventId: string, participant: any, paymentDone: boolean) {
    if (paymentDone && this.paymentBlocked(participant)) {
      this.app.showError(null, "Pagamento bloqueado. O participante está ausente neste evento.");
      return;
    }
    const saveKey = `${eventId}:${participant.userId}`;
    this.app.paymentSaving[saveKey] = true;
    this.operationsApi.savePaymentStatus(eventId, participant.userId, { paymentDone })
      .subscribe({
        next: (r) => {
          const notificationFailed = r.paymentDone && !r.notificationSent;
          const updateParticipants = (participants: any[]) =>
            (participants || []).map((current) =>
              current.userId === participant.userId
                ? {
                    ...current,
                    attendance: r.attendance ?? current.attendance,
                    paymentDone: r.paymentDone,
                    paymentSnapshot: r.paymentSnapshot,
                    paymentNotificationFailed: notificationFailed,
                  }
                : current,
            );
          const eventRow = this.app.events.find((current) => current.id === eventId);
          if (eventRow && r.history) eventRow.paymentHistory = [r.history, ...(eventRow.paymentHistory || [])];
          if (eventRow)
            eventRow.participations = updateParticipants(eventRow.participations);
          if (this.app.selected?.id === eventId && this.app.selected !== eventRow)
            this.app.selected.participations = updateParticipants(
              this.app.selected.participations,
            );
          this.app.paymentSaving[saveKey] = false;
          if (notificationFailed)
            void Swal.fire({
              icon: "warning",
              title: "Pagamento salvo; aviso pendente",
              text: "Não foi possível confirmar o envio do aviso pelo WhatsApp. Você pode tentar novamente em Pagamentos.",
              confirmButtonText: "OK",
            });
          else
            this.app.successAlert(
              "Pagamento atualizado",
              paymentDone ? "Pagamento marcado como realizado." : "Estorno registrado.",
            );
        },
        error: (e) => {
          this.app.paymentSaving[saveKey] = false;
          if (e.error?.code === "PARTICIPANT_ABSENT") participant.attendance = "FALTOU";
          this.app.showError(e, "Não foi possível atualizar o pagamento.");
        },
      });
  }
}
