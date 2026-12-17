import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import { OptionalAppDto } from '../../apps/app-field';

/** GET /admin/demo-requests?contacted=&app= — sin `app`, todas las apps. */
export class ListDemoRequestsQuery extends OptionalAppDto {
  @ApiProperty({ required: false, example: 'false' })
  @IsOptional()
  @IsString()
  contacted?: string;
}
