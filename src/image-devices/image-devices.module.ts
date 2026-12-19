import { Module } from '@nestjs/common';
import { ImageDevicesController } from './image-devices.controller';
import { ImageDevicesClient } from './image-devices.client';
import { PlatformAdminGuard } from '../common/guards/platform-admin.guard';

@Module({
  controllers: [ImageDevicesController],
  providers: [ImageDevicesClient, PlatformAdminGuard],
})
export class ImageDevicesModule {}
