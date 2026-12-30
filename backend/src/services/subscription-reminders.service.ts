import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { environment } from "../config/environment";
import { rsvpCalendar } from "../config/reminders.config";
import { Db } from "../repositories/database.repository";
import * as reminders from "../repositories/subscription-reminders.repository";
import { evolutionInstance, evolutionOwnerNumber, prepareWhatsAppTextSender, whatsappRecipient } from "./whatsapp-invitations.service";

const localHour = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo", hour: "2-digit", hourCycle: "h23",
});

export function reminderWindow(now: Date) {
  const hour = Number(localHour.format(now));
  if (hour < 9 || hour >= 18) return null;
  const today = rsvpCalendar.format(now);
  const periodStart = new Date(today + "T00:00:00Z");
  const dueToday = periodStart.getUTCDate() === 1;
  if (!dueToday) periodStart.setUTCDate(periodStart.getUTCDate() + 3);
  if (periodStart.getUTCDate() !== 1) return null;
  const dayStart = new Date(today + "T00:00:00-03:00");
  return { periodStart, dayStart, dueToday };
}

@Injectable()
export class SubscriptionRemindersService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SubscriptionRemindersService.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(private readonly db: Db) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.dispatch(), 5 * 60_000);
    this.timer.unref();
    void this.dispatch();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async dispatch(now = new Date()) {
    const window = reminderWindow(now);
    const instanceName = environment.EVOLUTION_INSTANCE_NAME?.trim();
    if (this.running || !window || !instanceName) return;
    this.running = true;
    try {
      const where = reminders.readyForReminder(window.periodStart, window.dayStart, now);
      const rows = await reminders.candidates(this.db, where);
      if (!rows.length) return;
      const master = await reminders.administrativeSender(this.db);
      if (!master) return;
      const instance = await evolutionInstance(instanceName);
      const owner = evolutionOwnerNumber(instance?.ownerJid);
      if (!owner || instance?.connectionStatus !== "open" || owner === whatsappRecipient(master.phone) ||
          (master.whatsappSenderPhone && owner !== master.whatsappSenderPhone)) {
        this.logger.warn("WhatsApp administrativo desconectado ou com número divergente.");
        return;
      }
      const send = prepareWhatsAppTextSender(null, instanceName);
      for (const { id } of rows) {
        const attempt = new Date();
        if (reminderWindow(attempt)?.periodStart.getTime() !== window.periodStart.getTime()) break;
        try {
          const invoice = await reminders.claimReminder(this.db, where, id, attempt);
          if (!invoice) continue;
          const phone = whatsappRecipient(invoice.coordinator.phone);
          if (!phone || phone === owner) continue;
          const date = invoice.periodStart.toLocaleDateString("pt-BR", { timeZone: "UTC" });
          const amount = invoice.amount.toNumber().toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
          const when = window.dueToday ? "hoje" : "em 3 dias";
          await send(phone, [
            "*Coordenação de Concursos*",
            `Olá, ${invoice.coordinator.name}!`,
            `Sua mensalidade de ${date.slice(3)}, no valor de ${amount}, vence ${when} (${date}).`,
            "Consulte a cobrança em Meu perfil. Se já pagou, desconsidere este aviso.",
          ].join("\n"));
          await reminders.confirmReminder(this.db, id, attempt);
        } catch {
          this.logger.warn("Não foi possível confirmar um lembrete de mensalidade.");
        }
      }
    } catch {
      this.logger.warn("Não foi possível consultar os lembretes ou o WhatsApp administrativo.");
    } finally {
      this.running = false;
    }
  }
}
