import { Injectable, inject } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { environment } from "../../../../environments/environment";
import { authenticated } from "../../../core/interceptors/auth.interceptor";
import type { RpaTemplateConfig } from "../models/payments.model";

@Injectable({ providedIn: "root" })
export class PaymentsService {
  private readonly http = inject(HttpClient);

  addExpense(id: string, description: string, amount: number) {
    return this.http.post(`${environment.apiUrl}/events/${id}/expenses`, { description, amount }, authenticated());
  }

  reverseExpense(id: string, expenseId: string) {
    return this.http.put(`${environment.apiUrl}/events/${id}/expenses/${expenseId}/reverse`, {}, authenticated());
  }

  loadRpaTemplate() {
    return this.http.get<{ rpaTemplate: Partial<RpaTemplateConfig> | null }>(`${environment.apiUrl}/users/me/rpa-template`, authenticated());
  }

  saveRpaTemplate(body: unknown) {
    return this.http.put<{ rpaTemplate: Partial<RpaTemplateConfig> }>(`${environment.apiUrl}/users/me/rpa-template`, body, authenticated());
  }
}
