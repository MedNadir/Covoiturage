import {
  BadRequestException,
  Controller,
  Get,
  GoneException,
  Param,
  Query,
  Res,
  ServiceUnavailableException,
} from '@nestjs/common';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { Public } from '../common/decorators/public.decorator';
import { GeocodingService } from './geocoding.service';
import {
  GeocodingSuggestQueryDto,
  GeocodingReverseQueryDto,
  GeocodingSuggestionDto,
} from './dto/geocoding.dto';

@Public()
@Throttle({ geocoding: { limit: 60, ttl: 60 } })
@Controller('geocoding')
export class GeocodingController {
  constructor(private readonly geocodingService: GeocodingService) {}

  @Get('suggest')
  async suggest(@Query('q') query?: string): Promise<GeocodingSuggestionDto[]> {
    if (!query?.trim()) {
      throw new BadRequestException('Le parametre q est requis.');
    }

    const dto: GeocodingSuggestQueryDto = { q: query.trim() };
    this.validateDto(dto);

    return this.geocodingService.suggest(dto.q);
  }

  @Get('reverse')
  async reverse(
    @Query('lat') lat?: string,
    @Query('lon') lon?: string,
  ): Promise<string> {
    const latitude = lat ? Number(lat) : NaN;
    const longitude = lon ? Number(lon) : NaN;

    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      throw new BadRequestException(
        'Les parametres lat et lon doivent etre des nombres valides.',
      );
    }

    const dto: GeocodingReverseQueryDto = { lat: latitude, lon: longitude };
    this.validateDto(dto);

    return this.geocodingService.reverse(longitude, latitude);
  }

  @Get('route')
  async getRoute(
    @Query('departureLat') departureLat?: string,
    @Query('departureLng') departureLng?: string,
    @Query('arrivalLat') arrivalLat?: string,
    @Query('arrivalLng') arrivalLng?: string,
  ): Promise<{ distance: number; duration: number } | null> {
    const dLat = Number(departureLat);
    const dLng = Number(departureLng);
    const aLat = Number(arrivalLat);
    const aLng = Number(arrivalLng);

    if (
      !Number.isFinite(dLat) ||
      !Number.isFinite(dLng) ||
      !Number.isFinite(aLat) ||
      !Number.isFinite(aLng)
    ) {
      throw new BadRequestException('Coordonnées invalides');
    }

    return this.geocodingService.getRoute(dLat, dLng, aLat, aLng);
  }

  @Get('geometry')
  async getGeometry(
    @Query('departureLat') departureLat?: string,
    @Query('departureLng') departureLng?: string,
    @Query('arrivalLat') arrivalLat?: string,
    @Query('arrivalLng') arrivalLng?: string,
  ): Promise<any> {
    const dLat = Number(departureLat);
    const dLng = Number(departureLng);
    const aLat = Number(arrivalLat);
    const aLng = Number(arrivalLng);

    if (
      !Number.isFinite(dLat) ||
      !Number.isFinite(dLng) ||
      !Number.isFinite(aLat) ||
      !Number.isFinite(aLng)
    ) {
      throw new BadRequestException('Coordonnées invalides');
    }

    return this.geocodingService.getRouteGeometry(dLng, dLat, aLng, aLat);
  }

  @Get('static-map')
  async getStaticMap(
  ): Promise<{ mapUrl: string }> {
    throw new GoneException(
      'Endpoint static-map desactive pour raisons de securite',
    );
  }

  // Une carte Leaflet charge un burst de tuiles a l'ouverture.
  // On garde le throttle geocoding, mais avec une limite adaptee pour cet endpoint.
  @SkipThrottle({ default: true, auth: true, webhook: true })
  @Throttle({ geocoding: { limit: 600, ttl: 60 } })
  @Get('tiles/:z/:x/:y')
  async getMapTile(
    @Param('z') z: string,
    @Param('x') x: string,
    @Param('y') y: string,
    @Res() res: Response,
  ): Promise<void> {
    const zoom = Number(z);
    const tileX = Number(x);
    const tileY = Number(y);

    if (
      !Number.isInteger(zoom) ||
      !Number.isInteger(tileX) ||
      !Number.isInteger(tileY) ||
      zoom < 0 ||
      tileX < 0 ||
      tileY < 0
    ) {
      throw new BadRequestException('Coordonnees de tuile invalides');
    }

    const tile = await this.geocodingService.getMapTile(zoom, tileX, tileY);
    if (!tile) {
      throw new ServiceUnavailableException('Tuile cartographique indisponible');
    }

    res.setHeader('Content-Type', tile.contentType);
    res.setHeader('Cache-Control', tile.cacheControl);
    res.send(tile.buffer);
  }

  private validateDto(dto: unknown): void {
    if (!dto || typeof dto !== 'object' || Object.keys(dto).length === 0) {
      throw new BadRequestException('Donnees invalides.');
    }
  }
}
