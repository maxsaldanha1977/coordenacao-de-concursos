import { CommonModule } from "@angular/common";
import { Component, Input, inject } from "@angular/core";
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from "@angular/forms";
import { ErrorStateMatcher } from "@angular/material/core";
import { MatFormFieldModule } from "@angular/material/form-field";
import { MatInputModule } from "@angular/material/input";
import { MatIconModule } from "@angular/material/icon";
import { finalize, Observable } from "rxjs";
import Swal from "sweetalert2";
import { WorkspaceViewModel } from "../../../core/layout/workspace.viewmodel";
import { InputMaskDirective } from "../../../shared/input-mask.directive";
import { eventFinance, EventExpense, FinanceEvent } from "../models/event-finance";
import { PaymentsService } from "../services/payments.service";

@Component({
  selector: "app-event-finance",
  imports: [CommonModule, ReactiveFormsModule, MatFormFieldModule, MatInputModule, MatIconModule, InputMaskDirective],
  templateUrl: "./event-finance.component.html",
  styleUrl: "./event-finance.component.scss",
})
export class EventFinanceComponent {
  @Input({ required: true }) event!: FinanceEvent;
  @Input({ required: true }) paid!: number;
  private readonly api = inject(PaymentsService);
  private readonly app = inject(WorkspaceViewModel);
  readonly immediate: ErrorStateMatcher = { isErrorState: control => !!control?.invalid };
  readonly form = new FormGroup({
    description: new FormControl("", [Validators.required, Validators.pattern(/\S/), Validators.maxLength(120)]),
    amount: new FormControl<number | null>(null, [Validators.required, Validators.min(0.01), Validators.max(9999999999.99)]),
  });
  saving = false;
  adding = false;

  get totals() { return eventFinance(this.event, this.paid); }

  add() {
    const { description, amount } = this.form.getRawValue();
    if (this.saving || this.form.invalid || !description || !amount) return;
    this.save(this.api.addExpense(this.event.id, description.trim(), amount), false);
  }

  async reverse(expense: EventExpense) {
    const result = await Swal.fire({
      title: "Estornar despesa?",
      text: expense.description + " deixará de compor as saídas deste evento.",
      icon: "warning", showCancelButton: true, confirmButtonText: "Estornar", cancelButtonText: "Cancelar",
    });
    if (result.isConfirmed && !this.saving)
      this.save(this.api.reverseExpense(this.event.id, expense.id), true);
  }

  private save(request: Observable<unknown>, reversing: boolean) {
    this.saving = true;
    request.pipe(finalize(() => this.saving = false)).subscribe({
      next: () => {
        if (!reversing) {
          this.form.reset();
          this.adding = false;
        }
        this.app.load();
        this.app.successAlert(reversing ? "Despesa estornada" : "Despesa registrada", "Movimentação salva no evento.");
      },
      error: e => this.app.showError(e, "Não foi possível atualizar as despesas."),
    });
  }
}
