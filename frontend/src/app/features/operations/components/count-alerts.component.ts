import { Component, computed, inject, input, signal } from "@angular/core";
import { DatePipe } from "@angular/common";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { MatIconModule } from "@angular/material/icon";
import { catchError, EMPTY, firstValueFrom, fromEvent, merge, startWith, Subject, switchMap } from "rxjs";
import Swal from "sweetalert2";
import { alertStorageKey, clearReadRooms, roomKey, visibleCountAlerts, type ReadState } from "../models/count-alert-read";
import { DashboardService } from "../../dashboard/services/dashboard.service";
import { roomProgress } from "../models/room-progress";
import { OperationsService } from "../services/operations.service";
import type { CountAlert, CountRecipient } from "../models/room-counts";

@Component({
  selector: "app-count-alerts",
  standalone: true,
  imports: [DatePipe, MatIconModule],
  templateUrl: "./count-alerts.component.html",
  styleUrl: "./count-alerts.component.scss",
})
export class CountAlertsComponent {
  private readonly api = inject(OperationsService);
  private readonly reload = new Subject<void>();
  readonly coordinatorId = input.required<string>();
  private readonly alerts = signal<CountAlert[]>([]);
  private readonly readState = signal<ReadState>({});
  readonly progress = computed(() => roomProgress(this.alerts()));
  readonly visibleAlerts = computed(() => visibleCountAlerts(this.alerts(), this.readState()));
  readonly storageError = signal(false);
  readonly sending = signal<string | null>(null);
  readonly unavailable = signal(false);

  constructor() {
    const dashboard = inject(DashboardService);
    fromEvent(document, "visibilitychange").pipe(
      startWith(null),
      switchMap(() => document.hidden ? EMPTY : merge(dashboard.attendanceChanges(true), this.api.countChanges, this.reload).pipe(startWith(null))),
      switchMap(() => this.api.countAlerts().pipe(catchError(() => {
        this.unavailable.set(true);
        return EMPTY;
      }))),
      takeUntilDestroyed(),
    ).subscribe(alerts => {
      this.unavailable.set(false);
      this.alerts.set(alerts);
    });
  }

  ngOnInit() {
    try {
      const stored = localStorage.getItem(alertStorageKey(this.coordinatorId()));
      if (stored) this.readState.set(JSON.parse(stored) ?? {});
    } catch {
      this.storageError.set(true);
    }
  }

  private saveState(state: ReadState) {
    this.readState.set(state);
    try {
      localStorage.setItem(alertStorageKey(this.coordinatorId()), JSON.stringify(state));
      this.storageError.set(false);
    } catch {
      this.storageError.set(true);
    }
  }

  toggleRead(eventId: string, room: CountAlert["roomAlerts"][number] & { read: boolean }) {
    const state = { ...this.readState() };
    const key = roomKey(eventId, room);
    if (room.read) delete state[key];
    else state[key] = { version: room.countsRegisteredAt, cleared: false };
    this.saveState(state);
  }

  clearRead(alert: CountAlert) {
    this.saveState(clearReadRooms(alert, this.readState()));
  }

  async send(alert: CountAlert, recipient: CountRecipient) {
    if (this.sending()) return;
    const { isConfirmed } = await Swal.fire({
      title: "Enviar quantitativo pelo WhatsApp?",
      text: `Enviar os totais de ${alert.name} para ${recipient.name}?`,
      icon: "question", showCancelButton: true, focusCancel: true,
      confirmButtonText: "Enviar", cancelButtonText: "Cancelar",
    });
    if (!isConfirmed) return;
    this.sending.set(recipient.version);
    try {
      await firstValueFrom(this.api.sendCountReport(alert.eventId, recipient));
      void Swal.fire({ icon: "success", title: "Quantitativo enviado", text: `Destinatário: ${recipient.name}` });
    } catch (error: any) {
      void Swal.fire({ icon: "error", title: "Envio não confirmado",
        text: error?.error?.message || "Confira a conexão do WhatsApp e tente novamente." });
    } finally {
      this.sending.set(null);
      this.reload.next();
    }
  }
}
