import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import { OptionalAppDto } from '../../apps/app-field';

/** GET /admin/offline-license-requests?status=&app= — sin `app`, todas las apps. */
export class ListOfflineLicenseRequestsQuery extends OptionalAppDto {
  @ApiProperty({ required: false, example: 'pending' })
  @IsOptional()
  @IsString()
  status?: string;
}
