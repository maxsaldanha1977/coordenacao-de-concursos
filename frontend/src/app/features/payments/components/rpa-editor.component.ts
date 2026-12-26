import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges } from "@angular/core";
import { MatIconModule } from "@angular/material/icon";
import type { RpaTemplateConfig } from "../models/payments.model";
import { RPA_FIELDS, rpaContent, templateHtml } from "../models/rpa-document";
import { RPA_STYLES } from "../models/rpa-styles";

@Component({
  selector: "app-rpa-editor",
  imports: [MatIconModule],
  templateUrl: "./rpa-editor.component.html",
  styleUrl: "./rpa-editor.component.scss",
})
export class RpaEditorComponent implements OnChanges {
  @Input({ required: true }) model!: RpaTemplateConfig;
  @Input() disabled = false;
  @Output() edited = new EventEmitter<string>();
  readonly fields = RPA_FIELDS;
  readonly tools = [
    ["undo", "undo", "Desfazer"], ["redo", "redo", "Refazer"],
    ["bold", "format_bold", "Negrito"], ["italic", "format_italic", "Itálico"],
    ["underline", "format_underlined", "Sublinhado"], ["strikeThrough", "strikethrough_s", "Tachado"],
    ["justifyLeft", "format_align_left", "Alinhar à esquerda"],
    ["justifyCenter", "format_align_center", "Centralizar"],
    ["justifyRight", "format_align_right", "Alinhar à direita"],
    ["justifyFull", "format_align_justify", "Justificar"],
    ["insertUnorderedList", "format_list_bulleted", "Lista com marcadores"],
    ["insertOrderedList", "format_list_numbered", "Lista numerada"],
    ["outdent", "format_indent_decrease", "Diminuir recuo"],
    ["indent", "format_indent_increase", "Aumentar recuo"],
    ["insertHorizontalRule", "horizontal_rule", "Linha horizontal"],
    ["removeFormat", "format_clear", "Limpar formatação"],
  ];
  private doc?: Document;
  private selection?: Range;

  initialize(frame: HTMLIFrameElement) {
    const doc = frame.contentDocument;
    if (!doc || doc === this.doc) return;
    this.doc = doc;
    const style = doc.createElement("style");
    style.textContent = RPA_STYLES + "body { min-height: 90vh; outline: none; color-scheme: light; }";
    doc.head.append(style);
    const body = doc.body;
    body.lang = "pt-BR";
    body.setAttribute("aria-label", "Conteúdo do recibo");
    body.setAttribute("role", "textbox");
    body.setAttribute("aria-multiline", "true");
    body.addEventListener("input", () => this.edited.emit(body.innerHTML));
    doc.addEventListener("selectionchange", () => {
      const current = doc.getSelection();
      if (current?.rangeCount && body.contains(current.anchorNode))
        this.selection = current.getRangeAt(0).cloneRange();
    });
    body.addEventListener("paste", event => {
      event.preventDefault();
      const html = event.clipboardData?.getData("text/html");
      const safe = html && rpaContent(html);
      if (safe) doc.execCommand("insertHTML", false, safe);
      else doc.execCommand("insertText", false, event.clipboardData?.getData("text/plain") ?? "");
    });
    body.addEventListener("drop", event => event.preventDefault());
    this.refresh(true);
  }

  ngOnChanges(changes: SimpleChanges) {
    this.refresh(!!changes["model"]);
  }

  private refresh(reset: boolean) {
    if (!this.doc) return;
    const body = this.doc.body;
    body.contentEditable = String(!this.disabled);
    if (reset) {
      this.selection = undefined;
      body.innerHTML = rpaContent(templateHtml(this.model));
    }
  }

  apply(command: string, value = "") {
    const doc = this.doc;
    if (!doc || this.disabled) return;
    doc.body.focus();
    const current = doc.getSelection();
    if (current && this.selection) {
      current.removeAllRanges();
      current.addRange(this.selection);
    }
    doc.execCommand(command, false, value);
    if (current?.rangeCount) this.selection = current.getRangeAt(0).cloneRange();
    this.edited.emit(doc.body.innerHTML);
  }

  choose(control: HTMLSelectElement, command: string) {
    if (!control.value) return;
    this.apply(command, command === "insertText" ? "{{" + control.value + "}}" : control.value);
    control.selectedIndex = 0;
  }
}
