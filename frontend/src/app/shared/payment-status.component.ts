import { Component, input } from "@angular/core";
import { MatIconModule } from "@angular/material/icon";

@Component({
  selector: "app-payment-status",
  standalone: true,
  imports: [MatIconModule],
  template: `
    <span class="payment-status" [class.is-paid]="paid()" [class.is-pending]="!paid()">
      <mat-icon aria-hidden="true">{{ paid() ? 'check_circle' : 'schedule' }}</mat-icon>
      Pagamento · {{ paid() ? 'Pago' : 'Pendente' }}
    </span>
  `,
  styleUrl: "./payment-status.component.scss",
})
export class PaymentStatusComponent {
  readonly paid = input.required<boolean>();
}
