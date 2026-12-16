import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

// Mismas reglas que valida el servidor de comandas (1–120, recortado): fallar
// aquí ahorra el viaje y da el mismo mensaje que el resto del dashboard.
export class CreateComandaBusinessDto {
  @ApiProperty({ example: 'Pizzería Don Beto' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'El nombre es obligatorio' })
  @MaxLength(120, { message: 'El nombre no puede pasar de 120 caracteres' })
  name: string;
}
