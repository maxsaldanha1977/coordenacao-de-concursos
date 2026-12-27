import { PhoneEditor } from "./phone-editor";
import { formatValue, maskInput, setDocumentLimit } from "./input-mask";

export function attachPopupPhone(input: HTMLInputElement, mask: () => string) {
  const editor = new PhoneEditor(input);
  const refresh = () => {
    setDocumentLimit(input, mask());
    editor.write(input.value, mask());
    if (!editor.active) input.value = formatValue(input.value, mask());
  };
  refresh();
  const edit = () => {
    if (editor.active) editor.edit();
    else maskInput(input, mask());
  };
  input.addEventListener("input", edit);
  return {
    value: () => editor.active ? editor.value : undefined,
    changeType: (value: string) => { input.value = value; refresh(); },
    destroy: () => input.removeEventListener("input", edit),
  };
}
