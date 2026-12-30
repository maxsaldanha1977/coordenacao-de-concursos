import { Component, inject, signal } from "@angular/core";
import { DatePipe } from "@angular/common";
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from "@angular/forms";
import { MatFormFieldModule } from "@angular/material/form-field";
import { MatInputModule } from "@angular/material/input";
import { MatSelectModule } from "@angular/material/select";
import { MatIconModule } from "@angular/material/icon";
import { ErrorStateMatcher } from "@angular/material/core";
import { firstValueFrom, Observable } from "rxjs";
import Swal from "sweetalert2";
import { InputMaskDirective } from "../../../shared/input-mask.directive";
import { WorkspaceViewModel } from "../../../core/layout/workspace.viewmodel";
import { AdministrationService } from "../services/administration.service";
import { Coordinator, Expense, Finance, Invoice, totals } from "../models/finance";

@Component({
  selector: "app-finance",
  imports: [DatePipe, ReactiveFormsModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatIconModule, InputMaskDirective],
  templateUrl: "./finance.component.html",
  styleUrl: "./finance.component.scss",
})
export class FinanceComponent {
  readonly app = inject(WorkspaceViewModel);
  private readonly api = inject(AdministrationService);
  readonly today = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());
  month = this.today.slice(0, 7);
  readonly busy = signal(false);
  readonly report = signal<(Finance & { summary: ReturnType<typeof totals> }) | null>(null);
  readonly money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  readonly immediate: ErrorStateMatcher = { isErrorState: c => !!c?.invalid };
  readonly categories = ["VPS", "API WhatsApp", "Domínio", "Armazenamento", "Pró-labore", "Outros"];
  readonly form = new FormGroup({
    category: new FormControl("VPS", { nonNullable: true, validators: Validators.required }),
    description: new FormControl("", { nonNullable: true, validators: [Validators.required, Validators.pattern(/\S/), Validators.maxLength(120)] }),
    dueDate: new FormControl("", { nonNullable: true, validators: [Validators.required, Validators.pattern(/^[1-9]\d{3}-\d{2}-\d{2}$/)] }),
    serviceUntil: new FormControl("", { nonNullable: true, validators: Validators.pattern(/^[1-9]\d{3}-\d{2}-\d{2}$/) }),
    paymentDate: new FormControl("", { nonNullable: true, validators: c => c.value > this.today ? { future: true } : null }),
    amount: new FormControl<number | null>(null, [Validators.required, Validators.min(0.01), Validators.max(99999999.99)]),
  });
  editing?: string;
  search = "";

  constructor() {
    if (this.app.user?.role === "MASTER") {
      this.reset();
      void this.load();
    }
  }

  async load(month = this.month) {
    if (this.busy() || !/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)) return;
    if (month !== this.month) {
      this.month = month;
      this.reset();
    }
    this.busy.set(true);
    try {
      const data = await firstValueFrom(this.api.finance(month));
      this.report.set({ ...data, summary: totals(data) });
    } catch (error) {
      this.report.set(null);
      this.app.showError(error, "Não foi possível carregar o financeiro.");
    } finally {
      this.busy.set(false);
    }
  }

  shift(step: number) {
    const date = new Date(this.month + "-01T00:00:00Z");
    date.setUTCMonth(date.getUTCMonth() + step);
    void this.load(date.toISOString().slice(0, 7));
  }

  reset(expense?: Expense) {
    this.editing = expense?.id;
    this.form.reset({
      category: expense?.category ?? "VPS", description: expense?.description ?? "",
      amount: expense ? Number(expense.amount) : null,
      serviceUntil: expense?.serviceUntil?.slice(0, 10) ?? "",
      paymentDate: "",
      dueDate: expense?.dueDate.slice(0, 10) ?? (this.today.startsWith(this.month) ? this.today : this.month + "-01"),
    });
  }

  save() {
    if (!this.form.valid || this.busy()) return;
    const data = this.form.getRawValue();
    if (!data.amount) return;
    void this.run(this.api.saveExpense({
      ...data, amount: data.amount, serviceUntil: data.serviceUntil || null, paymentDate: data.paymentDate || null,
    }, this.editing), true, data.dueDate.slice(0, 7));
  }

  async expense(row: Expense, action: "pay" | "reopen" | "delete") {
    const titles = { pay: "Registrar pagamento", reopen: "Estornar pagamento", delete: "Excluir despesa" };
    if (await this.confirm(titles[action], row.description, row.amount))
      await this.run(this.api.expenseAction(row.id, action), this.editing === row.id);
  }

  async invoice(person: Coordinator, bill?: Invoice) {
    const amount = bill?.amount ?? person.monthlyFee;
    if (!amount || Number(amount) <= 0) return;
    const title = !bill ? "Gerar mensalidade" : bill.paidAt ? "Estornar recebimento" : "Registrar recebimento";
    if (!await this.confirm(title, person.name, amount)) return;
    await this.run(bill
      ? this.api.setInvoicePaid(person.id, bill.id, { paid: !bill.paidAt, note: bill.note })
      : this.api.createCoordinatorInvoice(person.id, { periodStart: this.month + "-01", amount: Number(amount) }));
  }

  private async confirm(title: string, name: string, amount: string) {
    const result = await Swal.fire({
      title: title + "?", text: [name, this.money.format(Number(amount)), this.month.split("-").reverse().join("/")].join(" · "),
      showCancelButton: true, confirmButtonText: title, cancelButtonText: "Cancelar", focusCancel: true,
    });
    return result.isConfirmed;
  }

  private async run(request: Observable<unknown>, reset = false, month = this.month) {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      await firstValueFrom(request);
      if (reset) this.reset();
    } catch (error) {
      this.app.showError(error, "Não foi possível salvar a alteração.");
      return;
    } finally {
      this.busy.set(false);
    }
    await this.load(month);
  }

  filtered(rows: Coordinator[]) {
    return rows.filter(row => (row.name + " " + row.email).toLowerCase().includes(this.search.trim().toLowerCase()));
  }
}
