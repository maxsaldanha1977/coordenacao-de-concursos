import { annotate } from "../utils/audit-operation";
import { trackUserChanges } from "../utils/audit-user";
import { detailText } from "../utils/audit-description";
import { auditPdf } from "../utils/audit-pdf";
import { monthStart, monthEnd, presentInvoice } from "../utils/subscription";
import { monthlyFinance, changeExpense } from "../repositories/finance.repository";
import { ExpenseDto } from "../models/finance.dto";
import { hasFinancialHistory } from "../repositories/event-history.repository";
import { storedRecipient } from "../utils/phone";
import type { SessionUser } from "../models/session.model";
import * as bcrypt from "bcrypt";
import * as registrations from "../repositories/coordinator-registration.repository";
import * as masterRepository from "../repositories/master.repository";
import { CreateCoordinatorDto, UpdateCoordinatorDto } from "../models/master.dto";
import { Db } from "../repositories/database.repository";
import {
  Injectable,
  ForbiddenException,
  ConflictException,
  UnauthorizedException,
  BadRequestException,
  NotFoundException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { MasterCredentialUpdateDto } from "../models/auth.dto";
import { Prisma } from "@prisma/client";
import { randomBytes } from "node:crypto";
import { whatsappRecipient } from "./whatsapp-invitations.service";

export interface LogFilters {
  start?: string;
  end?: string;
  method?: string;
  actorId?: string;
}

@Injectable()
export class MasterService {
  constructor(
    private db: Db,
    private jwt: JwtService,
  ) {}

  private ensure(user: any) {
    if (user.role !== "MASTER") throw new ForbiddenException("Acesso exclusivo ao perfil master");
  }

  async updateMasterCredentials(actor: SessionUser, d: MasterCredentialUpdateDto) {
    this.ensure(actor);
    const master = await masterRepository.requireUserForUpdateMasterCredentials(this.db, actor.sub);
    if (!(await bcrypt.compare(d.currentPassword, master.passwordHash)))
      throw new UnauthorizedException("A senha atual está incorreta");
    const name = d.name === undefined ? master.name : d.name.trim();
    const email = d.email === undefined ? master.email : d.email.trim().toLowerCase();
    if (name.length < 2) throw new BadRequestException("Informe seu nome");
    const nameChanged = name !== master.name;
    const emailChanged = email !== master.email;
    const passwordChanged = !!d.password;
    if (!nameChanged && !emailChanged && !passwordChanged)
      throw new BadRequestException("Informe ao menos uma alteração");
    if (passwordChanged && (await bcrypt.compare(d.password!, master.passwordHash)))
      throw new BadRequestException("A nova senha deve ser diferente da senha atual");
    if (emailChanged && (await masterRepository.findUserForUpdateMasterCredentials(this.db, email)))
      throw new ConflictException("Este e-mail já está sendo usado por outra conta");
    const data: any = { name, email };
    if (passwordChanged) data.passwordHash = await bcrypt.hash(d.password!, 12);
    const updated = await masterRepository.updateUserForUpdateMasterCredentials(
      this.db,
      master,
      data,
    );
    await masterRepository.createAuditLogForUpdateMasterCredentials(
      this.db,
      master,
      nameChanged,
      emailChanged,
      passwordChanged,
    );
    return annotate({
      accessToken: await this.jwt.signAsync({
        sub: updated.id,
        role: updated.role,
        mustChangePassword: false,
      }),
      user: {
        id: updated.id,
        name: updated.name,
        email: updated.email,
        role: updated.role,
        mustChangePassword: false,
      },
    }, [nameChanged ? "Nome alterado" : "", emailChanged ? "E-mail alterado" : "",
      passwordChanged ? "Senha alterada" : ""]);
  }

  registrations(actor: SessionUser) {
    this.ensure(actor);
    return registrations.pending(this.db);
  }

  private async claimRegistration(tx: Prisma.TransactionClient, id: string) {
    try {
      return await registrations.claim(tx, id);
    } catch (error: any) {
      if (error?.code === "P2025") throw new NotFoundException("Solicitação já processada ou inexistente.");
      throw error;
    }
  }

  async rejectRegistration(actor: SessionUser, id: string) {
    this.ensure(actor);
    return this.db.$transaction(async tx => {
      await this.claimRegistration(tx, id);
      await registrations.logRejection(tx, actor.sub, id);
      return { rejected: true };
    });
  }

  async createCoordinator(actor: SessionUser, d: CreateCoordinatorDto) {
    this.ensure(actor);
    const fee = d.monthlyFee;
    const vipAccess = fee === 0;
    try {
      return await this.db.$transaction(async tx => {
        const request = await this.claimRegistration(tx, d.registrationId);
        const coordinator = await masterRepository.createUserForCreateCoordinator(tx, request, vipAccess, fee);
        if (!vipAccess) {
          await masterRepository.createSubscriptionInvoiceForCreateCoordinator(tx, coordinator, monthStart(new Date()), fee);
        }
        await masterRepository.createAuditLogForCreateCoordinator(tx, actor.sub, coordinator, vipAccess, fee);
        return { coordinator };
      });
    } catch (error: any) {
      if (error?.code === "P2002") throw new ConflictException("Este e-mail já está cadastrado.");
      throw error;
    }
  }

  async coordinators(actor: SessionUser) {
    this.ensure(actor);
    const coordinators = await masterRepository.listUserForCoordinators(this.db);
    const coverage = await masterRepository.latestPaidMonths(this.db, coordinators.map(row => row.id));
    return coordinators.map(row => {
      const last = coverage.get(row.id);
      return {
        ...row, subscriptionPaidUntil: last ? monthEnd(last) : null,
        subscriptionInvoices: row.subscriptionInvoices.map(presentInvoice),
      };
    });
  }

  async updateCoordinator(actor: SessionUser, id: string, b: UpdateCoordinatorDto) {
    this.ensure(actor);
    const target = await masterRepository.findFirstUserForUpdateCoordinator(this.db, id);
    if (!target) throw new NotFoundException("Coordenador não encontrado");
    const data: Prisma.UserUpdateInput = {};
    if (typeof b.name === "string") {
      const name = b.name.trim();
      if (name.length < 2) throw new BadRequestException("Informe o nome completo do coordenador.");
      data.name = name;
    }
    const email = b.email?.trim().toLowerCase();
    const emailChanged = !!email && email !== target.email;
    if (emailChanged) {
      data.email = email;
      data.passwordSessionVersion = randomBytes(16).toString("hex");
    }

    let phoneChanged = false;
    if (typeof b.phone === "string") {
      const recipient = whatsappRecipient(b.phone);
      if (!recipient)
        throw new BadRequestException("Informe um WhatsApp válido com DDD.");
      if (recipient === target.whatsappSenderPhone)
        throw new BadRequestException(
          "O WhatsApp pessoal precisa ser diferente do número de envio.",
        );
      phoneChanged = recipient !== whatsappRecipient(target.phone);
      data.phone = storedRecipient(recipient);
    }
    if (emailChanged || phoneChanged) {
      data.coordinatorRecoveryHash = null;
      data.coordinatorRecoveryExpiresAt = null;
    }

    if (typeof b.active === "boolean") data.active = b.active;
    if (b.monthlyFee !== undefined) {
      const fee = Number(b.monthlyFee);
      if (!Number.isFinite(fee) || fee <= 0)
        throw new BadRequestException(
          "A mensalidade deve ser maior que zero; use o VIP para conceder acesso gratuito",
        );
      data.monthlyFee = fee;
    }
    if (typeof b.vipAccess === "boolean") {
      data.vipAccess = b.vipAccess;
      data.vipGrantedAt = b.vipAccess ? target.vipGrantedAt || new Date() : null;
    }
    let updated;
    try {
      updated = await masterRepository.updateUserForUpdateCoordinator(this.db, id, data);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")
        throw new ConflictException("Este e-mail já está cadastrado.");
      throw error;
    }
    await masterRepository.createAuditLogForUpdateCoordinator(
      this.db,
      actor.sub,
      id,
      b,
      emailChanged,
      phoneChanged,
    );
    const coverage = await masterRepository.latestPaidMonths(this.db, [id]);
    const last = coverage.get(id);
    return trackUserChanges(target, { ...updated, subscriptionPaidUntil: last ? monthEnd(last) : null });
  }

  finance(actor: SessionUser, month: string) {
    this.ensure(actor);
    if (typeof month !== "string" || !/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month))
      throw new BadRequestException("Informe a competência no formato AAAA-MM.");
    const start = new Date(month + "-01T00:00:00Z");
    return this.db.$transaction(tx => monthlyFinance(tx, start, monthEnd(start)), { isolationLevel: "RepeatableRead" });
  }

  saveExpense(actor: SessionUser, dto: ExpenseDto, id?: string) {
    this.ensure(actor);
    const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());
    if (dto.paymentDate && dto.paymentDate > today)
      throw new BadRequestException("A data do pagamento não pode ser futura.");
    const data = {
      // Meio-dia mantém a data civil do pagamento ao exibir em Brasília.
      paidAt: dto.paymentDate ? new Date(dto.paymentDate + "T12:00:00-03:00") : null,
      serviceUntil: dto.serviceUntil === undefined ? undefined : dto.serviceUntil ? new Date(dto.serviceUntil) : null,
      category: dto.category, description: dto.description.trim(),
      dueDate: new Date(dto.dueDate), amount: dto.amount,
    };
    return this.writeExpense(actor, id ? { action: "UPDATE", id, data } : { action: "CREATE", data });
  }

  expenseAction(actor: SessionUser, id: string, action: "PAY" | "REOPEN" | "DELETE") {
    return this.writeExpense(actor, { id, action });
  }

  private async writeExpense(actor: SessionUser, change: Parameters<typeof changeExpense>[2]) {
    this.ensure(actor);
    const saved = await this.db.$transaction(tx => changeExpense(tx, actor.sub, change));
    if (!saved) throw new ConflictException("Despesa indisponível ou com situação alterada. Atualize a tela.");
    return saved;
  }

  async markInvoicePaid(actor: SessionUser, id: string, invoiceId: string, b: any) {
    this.ensure(actor);
    const invoice = await masterRepository.findFirstSubscriptionInvoiceForMarkInvoicePaid(
      this.db,
      invoiceId,
      id,
    );
    if (!invoice) throw new NotFoundException("Cobrança não encontrada");
    const paidAt = b.paid === false ? null : b.paidAt ? new Date(b.paidAt) : new Date();
    if (paidAt && Number.isNaN(paidAt.getTime()))
      throw new BadRequestException("Data de pagamento inválida");
    return this.db.$transaction(async tx => {
      const updated = await masterRepository.updateSubscriptionInvoiceForMarkInvoicePaid(tx, invoice, paidAt, b);
      await masterRepository.createAuditLogForMarkInvoicePaid(tx, actor.sub, paidAt, invoice);
      return presentInvoice(updated);
    });
  }

  async createInvoice(actor: SessionUser, id: string, b: any) {
    this.ensure(actor);
    const coordinator = await masterRepository.findFirstUserForCreateInvoice(this.db, id);
    if (!coordinator) throw new NotFoundException("Coordenador não encontrado");
    if (coordinator.vipAccess)
      throw new BadRequestException("Coordenador com plano VIP não recebe cobrança mensal");
    const start = monthStart(new Date(String(b.periodStart || "")));
    if (Number.isNaN(start.getTime()))
      throw new BadRequestException("Informe o primeiro dia do mês de referência");
    const amount = Number(b.amount ?? coordinator.monthlyFee);
    if (!Number.isFinite(amount) || amount < 0.01)
      throw new BadRequestException("O valor da cobrança deve ser maior que zero");
    const invoice = await this.db.$transaction(async tx => {
      const existing = await masterRepository.invoiceForPeriod(tx, id, start);
      if (existing?.paidAt) throw new ConflictException("Cobrança quitada. Estorne a baixa antes de alterar o valor.");
      const saved = await masterRepository.upsertSubscriptionInvoiceForCreateInvoice(tx, id, start, amount, b);
      await masterRepository.createAuditLogForCreateInvoice(tx, actor.sub, saved, amount);
      return saved;
    }, { isolationLevel: "Serializable" });
    return presentInvoice(invoice);
  }

  async deleteCoordinator(actor: SessionUser, id: string) {
    this.ensure(actor);
    const target = await masterRepository.findFirstUserForDeleteCoordinator(this.db, id);
    if (!target) throw new NotFoundException("Coordenador não encontrado");
    if (!target.deletionRequestedAt)
      throw new BadRequestException("O coordenador ainda não solicitou a exclusão dos dados");
    const events = await masterRepository.listEventForDeleteCoordinator(this.db, id);
    const eventIds = events.map((e) => e.id);
    await this.db.$transaction(async (tx) => {
      if (await hasFinancialHistory(tx, eventIds) || await masterRepository.hasMailbags(tx, eventIds))
        throw new ConflictException("Há histórico financeiro ou de malotes. Inative a conta para preservar os registros.");
      await masterRepository.createAuditLogForDeleteCoordinator(tx, actor.sub, id, target);
      await masterRepository.deleteManyAssignmentForDeleteCoordinator(tx, eventIds);
      await masterRepository.deleteManyNotificationDeliveryForDeleteCoordinator(tx, eventIds);
      await masterRepository.deleteCoordinatorDeliveries(tx, id);
      await masterRepository.deleteManyEventForDeleteCoordinator(tx, id);
      await masterRepository.updateManyAuditLogForDeleteCoordinator(tx, id);
      await masterRepository.deleteUserForDeleteCoordinator(tx, id);
    });
    return { deleted: true };
  }

  logUsers(actor: SessionUser) {
    this.ensure(actor);
    return masterRepository.logUsers(this.db);
  }

  private logWhere({ start, end, method, actorId }: LogFilters, requirePeriod = false) {
    const where: Prisma.AuditLogWhereInput = {};
    if (method !== undefined && method !== "") {
      if (!["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"].includes(method))
        throw new BadRequestException("Método HTTP inválido.");
      where.targetType = "HTTP_REQUEST";
      where.action = { startsWith: method + " " };
    }
    if (typeof actorId !== "string" && actorId !== undefined)
      throw new BadRequestException("Usuário inválido.");
    if (actorId) where.actorId = actorId === "anonymous" ? null : actorId;
    if (!requirePeriod && !start && !end) return where;
    const validDay = (day: string) =>
      typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) &&
      Number.isFinite(Date.parse(day)) && new Date(day).toISOString().startsWith(day);
    if (!start || !end || !validDay(start) || !validDay(end) || start > end)
      throw new BadRequestException("Informe um período válido.");
    const until = new Date(end);
    until.setUTCDate(until.getUTCDate() + 1);
    where.createdAt = { gte: new Date(start), lt: until };
    return where;
  }

  async logsPdf(actor: SessionUser, start: string, end: string, method?: string, actorId?: string) {
    this.ensure(actor);
    const where = this.logWhere({ start, end, method, actorId }, true);
    const rows = await masterRepository.listLogs(this.db, where);
    return auditPdf(rows, start, end);
  }

  async logs(actor: SessionUser, filters: LogFilters = {}) {
    this.ensure(actor);
    const rows = await masterRepository.listLogs(this.db, this.logWhere(filters), 500);
    return rows.map(row => ({ ...row, detailText: detailText(row) }));
  }
}
