import { MatDialog, MatDialogModule } from "@angular/material/dialog";
import { VenueChoiceComponent, type VenueChoiceResult } from "./venue-choice.component";
import { venueChoices } from "../models/venue-clone";
import { countReportAlert } from "../models/room-counts";
import { parseRoomCountInput, roomCountError, roomOccupancy } from "../models/room-counts";
import { firstValueFrom, type Observable } from "rxjs";
import Swal from "sweetalert2";
import { OperationsService } from "../services/operations.service";
import { Component, inject, TemplateRef } from "@angular/core";
import { WorkspaceViewModel } from "../../../core/layout/workspace.viewmodel";
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { MatButtonModule } from "@angular/material/button";
import { MatMenuModule } from "@angular/material/menu";
import { StructureEditorComponent, type EditorData, type MapKind, type MapRow } from "./structure-editor.component";
import { MatIconModule } from "@angular/material/icon";
import { MatTooltipModule } from "@angular/material/tooltip";
import { MatExpansionModule } from "@angular/material/expansion";

@Component({
  selector: "app-structure",
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatDialogModule,
    MatTooltipModule,
    MatExpansionModule,
  ],
  host: { style: "display: contents" },
  styleUrls: ["./structure.component.scss", "../../../shared/styles/panel-actions.scss"],
  templateUrl: "./structure.component.html",
})
export class StructureComponent {
  readonly app = inject(WorkspaceViewModel);
  private readonly dialog = inject(MatDialog);
  private readonly operationsApi = inject(OperationsService);

  mapFloorSpaces(floor: any) {
    return this.app.floorSpaces(floor).filter(
        (space: any) => space.type !== "SALA_COORDENACAO",
    );
  }

  registeredRooms(rooms: { countsRegisteredAt?: string | null }[]) {
    return rooms.filter(room => room.countsRegisteredAt).length;
  }

  floorRoomSpaces(floor: any) {
    return this.app.floorSpaces(floor).filter((space: any) => space.type === "SALA");
  }

  private selection: Partial<Record<MapKind, string>> = {};
  expandedSpace = "";

  get levels() {
    const venues = this.app.selected?.venues || [];
    const venue = this.current("unidade", venues);
    const buildings = this.app.sortedBuildings(venue);
    const building = this.current("prédio", buildings);
    const floors = this.app.sortedFloors(building);
    const floor = this.current("andar", floors);
    return [
      { kind: "unidade", label: "Unidade", icon: "domain", items: venues, item: venue,
        child: "Prédio", add: () => this.addBuilding(venue), remove: () => this.deleteVenue(venue),
        parent: null, summary: venue?.address },
      { kind: "prédio", label: "Prédio", icon: "apartment", items: buildings, item: building,
        child: "Andar", add: () => this.addFloor(building), remove: () => this.deleteBuilding(venue, building),
        parent: venue, summary: building && this.buildingAllocationSummary(building) },
      { kind: "andar", label: "Andar", icon: "layers", items: floors, item: floor,
        child: "Ambiente", add: () => this.addSpace(floor), remove: () => this.deleteFloor(building, floor),
        parent: building, summary: floor && this.floorAllocationSummary(floor) },
    ] as const;
  }

  private current(kind: MapKind, items: any[]) {
    return items.find(item => item.id === this.selection[kind]) ?? items[0];
  }

  select(kind: MapKind, id: string) {
    this.selection[kind] = id;
    if (kind === "unidade") delete this.selection["prédio"];
    if (kind !== "andar") delete this.selection.andar;
    this.expandedSpace = "";
  }

  showActions(template: TemplateRef<unknown>, name: string) {
    this.dialog.open(template, {
      ariaLabel: "Ações de " + name, width: "100vw", maxWidth: "100vw",
      position: { bottom: "0" }, panelClass: "map-sheet",
    });
  }

