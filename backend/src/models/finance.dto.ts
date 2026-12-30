import { IsDateString, IsIn, IsNumber, IsString, Matches, Max, MaxLength, Min } from "class-validator";

export class ExpenseDto {
  @IsIn(["VPS", "API WhatsApp", "Domínio", "Armazenamento", "Outros"])
  category!: string;

  @IsString() @Matches(/\S/) @MaxLength(120)
  description!: string;

  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(99999999.99)
  amount!: number;

  @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsDateString({ strict: true })
  dueDate!: string;
}
