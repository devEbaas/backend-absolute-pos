import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

/** POST /admin/billing/payments/:id/void */
export class VoidBillingPaymentDto {
  @ApiProperty({ required: false, example: 'Registrado dos veces' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}