  private async editor(kind: MapKind, title: string, items: any[], item?: any) {
    const eventId = this.app.selected.id;
    for (const level of this.levels) {
      if (level.item) this.selection[level.kind] = level.item.id;
    }
    const rows = await firstValueFrom(this.dialog.open<StructureEditorComponent, EditorData, MapRow[]>(
      StructureEditorComponent, {
        panelClass: "map-editor", maxWidth: "100vw", maxHeight: "100dvh",
        data: { kind, title, item, participants: this.unassignedParticipants(),
          names: items.filter(other => other.id !== item?.id).map(other => other.name) },
      },
    ).afterClosed());
    return this.app.selected?.id === eventId ? rows : undefined;
  }

  private spacePayload(row: MapRow) {
    const coordination = row.type === "SALA_COORDENACAO";
    return {
      name: row.name, type: row.type,
      requiredStaff: coordination ? 0 : row.requiredStaff,
      studentCapacity: row.type === "SALA" ? row.studentCapacity : 0,
      hasAdditionalTime: row.type === "SALA" && row.hasAdditionalTime,
      participationId: coordination ? undefined : row.participationId || undefined,
    };
  }

  async edit(kind: MapKind, item: any, parent: any, siblings: any[]) {
    const event = this.app.selected;
    const rows = await this.editor(kind, "Editar " + kind, siblings, item);
    if (!rows) return;
    const [row] = rows;
    const api = this.operationsApi;
    const request = {
      unidade: () => api.saveVenue(event.id, item.id, {
        name: row.name, address: row.address || undefined, notes: row.notes || undefined,
      }),
      prédio: () => api.saveBuilding(event.id, parent.id, item.id, { name: row.name }),
      andar: () => api.saveFloor(event.id, parent.id, item.id, { name: row.name, code: item.code }),
      ambiente: () => api.saveSpace(event.id, parent.id, item.id, this.spacePayload(row)),
    };
    request[kind]().subscribe({
      next: result => {
        if (this.app.selected?.id !== event.id) return;
        Object.assign(item, result);
        this.app.refreshSelectedEvent();
        this.app.successAlert("Alterações salvas", row.name);
      },
      error: error => this.app.showError(error, "Não foi possível salvar as alterações."),
    });
  }

  private async createRowsSequentially<T>(
    rows: MapRow[],
    entityName: string,
    request: (values: MapRow) => Observable<T>,
    onCreated: (created: T, values: MapRow) => void,
  ): Promise<T[] | null> {
    const created: T[] = [];
    for (const values of rows) {
      let result: T;
      try {
        result = await firstValueFrom(request(values));
      } catch (error) {
        const progress =
          created.length === 0
            ? "Nenhum item foi criado."
            : `${created.length} ${created.length === 1 ? "item foi criado" : "itens foram criados"} antes da falha.`;
        this.app.showError(
          error,
          `Não foi possível concluir o cadastro de ${entityName}. ${progress}`,
        );
        return null;
      }
      created.push(result);
      onCreated(result, values);
    }
    return created;
  }

  unassignedParticipants() {
    return (this.app.selected?.participations || []).filter(
      (p: any) => p.attendance !== "FALTOU" && !(p.assignments || []).length && !this.app.isAssistant(p),
    );
  }

  spaceAssignedCount(space: any) {
    return new Set(
      (this.app.selected?.participations || [])
        .filter((participant: any) =>
          (participant.assignments || []).some(
            (assignment: any) =>
              assignment.spaceId === space.id ||
              assignment.space?.id === space.id,
          ),
        )
        .map((participant: any) => participant.id || participant.userId),
    ).size;
  }

  readonly spaceStudentOccupancy = roomOccupancy;

  buildingAllocationSummary(building: any) {
    const spaces = (building.floors || []).flatMap((floor: any) =>
      this.app.floorSpaces(floor).filter(
        (space: any) => space.type !== "SALA_COORDENACAO",
      ),
    );
    const needed = spaces.reduce(
      (total: number, space: any) => total + Number(space.requiredStaff || 0),
      0,
    );
    const assigned = spaces.reduce(
      (total: number, space: any) => total + this.spaceAssignedCount(space),
      0,
    );
    return `${assigned}/${needed} alocados`;
  }

