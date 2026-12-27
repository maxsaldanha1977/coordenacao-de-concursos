import type { FormControl } from "@angular/forms";

type Contact = { cpf?: string | null; email?: string | null; phone?: string | null };

export function suggestedPixKey(type: string, contact: Contact) {
  if (type === "CPF") return contact.cpf?.replace(/\D/g, "") ?? "";
  if (type === "EMAIL") return contact.email?.trim() ?? "";
  if (type === "TELEFONE") return contact.phone?.replace(/\D/g, "") ?? "";
  return "";
}

type PixForm = {
  controls: Partial<Record<keyof Contact, FormControl<string>>> & { pixKeyType: FormControl<string>; pixKey: FormControl<string> };
  getRawValue(): Contact;
};

export function withPixAutofill<T extends PixForm>(form: T, profile?: () => Contact | null): T {
  const { pixKeyType, pixKey } = form.controls;
  function fill(type: string) {
    const contact = { ...profile?.(), ...form.getRawValue() };
    pixKey.setValue(suggestedPixKey(type, contact), { emitEvent: false });
  }

  const sources = { cpf: "CPF", email: "EMAIL", phone: "TELEFONE" };
  for (const field of Object.keys(sources) as (keyof Contact)[]) {
    const control = form.controls[field];
    control?.valueChanges.subscribe(() => {
      if (control.dirty && pixKeyType.value === sources[field]) fill(pixKeyType.value);
    });
  }

  pixKeyType.valueChanges.subscribe(type => {
    // Abrir um registro ou recarregar o perfil deve preservar a chave salva.
    if (pixKeyType.pristine) return;
    fill(type);
  });
  return form;
}
