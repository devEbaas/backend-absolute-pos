import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

export class CreateComandaPairingCodeDto {
  @ApiProperty({ required: false, example: 15, minimum: 1, maximum: 1440 })
  @IsOptional()
  @IsInt({ message: 'Los minutos deben ser un número entero' })
  @Min(1, { message: 'Los minutos deben estar entre 1 y 1440' })
  @Max(1440, { message: 'Los minutos deben estar entre 1 y 1440' })
  minutes?: number;
}
