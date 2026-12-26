import { Component, computed, input } from "@angular/core";
import { formatValue } from "../input-mask";
import { splitPhone } from "../phone-country";

@Component({
  selector: "app-phone-number",
  template: `{{ number() || "Não informado" }}`,
  styles: [`
    :host { overflow-wrap: anywhere; color: inherit; font: inherit; }
  `],
})
export class PhoneNumberComponent {
  readonly value = input<string | null | undefined>();
  readonly number = computed(() => {
    const value = this.value()?.trim();
    if (!value) return null;
    const { prefix, national } = splitPhone(value);
    return prefix === "55" ? formatValue(national, "PHONE") : national;
  });
}
