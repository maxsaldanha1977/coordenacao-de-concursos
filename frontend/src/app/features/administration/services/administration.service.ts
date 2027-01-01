import type { ExpenseInput, Finance } from "../models/finance";
import type { CoordinatorRegistration } from "../models/coordinator-registration";
import { Injectable, inject } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { environment } from "../../../../environments/environment";
import { authenticated } from "../../../core/interceptors/auth.interceptor";

export type LogFilters = { start: string; end: string; method: string; actorId: string };

@Injectable({ providedIn: "root" })
export class AdministrationService {
  private readonly http = inject(HttpClient);

  loadMasterCoordinators() {
    return this.http.get<any[]>(`${environment.apiUrl}/master/coordinators`, authenticated());
  }

  finance(month: string) {
    return this.http.get<Finance>(`${environment.apiUrl}/master/finance?month=${month}`, authenticated());
  }

  saveExpense(data: ExpenseInput, id?: string) {
    const url = `${environment.apiUrl}/master/expenses`;
    return id ? this.http.patch(url + "/" + id, data, authenticated())
      : this.http.post(url, data, authenticated());
  }

  expenseAction(id: string, action: "pay" | "reopen" | "delete") {
    const url = `${environment.apiUrl}/master/expenses/${id}`;
    if (action === "pay") return this.http.post(url + "/paid", {}, authenticated());
    return this.http.delete(action === "delete" ? url : url + "/paid", authenticated());
  }

  logUsers() {
    return this.http.get<{ id: string; name: string; email: string }[]>(
      environment.apiUrl + "/master/logs/users", authenticated());
  }

  exportLogs(params: LogFilters) {
    return this.http.get(environment.apiUrl + "/master/logs/pdf", {
      ...authenticated(), params, responseType: "blob",
    });
  }

  loadMasterLogs(params?: LogFilters) {
    return this.http.get<any[]>(`${environment.apiUrl}/master/logs`, { ...authenticated(), params });
  }

  pendingCoordinators() {
    return this.http.get<CoordinatorRegistration[]>(`${environment.apiUrl}/master/coordinator-registrations`, authenticated());
  }

  approveCoordinator(registrationId: string, monthlyFee: number) {
    return this.http.post(`${environment.apiUrl}/master/coordinators`, { registrationId, monthlyFee }, authenticated());
  }

  rejectCoordinator(id: string) {
    return this.http.delete(`${environment.apiUrl}/master/coordinator-registrations/${id}`, authenticated());
  }

  editCoordinator(coordinatorId: string, body: unknown) {
    return this.http.patch<any>(`${environment.apiUrl}/master/coordinators/${coordinatorId}`, body, authenticated());
  }

  createCoordinatorInvoice(coordinatorId: string, body: unknown) {
    return this.http.post<any>(`${environment.apiUrl}/master/coordinators/${coordinatorId}/invoices`, body, authenticated());
  }

  setInvoicePaid(coordinatorId: string, invoiceId: string, body: unknown) {
    return this.http.post<any>(`${environment.apiUrl}/master/coordinators/${coordinatorId}/invoices/${invoiceId}/paid`, body, authenticated());
  }

  deleteCoordinator(coordinatorId: string) {
    return this.http.delete<any>(`${environment.apiUrl}/master/coordinators/${coordinatorId}`, authenticated());
  }

  updateMasterCredentials(body: unknown) {
    return this.http.patch<any>(`${environment.apiUrl}/master/credentials`, body, authenticated());
  }
}
