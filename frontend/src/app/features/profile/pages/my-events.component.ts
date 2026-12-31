import { DatePipe } from "@angular/common";
import { Component, inject } from "@angular/core";
import { MatIconModule } from "@angular/material/icon";
import { WorkspaceViewModel } from "../../../core/layout/workspace.viewmodel";

@Component({
  selector: "app-my-events",
  standalone: true,
  imports: [DatePipe, MatIconModule],
  templateUrl: "./my-events.component.html",
  styleUrl: "./my-events.component.scss",
})
export class MyEventsComponent {
  readonly app = inject(WorkspaceViewModel);
}
