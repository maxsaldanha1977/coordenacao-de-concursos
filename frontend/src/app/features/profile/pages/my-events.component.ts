import { DatePipe } from "@angular/common";
import { MatIconModule } from "@angular/material/icon";
import { Component, inject } from "@angular/core";
import { EventsComponent } from "../../events/pages/events.component";
import { PaymentStatusComponent } from "../../../shared/payment-status.component";
import { WorkspaceViewModel } from "../../../core/layout/workspace.viewmodel";

@Component({
  selector: "app-my-events",
  standalone: true,
  imports: [DatePipe, MatIconModule, EventsComponent, PaymentStatusComponent],
  templateUrl: "./my-events.component.html",
  styleUrl: "./my-events.component.scss",
})
export class MyEventsComponent {
  readonly app = inject(WorkspaceViewModel);
}