  floorAllocationSummary(floor: any) {
    const spaces = this.app.floorSpaces(floor).filter(
      (space: any) => space.type !== "SALA_COORDENACAO",
    );
    const needed = spaces.reduce(
      (total: number, space: any) => total + Number(space.requiredStaff || 0),
      0,
    );
    const assigned = spaces.reduce(
      (total: number, space: any) => total + this.spaceAssignedCount(space),
      0,
    );
    return `${assigned}/${needed} alocados`;
  }

  async addVenue() {
    const { id: eventId, name: eventName } = this.app.selected;
    const choice = await firstValueFrom(this.dialog.open<VenueChoiceComponent, unknown, VenueChoiceResult>(
      VenueChoiceComponent, {
        panelClass: "map-editor", maxWidth: "100vw", maxHeight: "100dvh",
        data: { eventId, eventName, choices: venueChoices(this.app.events, eventId, this.app.user.id) },
      },
    ).afterClosed());
    if (!choice || this.app.selected?.id !== eventId) return;
    if (choice.action === "cloned") {
      this.app.refreshSelectedEvent();
      this.app.successAlert("Unidade clonada", `${choice.name} foi adicionada ao mapa de ${eventName}.`);
      return;
    }
    const rows = await this.editor("unidade", "Cadastrar unidade", this.app.selected.venues || []);
    if (!rows) return;
    const [values] = rows;
    this.operationsApi.addVenue(eventId, {
          name: values.name,
          address: values.address || undefined,
          notes: values.notes || undefined,
        })
      .subscribe({
        next: (r) => {
          if (this.app.selected?.id !== eventId) return;
          this.app.selected.venues = [
            ...(this.app.selected.venues || []),
            { ...r, buildings: [], floors: [] },
          ];
          this.app.refreshSelectedEvent();
          this.app.successAlert(
            "Unidade cadastrada",
            `${r.name} foi adicionada ao evento.`,
          );
        },
        error: (e) =>
          this.app.showError(e, "Não foi possível cadastrar a unidade."),
      });
  }

  async deleteVenue(venue: any) {
    const confirmation = await Swal.fire({
      icon: "warning",
      title: "Excluir unidade?",
      text: `${venue.name}, seus prédios, andares, setores e ambientes serão removidos. Alocações desses espaços também serão apagadas.`,
      showCancelButton: true,
      confirmButtonText: "Excluir unidade",
      cancelButtonText: "Cancelar",
      customClass: { confirmButton: "confirm-danger" },
    });
    if (!confirmation.isConfirmed) return;
    this.operationsApi.deleteVenue(this.app.selected.id, venue.id)
      .subscribe({
        next: () => {
          this.app.selected.venues = this.app.selected.venues.filter(
            (v: any) => v.id !== venue.id,
          );
          this.app.refreshSelectedEvent();
          this.app.successAlert(
            "Unidade excluída",
            `${venue.name} foi removida.`,
          );
        },
        error: (e) => this.app.showError(e, "Não foi possível excluir o local."),
      });
  }

  async addBuilding(venue: any) {
    const eventId = this.app.selected.id;
    const values = await this.editor("prédio", `Adicionar prédios em ${venue.name}`, venue.buildings || []);
    if (!values) return;
    const created = await this.createRowsSequentially(
      values,
      "prédios",
      (row) =>
        this.operationsApi.addBuilding(eventId, venue.id, { name: row.name }),
      (building) => {
        venue.buildings = [
          ...(venue.buildings || []),
          { ...building, floors: [] },
        ];
      },
    );
    if (!created) return;
    this.app.successAlert(
      "Prédios cadastrados",
      `${created.length} ${created.length === 1 ? "prédio foi adicionado" : "prédios foram adicionados"} a ${venue.name}.`,
    );
  }

