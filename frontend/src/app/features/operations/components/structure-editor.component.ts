import { Component, inject } from "@angular/core";
import { FormBuilder, ReactiveFormsModule, Validators } from "@angular/forms";
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from "@angular/material/dialog";
import { MatButtonModule } from "@angular/material/button";
import { MatFormFieldModule } from "@angular/material/form-field";
import { MatInputModule } from "@angular/material/input";
import { MatSelectModule } from "@angular/material/select";
import { MatCheckboxModule } from "@angular/material/checkbox";
import { ErrorStateMatcher } from "@angular/material/core";

export type MapKind = "unidade" | "prédio" | "andar" | "ambiente";
export interface EditorData {
  kind: MapKind;
  title: string;
  item?: {
    name: string; address?: string; notes?: string; type?: string;
    requiredStaff?: number; studentCapacity?: number; hasAdditionalTime?: boolean;
  };
  names: string[];
  participants: { id: string; user?: { name: string } }[];
}

@Component({
  selector: "app-structure-editor",
  imports: [ReactiveFormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule,
    MatInputModule, MatSelectModule, MatCheckboxModule],
  templateUrl: "./structure-editor.component.html",
  styles: [`
    :host { display: flex; flex-direction: column; height: 100%; min-height: 0; }
    mat-dialog-content { flex: 1; max-height: none; container-type: inline-size; }
    section { display: grid; gap: 12px; padding: 12px 0; }
    section + section { border-top: 1px solid var(--color-divider); }
    header { display: flex; align-items: center; justify-content: space-between; }
    header, p, .wide { grid-column: 1 / -1; }
    p { color: var(--color-danger); margin: 0; }
    mat-form-field { min-width: 0; }
    @container (min-width: 520px) { section { grid-template-columns: repeat(2,minmax(0,1fr)); } }
  `],
})
export class StructureEditorComponent {
  readonly data = inject<EditorData>(MAT_DIALOG_DATA);
  private readonly dialog = inject(MatDialogRef<StructureEditorComponent>);
  private readonly fb = inject(FormBuilder).nonNullable;
  readonly multiple = !this.data.item && this.data.kind !== "unidade";
  readonly matcher: ErrorStateMatcher = { isErrorState: control => !!control?.invalid };
  readonly rows = [this.makeRow()];

  makeRow() {
    const item = this.data.item;
    const count = [Validators.min(0), Validators.pattern(/^\d+$/)];
    return this.fb.group({
      name: [item?.name ?? "", [Validators.required, Validators.pattern(/\S/)]],
      address: item?.address ?? "",
      notes: item?.notes ?? "",
      type: [item?.type ?? "", this.data.kind === "ambiente" ? Validators.required : []],
      requiredStaff: [item?.requiredStaff ?? 0, count],
      studentCapacity: [item?.studentCapacity ?? 0, count],
      hasAdditionalTime: item?.hasAdditionalTime ?? false,
      participationId: "",
    });
  }

  updateType(index: number) {
    const controls = this.rows[index].controls;
    if (controls.type.value !== "SALA") {
      controls.studentCapacity.reset(0);
      controls.hasAdditionalTime.reset(false);
    }
    if (controls.type.value === "SALA_COORDENACAO") {
      controls.requiredStaff.reset(0);
      controls.participationId.reset("");
    }
  }

  get conflict() {
    const names = new Set(this.data.names.map(name => name.trim().toLocaleLowerCase()));
    const people = new Set<string>();
    for (const row of this.rows) {
      const name = row.controls.name.value.trim().toLocaleLowerCase();
      const person = row.controls.participationId.value;
      if (name && names.has(name)) return "Já existe um cadastro com esse nome.";
      if (person && people.has(person)) return "Escolha um membro diferente para cada ambiente.";
      names.add(name);
      people.add(person);
    }
    return "";
  }

  get invalid() {
    return this.rows.some(row => !row.valid) || !!this.conflict;
  }

  save() {
    if (this.invalid) return;
    this.dialog.close(this.rows.map(row => {
      const value = row.getRawValue();
      return { ...value, name: value.name.trim(), address: value.address.trim(),
        notes: value.notes.trim(), requiredStaff: Number(value.requiredStaff),
        studentCapacity: Number(value.studentCapacity) };
    }));
  }
}
export type MapRow = ReturnType<ReturnType<StructureEditorComponent["makeRow"]>["getRawValue"]>;
