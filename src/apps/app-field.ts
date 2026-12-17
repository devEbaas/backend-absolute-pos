import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { APP_SLUGS, DEFAULT_APP, type AppSlug } from './apps.catalog';

const APP_MESSAGE = `app debe ser una de: ${APP_SLUGS.join(', ')}`;

/** `app` opcional en el cuerpo o en la query; sin él, Absolute POS. */
export class OptionalAppDto {
  @ApiProperty({ required: false, enum: APP_SLUGS, example: DEFAULT_APP })
  @IsOptional()
  @IsIn(APP_SLUGS, { message: APP_MESSAGE })
  app?: AppSlug;
}

// Ojo: con forbidNonWhitelisted (app.setup.ts) una clase de @Query() debe
// declarar TODOS los parámetros que acepta la ruta, no solo `app`.