  async deleteBuilding(venue: any, building: any) {
    const confirmation = await Swal.fire({
      icon: "warning",
      title: "Excluir prédio?",
      text: `${building.name}, seus andares, setores e ambientes serão removidos, junto com as alocações correspondentes.`,
      showCancelButton: true,
      confirmButtonText: "Excluir prédio",
      cancelButtonText: "Cancelar",
      customClass: { confirmButton: "confirm-danger" },
    });
    if (!confirmation.isConfirmed) return;
    this.operationsApi.deleteBuilding(this.app.selected.id, venue.id, building.id)
      .subscribe({
        next: () => {
          venue.buildings = venue.buildings.filter(
            (item: any) => item.id !== building.id,
          );
          this.app.refreshSelectedEvent();
          this.app.successAlert(
            "Prédio excluído",
            `${building.name} foi removido.`,
          );
        },
        error: (e) => this.app.showError(e, "Não foi possível excluir o prédio."),
      });
  }

  async addFloor(building: any) {
    const eventId = this.app.selected.id;
    const values = await this.editor("andar", `Adicionar andares em ${building.name}`, building.floors || []);
    if (!values) return;
    const created = await this.createRowsSequentially(
      values,
      "andares / pavimentos",
      (row) =>
        this.operationsApi.addFloor(eventId, building.id, { name: row.name }),
      (floor) => {
        building.floors = [
          ...(building.floors || []),
          { ...floor, spaces: [] },
        ];
      },
    );
    if (!created) return;
    this.app.successAlert(
      "Andares / pavimentos cadastrados",
      `${created.length} ${created.length === 1 ? "andar foi adicionado" : "andares foram adicionados"} a ${building.name}.`,
    );
  }

  async deleteFloor(building: any, floor: any) {
    const confirmation = await Swal.fire({
      icon: "warning",
      title: "Excluir andar / pavimento?",
      text: `${floor.name}, seus setores e ambientes serão removidos. Alocações desses espaços também serão apagadas.`,
      showCancelButton: true,
      confirmButtonText: "Excluir andar / pavimento",
      cancelButtonText: "Cancelar",
      customClass: { confirmButton: "confirm-danger" },
    });
    if (!confirmation.isConfirmed) return;
    this.operationsApi.deleteFloor(this.app.selected.id, building.id, floor.id)
      .subscribe({
        next: () => {
          building.floors = building.floors.filter(
            (f: any) => f.id !== floor.id,
          );
          this.app.refreshSelectedEvent();
          this.app.successAlert(
            "Andar / pavimento excluído",
            `${floor.name} foi removido.`,
          );
        },
        error: (e) => this.app.showError(e, "Não foi possível excluir o andar."),
      });
  }

  async addSpace(floor: any) {
    const eventId = this.app.selected.id;
    const values = await this.editor("ambiente", `Adicionar ambientes em ${floor.name}`, this.app.floorSpaces(floor));
    if (!values) return;
    const created = await this.createRowsSequentially(
      values,
      "ambientes",
      (row) =>
        this.operationsApi.addSpace(eventId, floor.id, this.spacePayload(row)),
      (space, row) => {
        floor.spaces = [...(floor.spaces || []), space];
        if (
          this.app.selected?.id !== eventId ||
          row.type === "SALA_COORDENACAO" ||
          !row.participationId
        )
          return;
        const assignment = space.assignments?.find(
          (item: any) => item.participationId === row.participationId,
        );
        const participant = this.app.selected.participations?.find(
          (item: any) => item.id === row.participationId,
        );
        if (assignment && participant)
          participant.assignments = [
            ...(participant.assignments || []),
            assignment,
          ];
      },
    );
    if (!created) return;
    const assignmentsCreated = values.some(
      (row) => row.type !== "SALA_COORDENACAO" && row.participationId,
    );
    this.app.successAlert(
      "Ambientes cadastrados",
      `${created.length} ${created.length === 1 ? "ambiente foi adicionado" : "ambientes foram adicionados"} a ${floor.name}.${assignmentsCreated ? " As alocações selecionadas também foram criadas." : ""}`,
    );
  }

