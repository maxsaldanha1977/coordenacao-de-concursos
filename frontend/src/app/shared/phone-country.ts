import { parsePhoneNumberFromString } from "libphonenumber-js/min";

// Um DDD 55 só é precedido pelo DDI em números com 12 ou 13 dígitos.
export function splitPhone(value: string) {
  const digits = value.replace(/\D/g, "");
  const explicit = value.trimStart().startsWith("+");
  if (!explicit && /^0[1-9]\d{9,10}$/.test(digits))
    return { prefix: "55", national: digits.slice(1) };
  if (!explicit && digits.length <= 11) return { prefix: "55", national: digits };
  if (digits.startsWith("55")) return { prefix: "55", national: digits.slice(2) };
  const prefix = parsePhoneNumberFromString("+" + digits)?.countryCallingCode ?? "";
  return { prefix, national: digits.slice(prefix.length) };
}

export function whatsappDigits(value: string | null | undefined) {
  const { prefix, national } = splitPhone(value || "");
  if (!prefix || (prefix === "55" && !/^[1-9]\d{9,10}$/.test(national))) return "";
  const digits = prefix + national;
  return /^\d{10,15}$/.test(digits) ? digits : "";
}
