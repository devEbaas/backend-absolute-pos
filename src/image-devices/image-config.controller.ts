import { Controller, Get, Header } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { minutes } from '@nestjs/throttler';
import { ThrottleByIp } from '../common/throttle/throttle';

const cleanUrl = (value?: string) => (value ?? '').trim().replace(/\/+$/, '');

// Direcciones del servicio de imágenes, para que nadie las escriba a mano en
// cada caja. Público a propósito: también lo piden las cajas sin emparejar, y
// solo entrega direcciones. NUNCA agregar aquí códigos de activación, el PIN
// ni IMAGES_ADMIN_API_KEY.
//
// Una variable sin configurar viaja como '' y el POS conserva la que ya tenía.
@ApiTags('image-config')
@Controller('image-config')
export class ImageConfigController {
  @Get()
  @Header('Cache-Control', 'public, max-age=300')
  @ThrottleByIp(60, minutes(1))
  get() {
    return {
      publicBaseUrl: cleanUrl(process.env.IMAGES_PUBLIC_BASE_URL),
      workerUrl: cleanUrl(process.env.IMAGES_WORKER_URL),
    };
  }
}
