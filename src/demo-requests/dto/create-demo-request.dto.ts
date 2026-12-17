import { ApiProperty } from '@nestjs/swagger';
import { OptionalAppDto } from '../../apps/app-field';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

// Mismas claves que posEditions en absolute-systems-web (src/data/posContent.ts)
export const DEMO_REQUEST_EDITIONS = ['offline', 'cloud', 'tablet'] as const;
export type DemoRequestEdition = (typeof DEMO_REQUEST_EDITIONS)[number];

export class CreateDemoRequestDto extends OptionalAppDto {
  @ApiProperty({ example: 'Marisol Iglesias' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @ApiProperty({ example: 'Abarrotes La Esquina', required: false })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  businessName?: string;

  @ApiProperty({ example: 'cloud', enum: DEMO_REQUEST_EDITIONS })
  @IsIn(DEMO_REQUEST_EDITIONS)
  edition: DemoRequestEdition;

  // Obligatorio: sin un dato de contacto nadie puede dar seguimiento a la solicitud. Las filas anteriores al campo
  // quedan con NULL en la base (columna nullable). Validación suave a propósito: basta con al menos 7 dígitos
  // (teléfono/WhatsApp en cualquier formato) o una @ (correo) — frena basura sin rechazar formatos reales.
  @ApiProperty({ example: '999 123 4567' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  @Matches(/@|(?:\d\D*){7}/, {
    message:
      'El contacto debe ser un teléfono (al menos 7 dígitos) o un correo',
  })
  contact: string;
}
