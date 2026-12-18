import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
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
import {
  BILLING_FREQUENCIES,
  type BillingFrequency,
} from '../billing-schedule';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || null : value;

/** PUT /admin/billing/accounts/:app/:businessId/plan — crea o actualiza (MXN). */
export class UpsertBillingPlanDto {
  @ApiProperty({ required: false, example: 'Café La Esquina' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  businessName?: string;

  @ApiProperty({ example: 450, description: 'Monto por periodo, en MXN' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(9_999_999_999)
  amount: number;

  @ApiProperty({ enum: BILLING_FREQUENCIES, example: 'monthly' })
  @IsIn(BILLING_FREQUENCIES)
  frequency: BillingFrequency;

  @ApiProperty({ example: 15, minimum: 1, maximum: 31 })
  @IsInt()
  @Min(1)
  @Max(31)
  dueDay: number;

  @ApiProperty({
    required: false,
    example: '2027-01-15',
    description: 'YYYY-MM-DD; sin él, el próximo vencimiento desde hoy',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'startDate debe ser YYYY-MM-DD' })
  startDate?: string;

  @ApiProperty({ required: false, example: 3, minimum: 0, maximum: 15 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(15)
  reminderDays?: number;

  @ApiProperty({ required: false, nullable: true, example: 'Luis' })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  contactName?: string | null;

  @ApiProperty({ required: false, nullable: true, example: '999 123 4567' })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(30)
  @Matches(/(?:\d\D*){10}/, {
    message: 'El WhatsApp debe tener al menos 10 dígitos',
  })
  contactPhone?: string | null;

  @ApiProperty({ required: false, nullable: true })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string | null;

  @ApiProperty({ required: false, example: false })
  @IsOptional()
  @IsBoolean()
  paused?: boolean;
}
