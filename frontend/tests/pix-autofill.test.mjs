import test from "node:test";
import assert from "node:assert/strict";
import "@angular/compiler";
import { withPixAutofill, suggestedPixKey } from "../src/app/shared/pix-autofill.ts";
import { createRosterForm } from "../src/app/features/participants/models/roster-form.ts";
import { createProfileForm } from "../src/app/features/profile/models/profile-form.ts";

const registration = {
  name: "Ana", cpf: "52998224725", email: "ana@example.org", phone: "5521999998888",
  pixKeyType: "EMAIL", pixKey: "outra@example.org",
};

for (const [name, create] of [
  ["participante", () => withPixAutofill(createRosterForm())],
  ["perfil", () => withPixAutofill(createProfileForm(), () => registration)],
]) {
  test(name + " preserva a chave ao abrir e sugere dados atuais ao trocar o tipo", () => {
    const form = create();
    const { pixKeyType, pixKey, phone } = form.controls;
    form.reset(registration);
    assert.equal(pixKey.value, registration.pixKey);
    pixKeyType.markAsDirty();
    pixKeyType.setValue("CPF");
    assert.equal(pixKey.value, registration.cpf);
    pixKeyType.setValue("EMAIL");
    assert.equal(pixKey.value, registration.email);
    pixKey.setValue("manual@example.org");
    phone.setValue("11912345678");
    assert.equal(pixKey.value, "manual@example.org");
    pixKeyType.setValue("TELEFONE");
    assert.equal(pixKey.value, "11912345678");
    for (const type of ["CNPJ","ALEATORIA",""]) {
      pixKeyType.setValue("EMAIL");
      pixKeyType.setValue(type);
      assert.equal(pixKey.value, "");
    }
    form.reset(registration);
    assert.equal(pixKey.value, registration.pixKey);
  });
}

test("cadastro aceita dados com máscara e campos ausentes", () => {
  assert.equal(suggestedPixKey("CPF", {cpf:"529.982.247-25"}), registration.cpf);
  assert.equal(suggestedPixKey("TELEFONE", {phone:"(21) 99999-8888"}), "21999998888");
  assert.equal(suggestedPixKey("EMAIL", {email:" ana@example.org "}), registration.email);
  assert.equal(suggestedPixKey("CPF", {}), "");
});
