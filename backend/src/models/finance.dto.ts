import { IsOptional, IsDateString, IsIn, IsNumber, IsString, Matches, Max, MaxLength, Min } from "class-validator";

export class ExpenseDto {
  @IsIn(["VPS", "API WhatsApp", "Domínio", "Armazenamento", "Pró-labore", "Outros"])
  category!: string;

  @IsString() @Matches(/\S/) @MaxLength(120)
  description!: string;

  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(99999999.99)
  amount!: number;

  @Matches(/^[1-9]\d{3}-\d{2}-\d{2}$/) @IsDateString({ strict: true })
  dueDate!: string;

  @IsOptional() @Matches(/^[1-9]\d{3}-\d{2}-\d{2}$/) @IsDateString({ strict: true })
  serviceUntil?: string | null;

  @IsOptional() @Matches(/^[1-9]\d{3}-\d{2}-\d{2}$/) @IsDateString({ strict: true })
  paymentDate?: string | null;
}
