import { formatValue } from "./input-mask";
import { splitPhone } from "./phone-country";

export class PhoneEditor {
  private prefix = "55";
  private pix = false;
  active = false;
  value = "";

  constructor(private field: HTMLInputElement) {}

  write(value: string, mask: string) {
    this.active = mask === "PHONE" || mask === "TELEFONE";
    this.pix = mask === "TELEFONE";
    if (!this.active) return;
    this.value = value;
    const { prefix, national } = splitPhone(value);
    this.prefix = prefix;
    this.field.value = this.display(national);
  }

  private display(national: string) {
    return this.prefix === "55" ? formatValue(national, "PHONE") : national;
  }

  edit() {
    const text = this.field.value;
    const cursor = this.field.selectionStart ?? text.length;
    let digits = text.replace(/\D/g, "");
    let removed = 0;
    if (!digits) this.prefix = "55";
    else if (text.trimStart().startsWith("+") || (!text.startsWith("(") && /^55\d{10,11}$/.test(digits))) {
      const parts = splitPhone(text);
      this.prefix = parts.prefix;
      removed = this.prefix.length;
      digits = parts.national;
    } else if (this.prefix === "55" && /^0[1-9]/.test(digits)) {
      digits = digits.slice(1);
      removed = 1;
    }
    const national = digits.slice(0, this.prefix === "55" ? 11 : 15 - this.prefix.length);
    const next = this.display(national);
    if (next !== text) {
      this.field.value = next;
      let count = text.slice(0, cursor).replace(/\D/g, "").length - removed;
      let pos = 0;
      while (pos < next.length && count > 0) if (/\d/.test(next[pos++])) count--;
      if (cursor === text.length) pos = next.length;
      this.field.setSelectionRange(pos, pos);
    }
    // O backend normaliza contatos locais. Preserve o prefixo de contatos estrangeiros antigos.
    return this.value = !national || this.prefix === "55" ? national
      : (this.pix ? "" : "+") + this.prefix + national;
  }
}
