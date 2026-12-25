import { Module } from '@nestjs/common';
import { ImageConfigController } from './image-config.controller';
import { ImageDevicesController } from './image-devices.controller';
import { ImageDevicesClient } from './image-devices.client';
import { PlatformAdminGuard } from '../common/guards/platform-admin.guard';

@Module({
  controllers: [ImageDevicesController, ImageConfigController],
  providers: [ImageDevicesClient, PlatformAdminGuard],
})
export class ImageDevicesModule {}
