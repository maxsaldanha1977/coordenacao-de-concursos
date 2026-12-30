import { Component, computed, inject, signal } from "@angular/core";
import { DatePipe } from "@angular/common";
import { toSignal } from "@angular/core/rxjs-interop";
import { MatIconModule } from "@angular/material/icon";
import { firstValueFrom } from "rxjs";
import Swal from "sweetalert2";
import { RoomMonitorService } from "../services/room-monitor.service";
import { roomProgress } from "../models/room-progress";
import { OperationsService } from "../services/operations.service";
import type { CountRecipient } from "../models/room-counts";

@Component({
  selector: "app-count-alerts",
  standalone: true,
  imports: [DatePipe, MatIconModule],
  templateUrl: "./count-alerts.component.html",
  styleUrl: "./count-alerts.component.scss",
})
export class CountAlertsComponent {
  private readonly api = inject(OperationsService);
  readonly monitor = inject(RoomMonitorService);
  private readonly events = toSignal(this.monitor.events$, { initialValue: [] });
  readonly progress = computed(() => roomProgress(this.events()));
  readonly sending = signal<string | null>(null);

  async enableNotifications() {
    if (!this.monitor.desktopNotifications()) return;
    try {
      await Notification.requestPermission();
    } catch {
      // Sem autorização, os avisos continuam disponíveis no sistema.
    }
    this.monitor.canRequest.set(Notification.permission === "default");
    if (Notification.permission !== "granted") {
      void Swal.fire({ icon: "info", title: "Avisos no sistema", text: "As mudanças serão informadas na tela enquanto o sistema estiver aberto." });
    }
  }

  async send(event: { id: string; name: string }, recipient: CountRecipient) {
    if (this.sending()) return;
    const { isConfirmed } = await Swal.fire({
      title: "Enviar quantitativo pelo WhatsApp?",
      text: `Enviar os totais de ${event.name} para ${recipient.name}?`,
      icon: "question", showCancelButton: true, focusCancel: true,
      confirmButtonText: "Enviar", cancelButtonText: "Cancelar",
    });
    if (!isConfirmed) return;
    this.sending.set(recipient.version);
    try {
      await firstValueFrom(this.api.sendCountReport(event.id, recipient));
      void Swal.fire({ icon: "success", title: "Quantitativo enviado", text: `Destinatário: ${recipient.name}` });
    } catch (error: any) {
      void Swal.fire({ icon: "error", title: "Envio não confirmado",
        text: error?.error?.message || "Confira a conexão do WhatsApp e tente novamente." });
    } finally {
      this.sending.set(null);
      this.monitor.reload.next();
    }
  }
}