  async registerFloorRoomStudentCounts(floor: any) {
    const eventId = this.app.selected.id;
    const rooms = this.floorRoomSpaces(floor);
    if (!rooms.length) return;
    const countFields = [
      { key: "studentsPresent", label: "Presentes" },
      { key: "studentsAbsent", label: "Ausentes" },
      { key: "studentsIncluded", label: "Incluídos" },
      { key: "studentsTransferred", label: "Transferidos" },
    ] as const;
    const inputId = (spaceId: string, field: string) =>
      `floor-room-${spaceId}-${field}`;
    const rows = rooms
      .map(
        (space: any) => `<tr>
          <th scope="row">${this.app.escapePopupHtml(space.name)}</th>
          <td class="number">${Number(space.studentCapacity || 0)}</td>
          ${countFields
            .map(
              ({ key }) => `<td>
                <input
                  id="${this.app.escapePopupHtml(inputId(space.id, key))}"
                  class="room-count-input"
                  type="number"
                  min="0"
                  step="1"
                  required
                  value="${space.countsRegisteredAt ? Number(space[key]) : ""}"
                  aria-label="${this.app.escapePopupHtml(`${space.name} - ${countFields.find((field) => field.key === key)?.label}`)}"
                >
              </td>`,
            )
            .join("")}
          <td class="number"><output aria-live="polite">${space.countsRegisteredAt ? roomOccupancy(space) : "—"}</output></td>
        </tr>`,
      )
      .join("");
    const result = await Swal.fire<any>({
      title: `Registrar Quantitativo - ${this.app.escapePopupHtml(floor.name)}`,
      html: `<p class="room-count-hint">Presentes + ausentes devem somar o total inicial da sala. Total final = total inicial + inclusões − transferências.</p>
        <p class="room-count-hint">Preencha os quatro campos de cada sala que deseja registrar. Use 0 quando necessário e deixe as demais salas em branco.</p>
        <div class="room-count-table-wrap">
          <table class="room-count-table">
            <thead>
              <tr>
                <th scope="col">Sala</th>
                <th scope="col">Total inicial</th>
                <th scope="col">Presentes</th>
                <th scope="col">Ausentes</th>
                <th scope="col">Incluídos</th>
                <th scope="col">Transferidos</th>
                <th scope="col">Total final</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>`,
      customClass: {
        popup: "swal-form-popup floor-room-count-popup",
        confirmButton: "save-action",
        cancelButton: "cancel-action",
      },
      showCancelButton: true,
      confirmButtonText: "Salvar quantitativos",
      cancelButtonText: "Cancelar",
      focusConfirm: false,
      didOpen: (popup) => {
        popup.querySelectorAll("tbody tr").forEach((row) => {
          const inputs = row.querySelectorAll<HTMLInputElement>(".room-count-input");
          const output = row.querySelector("output");
          row.addEventListener("input", () => {
            if (Array.from(inputs).some(input => !input.validity.valid)) {
              if (output) output.value = "—";
              return;
            }
            const counts = Object.fromEntries(countFields.map(({ key }, i) => [key, Number(inputs[i].value)]));
            if (output) output.value = String(roomOccupancy(counts));
          });
        });
        popup.querySelector<HTMLInputElement>(".room-count-input")?.focus();
      },
      preConfirm: () => {
        const entries: any[] = [];
        for (const space of rooms) {
          const fields = countFields.map(field => ({
            field,
            input: document.getElementById(inputId(space.id, field.key)) as HTMLInputElement | null,
          }));
          if (!space.countsRegisteredAt && fields.every(({ input }) => input && !input.value && !input.validity.badInput))
            continue;
          const counts: Record<string, number> = {};
          for (const { field, input } of fields) {
            const value = parseRoomCountInput(input?.value);
            if (value === null || input?.validity.badInput) {
              input?.focus();
              Swal.showValidationMessage(
                `Preencha ${field.label} em ${this.app.escapePopupHtml(space.name)} com um inteiro igual ou maior que zero.`,
              );
              return false;
            }
            counts[field.key] = value;
          }
          const error = roomCountError(Number(space.studentCapacity ?? 0), counts);
          if (error) {
            Swal.showValidationMessage(`Em ${this.app.escapePopupHtml(space.name)}, ${error}`);
            return false;
          }
          if (!space.countsRegisteredAt || countFields.some(({ key }) => counts[key] !== space[key]))
            entries.push({ spaceId: space.id, ...counts });
        }
        if (!entries.length) {
          Swal.showValidationMessage("Preencha ou altere os quantitativos de pelo menos uma sala.");
          return false;
        }
        return entries;
      },
    });
    if (!result.isConfirmed || !Array.isArray(result.value) || this.app.selected?.id !== eventId) return;
    this.operationsApi.registerFloorRoomStudentCounts(eventId, floor.id, { rooms: result.value })
      .subscribe({
        next: ({ rooms: updatedRooms, report }) => {
          if (this.app.selected?.id !== eventId) return;
          const roomById = new Map(
            updatedRooms.map((space) => [space.id, space]),
          );
          for (const space of rooms) {
            const updated = roomById.get(space.id);
            if (updated) Object.assign(space, updated);
          }
          this.app.selected.venues = [...this.app.selected.venues];
          this.app.refreshSelectedEvent();
          void Swal.fire({ ...countReportAlert(report), confirmButtonText: "OK" });
        },
        error: (error) =>
          this.app.showError(
            error,
            "Não foi possível registrar os quantitativos das salas.",
          ),
      });
  }

