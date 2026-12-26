import { IsString, IsOptional, MaxLength, MinLength } from "class-validator";

export class ProfileDto {
  @IsString() name!: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() pixKey?: string;
  @IsOptional() @IsString() pixKeyType?: string;
}

export class RpaTemplateDto {
  @IsOptional() @IsString() @MaxLength(80000) html?: string;
  @IsString() @MaxLength(120) title!: string;
  @IsString() @MaxLength(2000) firstStatement!: string;
  @IsString() @MaxLength(200) firstSignature!: string;
  @IsString() @MaxLength(2000) secondStatement!: string;
  @IsString() @MaxLength(200) secondSignature!: string;
}
