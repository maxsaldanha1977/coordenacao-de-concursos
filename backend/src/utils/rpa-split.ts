import { BadRequestException } from "@nestjs/common";
import { Prisma } from "@prisma/client";

type Split = { rpaFirstAmount?: unknown; rpaFirstPercent?: unknown };

export function parseRpaSplit(input: Split, base: unknown, current?: Split) {
  const changed = input.rpaFirstAmount !== undefined || input.rpaFirstPercent !== undefined;
  const { rpaFirstAmount, rpaFirstPercent } = changed ? input : current ?? {};
  if (rpaFirstAmount != null && rpaFirstPercent != null)
    throw new BadRequestException("Escolha valor fixo ou porcentagem para a primeira parte.");
  const value = rpaFirstPercent ?? rpaFirstAmount;
  if (value == null) return { rpaFirstAmount: null, rpaFirstPercent: null };
  if (base == null || Number(base) <= 0)
    throw new BadRequestException("Informe um valor base positivo para dividir o RPA.");
  if (!/^\d+(\.\d{1,2})?$/.test(String(value)) || (changed && typeof value !== "number" && typeof value !== "string"))
    throw new BadRequestException("Use até duas casas decimais na primeira parte.");
  const amount = new Prisma.Decimal(String(value));
  const total = new Prisma.Decimal(String(base));
  const first = rpaFirstPercent == null ? amount : total.mul(amount).div(100).toDecimalPlaces(2);
  if (total.decimalPlaces() > 2 || first.lte(0) || first.gte(total))
    throw new BadRequestException("A divisão deve resultar em duas partes de pelo menos um centavo.");
  return rpaFirstPercent == null
    ? { rpaFirstAmount: amount, rpaFirstPercent: null }
    : { rpaFirstAmount: null, rpaFirstPercent: amount };
}