  async deleteSpace(floor: any, space: any) {
    const confirmation = await Swal.fire({
      icon: "warning",
      title: "Excluir ambiente?",
      text: `${space.name} será removido e as alocações deste espaço serão apagadas.`,
      showCancelButton: true,
      confirmButtonText: "Excluir ambiente",
      cancelButtonText: "Cancelar",
      customClass: { confirmButton: "confirm-danger" },
    });
    if (!confirmation.isConfirmed) return;
    this.operationsApi.deleteSpace(this.app.selected.id, floor.id, space.id)
      .subscribe({
        next: () => {
          floor.spaces = floor.spaces.filter((s: any) => s.id !== space.id);
          this.app.refreshSelectedEvent();
          this.app.successAlert("Ambiente excluído", `${space.name} foi removido.`);
        },
        error: (e) => this.app.showError(e, "Não foi possível excluir o ambiente."),
      });
  }

  private roomStudentReportSpaces() {
    return (this.app.selected?.venues || [])
      .flatMap((venue: any) =>
        this.app.sortedBuildings(venue).flatMap((building: any) =>
          this.app.sortedFloors(building).flatMap((floor: any) =>
            this.app.floorSpaces(floor)
              .filter((space: any) => space.type === "SALA")
              .map((space: any) => ({
                ...space,
                location: [
                  venue.name,
                  building.name || "Prédio não informado",
                  floor.name,
                  space.name,
                ]
                  .filter(Boolean)
                  .join(" · "),
              })),
          ),
        ),
      )
      .sort((first: any, second: any) =>
        String(first.location).localeCompare(String(second.location), "pt-BR", {
          numeric: true,
          sensitivity: "base",
        }),
      );
  }

  printRoomStudentReport() {
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      this.app.showError(
        null,
        "Não foi possível abrir o relatório. Permita pop-ups para este site e tente novamente.",
      );
      return;
    }

