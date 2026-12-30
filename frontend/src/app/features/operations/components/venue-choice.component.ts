import { DatePipe } from "@angular/common";
import { Component, computed, inject, signal } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { FormControl, ReactiveFormsModule } from "@angular/forms";
import { MatButtonModule } from "@angular/material/button";
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from "@angular/material/dialog";
import { MatFormFieldModule } from "@angular/material/form-field";
import { MatIconModule } from "@angular/material/icon";
import { MatInputModule } from "@angular/material/input";
import { firstValueFrom } from "rxjs";
import { searchVenues, type VenueChoice } from "../models/venue-clone";
import { OperationsService } from "../services/operations.service";

export type VenueChoiceResult = { action: "new" } | { action: "cloned"; name: string };

@Component({
  selector: "app-venue-choice",
  imports: [DatePipe, ReactiveFormsModule, MatButtonModule, MatDialogModule, MatFormFieldModule, MatIconModule, MatInputModule],
  templateUrl: "./venue-choice.component.html",
  styleUrl: "./venue-choice.component.scss",
})
export class VenueChoiceComponent {
  readonly data = inject<{ eventId: string; eventName: string; choices: VenueChoice[] }>(MAT_DIALOG_DATA);
  readonly dialog = inject(MatDialogRef<VenueChoiceComponent, VenueChoiceResult>);
  private readonly api = inject(OperationsService);
  readonly cloning = signal(false);
  readonly saving = signal(false);
  readonly error = signal("");
  readonly search = new FormControl("", { nonNullable: true });
  private readonly query = toSignal(this.search.valueChanges, { initialValue: "" });
  readonly choices = computed(() => searchVenues(this.data.choices, this.query()));
  readonly selected = signal<VenueChoice | null>(null);

  async clone() {
    const source = this.selected();
    if (!source || this.saving() || !this.choices().includes(source)) return;
    this.saving.set(true);
    this.dialog.disableClose = true;
    this.error.set("");
    try {
      const venue = await firstValueFrom(this.api.cloneVenue(this.data.eventId, source.id));
      this.dialog.close({ action: "cloned", name: venue.name });
    } catch (error: any) {
      this.error.set(error?.error?.message || "Não foi possível clonar a unidade. Tente novamente.");
      this.saving.set(false);
      this.dialog.disableClose = false;
    }
  }
}
