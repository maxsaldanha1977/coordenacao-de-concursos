import { Component, inject, OnDestroy, signal } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { MatIconModule } from "@angular/material/icon";
import { pairwise } from "rxjs";
import { roomChanges } from "../models/room-progress";
import { RoomMonitorService } from "../services/room-monitor.service";

@Component({
  selector: "app-room-notifications",
  imports: [MatIconModule],
  template: `
    @if (message()) {
      <div role="status" class="notice">
        <mat-icon aria-hidden="true">notifications_active</mat-icon>
        <div><strong>Quantitativo atualizado</strong><br>{{ message() }}</div>
        <button type="button" aria-label="Fechar aviso" (click)="dismiss()">
          <mat-icon aria-hidden="true">close</mat-icon>
        </button>
      </div>
    }
  `,
  styles: `
    .notice {
      position: fixed; z-index: 1100; right: 16px; bottom: calc(16px + env(safe-area-inset-bottom));
      width: min(390px, calc(100vw - 32px)); display: flex; align-items: center; gap: 12px;
      padding: 12px 14px; border-radius: 12px; background: var(--color-surface);
      color: var(--color-text); border: 1px solid var(--color-selected-border);
      box-shadow: 0 6px 24px #0002; overflow-wrap: anywhere;
    }
    mat-icon { flex-shrink: 0; color: var(--color-action); }
    button { margin-left: auto; display: grid; padding: 8px; background: transparent; border: none; cursor: pointer; }
  `,
})
export class RoomNotificationsComponent implements OnDestroy {
  private readonly monitor = inject(RoomMonitorService);
  readonly message = signal("");
  private timer?: ReturnType<typeof setTimeout>;
  private notification?: Notification;
  private pending = "";

  constructor() {
    this.monitor.events$.pipe(pairwise(), takeUntilDestroyed()).subscribe(([previous, current]) => {
      const changes = roomChanges(previous, current);
      if (changes.length) this.notify(changes.join(" • "));
      if (!document.hidden && this.pending) this.showMessage(this.pending);
    });
  }

  private notify(text: string) {
    if (this.monitor.desktopNotifications() && Notification.permission === "granted") {
      try {
        this.notification = new Notification("Quantitativo atualizado", { body: text, tag: "room-counts" });
        this.notification.onclick = () => window.focus();
        this.notification.onerror = () => this.showMessage(text);
        return;
      } catch {
        // O navegador pode bloquear a notificação mesmo com a permissão concedida.
      }
    }
    this.showMessage(text);
  }

  private showMessage(text: string) {
    if (document.hidden) {
      this.pending = text;
      return;
    }
    this.pending = "";
    clearTimeout(this.timer);
    this.message.set(text);
    this.timer = setTimeout(() => this.dismiss(), 7000);
  }

  dismiss() {
    clearTimeout(this.timer);
    this.message.set("");
  }

  ngOnDestroy() {
    this.dismiss();
    this.notification?.close();
  }
}