    const event = this.app.selected || {};
    const dateValue = event.date ? new Date(event.date) : null;
    const eventDate =
      dateValue && !Number.isNaN(dateValue.getTime())
        ? dateValue.toLocaleDateString("pt-BR", { timeZone: "UTC" })
        : "Não informada";
    const rooms = this.roomStudentReportSpaces();
    const totals = rooms.reduce(
      (sum: any, room: any) => ({
        studentCapacity: sum.studentCapacity + Number(room.studentCapacity || 0),
        studentsPresent: sum.studentsPresent + Number(room.studentsPresent || 0),
        studentsAbsent: sum.studentsAbsent + Number(room.studentsAbsent || 0),
        studentsIncluded: sum.studentsIncluded + Number(room.studentsIncluded || 0),
        studentsTransferred:
          sum.studentsTransferred + Number(room.studentsTransferred || 0),
      }),
      {
        studentCapacity: 0,
        studentsPresent: 0,
        studentsAbsent: 0,
        studentsIncluded: 0,
        studentsTransferred: 0,
      },
    );
    const rows = rooms
      .map(
        (room: any) => `<tr>
          <td>${this.app.escapePopupHtml(room.location)}</td>
          <td class="number">${Number(room.studentCapacity || 0)}</td>
          <td class="number">${Number(room.studentsPresent || 0)}</td>
          <td class="number">${Number(room.studentsAbsent || 0)}</td>
          <td class="number">${Number(room.studentsIncluded || 0)}</td>
          <td class="number">${Number(room.studentsTransferred || 0)}</td>
        </tr>`,
      )
      .join("");
    const eventName = this.app.escapePopupHtml(event.name || "Evento");
    const html = `<!doctype html>
      <html lang="pt-BR">
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1">
          <title>Relatório de alunos por sala - ${eventName}</title>
          <style>
            @page { size: A4 landscape; margin: 14mm; }
            * { box-sizing: border-box; }
            body { color: #172b4d; font: 12px Arial, sans-serif; margin: 0; }
            h1 { font-size: 20px; margin: 0 0 5px; }
            .subtitle { color: #526179; font-size: 13px; margin: 0 0 16px; }
            .totals { display: grid; gap: 8px; grid-template-columns: repeat(5, 1fr); margin: 0 0 18px; }
            .total { border: 1px solid #cbd5e1; padding: 10px; }
            .total strong { display: block; font-size: 17px; margin-top: 4px; }
            table { border-collapse: collapse; table-layout: fixed; width: 100%; }
            thead { display: table-header-group; }
            tfoot { display: table-row-group; }
            tr { break-inside: avoid; page-break-inside: avoid; }
            th, td { border: 1px solid #94a3b8; padding: 8px; text-align: left; }
            th { background: #eef2f7; font-size: 11px; text-transform: uppercase; }
            th:first-child { width: 46%; }
            th:not(:first-child) { width: 10.8%; }
            td.number { text-align: center; }
            tfoot th, tfoot td { background: #eef2f7; font-weight: 700; }
            @media screen { body { margin: 20px auto; max-width: 260mm; } }
          </style>
        </head>
        <body>
          <h1>Relatório de alunos por sala</h1>
          <p class="subtitle">${eventName} · Data: ${this.app.escapePopupHtml(eventDate)}</p>
          <section class="totals">
            <div class="total">Total inicial<strong>${totals.studentCapacity}</strong></div>
            <div class="total">Presentes<strong>${totals.studentsPresent}</strong></div>
            <div class="total">Ausentes<strong>${totals.studentsAbsent}</strong></div>
            <div class="total">Incluídos<strong>${totals.studentsIncluded}</strong></div>
            <div class="total">Transferidos<strong>${totals.studentsTransferred}</strong></div>
          </section>
          <table>
            <thead>
              <tr>
                <th>Sala / localização</th>
                <th>Total inicial</th>
                <th>Presentes</th>
                <th>Ausentes</th>
                <th>Incluídos</th>
                <th>Transferidos</th>
              </tr>
            </thead>
            <tbody>
              ${rows || `<tr><td colspan="6">Nenhuma sala cadastrada no mapa do local.</td></tr>`}
            </tbody>
            <tfoot>
              <tr>
                <th>Total geral</th>
                <td class="number">${totals.studentCapacity}</td>
                <td class="number">${totals.studentsPresent}</td>
                <td class="number">${totals.studentsAbsent}</td>
                <td class="number">${totals.studentsIncluded}</td>
                <td class="number">${totals.studentsTransferred}</td>
              </tr>
            </tfoot>
          </table>
        </body>
      </html>`;

    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.focus();
    window.setTimeout(() => {
      if (!printWindow.closed) printWindow.print();
    }, 250);
  }
}
