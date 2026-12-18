import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const BILLING_METHODS = ['transfer', 'cash', 'card', 'other'] as const;
export type BillingMethod = (typeof BILLING_METHODS)[number];

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || undefined : value;

/** POST /admin/billing/accounts/:app/:businessId/payments */
export class CreateBillingPaymentDto {
  @ApiProperty({ example: 1350, description: 'Lo que pagó, en MXN' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(9_999_999_999)
  amount: number;

  @ApiProperty({
    required: false,
    example: '2026-12-18',
    description: 'Default: hoy',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'paidAt debe ser YYYY-MM-DD' })
  paidAt?: string;

  @ApiProperty({
    required: false,
    example: '2026-12-15',
    description:
      'Vencimiento desde el que cubre; default: el primero sin pagar',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'coversFrom debe ser YYYY-MM-DD' })
  coversFrom?: string;

  @ApiProperty({ required: false, example: 3, minimum: 1, maximum: 24 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(24)
  periods?: number;

  @ApiProperty({ required: false, enum: BILLING_METHODS })
  @IsOptional()
  @IsIn(BILLING_METHODS)
  method?: BillingMethod;

  @ApiProperty({ required: false, example: 'SPEI 99120' })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  reference?: string;

  @ApiProperty({ required: false })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
