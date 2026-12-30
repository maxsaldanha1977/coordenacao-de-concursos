import { inject, Injectable, signal } from "@angular/core";
import { catchError, EMPTY, fromEvent, merge, shareReplay, startWith, Subject, switchMap, tap } from "rxjs";
import { DashboardService } from "../../dashboard/services/dashboard.service";
import { OperationsService } from "./operations.service";

@Injectable({ providedIn: "root" })
export class RoomMonitorService {
  private readonly api = inject(OperationsService);
  private readonly dashboard = inject(DashboardService);
  readonly reload = new Subject<void>();
  readonly unavailable = signal(false);
  readonly canRequest = signal(this.desktopNotifications() && Notification.permission === "default");

  desktopNotifications() {
    return typeof Notification !== "undefined" && window.isSecureContext &&
      !window.matchMedia("(max-width: 768px), (pointer: coarse)").matches;
  }

  // O painel e os avisos compartilham uma única consulta, inclusive com a aba em segundo plano.
  readonly events$ = merge(
    this.dashboard.attendanceChanges(true), this.api.countChanges, this.reload,
    fromEvent(document, "visibilitychange"),
  ).pipe(
    startWith(null),
    switchMap(() => this.api.countAlerts().pipe(
      tap(() => this.unavailable.set(false)),
      catchError(() => {
        this.unavailable.set(true);
        return EMPTY;
      }),
    )),
    shareReplay({ bufferSize: 1, refCount: true }),
  );
}
