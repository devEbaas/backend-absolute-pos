import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { APP_SLUGS, type AppSlug } from '../../apps/apps.catalog';

/** POST /admin/offline-license-requests/:id/app — a qué app pertenece. */
export class MoveOfflineLicenseRequestDto {
  @ApiProperty({ enum: APP_SLUGS, example: 'absolute-comanda' })
  @IsIn(APP_SLUGS, {
    message: `app debe ser una de: ${APP_SLUGS.join(', ')}`,
  })
  app: AppSlug;
}
