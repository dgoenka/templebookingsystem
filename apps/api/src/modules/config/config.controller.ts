import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiResponse, ApiTags } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';
import * as crypto from 'node:crypto';
import * as path from 'node:path';
import {
  resolveLocalizedEventConfig,
  SUPPORTED_LOCALES,
  type FestivalPricingConfig,
} from '@garba/shared';
import { RateLimit } from '../../common/rate-limit.decorator';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { JwtAuthGuard } from '../auth/guards/auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { STORAGE_PROVIDER, type IStorageProvider } from '../storage/storage.interface';
import { FestivalConfigService } from './config.service';
import { UpdateFestivalConfigDto } from './dto/update-config.dto';

export class ToggleOpenDto {
  @ApiProperty({ example: true })
  @IsBoolean()
  isOpen: boolean;
}

/**
 * Controller exposing configurable multi-event CMS, pricing, age bands, and dates.
 */
@ApiTags('Configuration')
@Controller('config')
export class FestivalConfigController {
  constructor(
    private readonly configService: FestivalConfigService,
    private readonly envConfig: ConfigService,
    @Inject(STORAGE_PROVIDER)
    private readonly storageProvider: IStorageProvider,
  ) {}

  @Post('events/upload-image')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('config:update')
  @RateLimit({ limit: 20, windowMs: 60_000 })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Upload an event image and return its absolute URL' })
  async uploadEventImage(
    @UploadedFile() file?: Express.Multer.File,
  ): Promise<{ url: string }> {
    if (!file) {
      throw new BadRequestException('Image file is required');
    }
    if (!file.mimetype.startsWith('image/') || file.mimetype === 'image/svg+xml') {
      throw new BadRequestException('Only raster image files are allowed (no SVG)');
    }
    const ext = path.extname(file.originalname || '').toLowerCase() || '.jpg';
    if (ext === '.svg') {
      throw new BadRequestException('SVG uploads are not allowed');
    }
    const safeExt = ['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext) ? ext : '.jpg';
    if (!this.hasImageMagicBytes(file.buffer, safeExt)) {
      throw new BadRequestException('Uploaded file content does not match an allowed image type');
    }
    const filename = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}${safeExt}`;
    await this.storageProvider.putObject(`events/${filename}`, file.buffer, file.mimetype);

    const apiPublicUrl =
      this.envConfig.get<string>('API_PUBLIC_URL')?.trim()?.replace(/\/+$/, '') ||
      `http://localhost:${this.envConfig.get<string>('API_PORT', '3001')}`;
    return {
      url: `${apiPublicUrl}/api/storage/events/${filename}`,
    };
  }

  @Get()
  @Header('Cache-Control', 'public, max-age=60')
  @ApiOperation({ summary: 'Get primary active festival configuration' })
  @ApiResponse({ status: 200, description: 'Active festival configuration returned.' })
  async getConfig(@Query('locale') locale?: string): Promise<FestivalPricingConfig> {
    return this.projectPublic(await this.configService.getActiveConfig(), locale);
  }

  /**
   * With a supported `?locale=`, resolves CMS text to that locale and drops
   * the full translations map + internal fields from the payload.
   */
  private projectPublic(
    config: FestivalPricingConfig,
    locale?: string,
  ): FestivalPricingConfig {
    if (!locale || !SUPPORTED_LOCALES.some((l) => l.code === locale)) {
      return config;
    }
    const resolved = resolveLocalizedEventConfig(config, locale);
    const { translations: _translations, ...publicConfig } = resolved as FestivalPricingConfig & {
      idempotencyKey?: string;
    };
    delete (publicConfig as { idempotencyKey?: string }).idempotencyKey;
    return publicConfig;
  }

  @Put()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('config:update')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update primary festival configuration (requires config:update)' })
  async updateConfig(@Body() dto: UpdateFestivalConfigDto): Promise<FestivalPricingConfig> {
    return this.configService.updateConfig(dto);
  }

  @Get('events')
  @Header('Cache-Control', 'public, max-age=60')
  @ApiOperation({ summary: 'List all published temple events for the customer homepage' })
  async listPublishedEvents(
    @Query('locale') locale?: string,
  ): Promise<FestivalPricingConfig[]> {
    const events = await this.configService.listEvents(false);
    return events.map((event) => this.projectPublic(event, locale));
  }

  @Get('events/all')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('config:read')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List all events including drafts for the Admin CMS' })
  async listAllEvents(): Promise<FestivalPricingConfig[]> {
    return this.configService.listEvents(true);
  }

  @Get('events/by-id/:id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('config:read')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get any event (incl. drafts) by ID for the Admin CMS' })
  async getEventById(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<FestivalPricingConfig> {
    return this.configService.getEventBySlugOrId(id);
  }

  @Get('events/:slugOrId')
  @Header('Cache-Control', 'public, max-age=60')
  @ApiOperation({ summary: 'Get a single published event configuration by slug or ID' })
  async getEvent(
    @Param('slugOrId') slugOrId: string,
    @Query('locale') locale?: string,
  ): Promise<FestivalPricingConfig> {
    const event = await this.configService.getEventBySlugOrId(slugOrId, {
      requirePublished: true,
    });
    return this.projectPublic(event, locale);
  }

  @Post('events')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('config:update')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a new event with dates, products, and cost structure' })
  async createEvent(
    @Body() dto: UpdateFestivalConfigDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ): Promise<FestivalPricingConfig> {
    return this.configService.createEvent(dto, idempotencyKey);
  }

  @Put('events/:id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('config:update')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update an existing event configuration' })
  async updateEvent(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateFestivalConfigDto,
  ): Promise<FestivalPricingConfig> {
    return this.configService.updateEvent(id, dto);
  }

  @Delete('events/:id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('config:update')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Delete an event configuration' })
  async deleteEvent(@Param('id', ParseUUIDPipe) id: string): Promise<{ deleted: true }> {
    return this.configService.deleteEvent(id);
  }

  @Post('events/:id/duplicate')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('config:update')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Duplicate an event with fresh IDs and a Copy title suffix' })
  async duplicateEvent(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('idempotency-key') idempotencyKey?: string,
  ): Promise<FestivalPricingConfig> {
    return this.configService.duplicateEvent(id, idempotencyKey);
  }

  @Patch('events/:id/days/:dayId/check-in')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('config:update')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Open or close an event day for gate check-in' })
  async toggleDayCheckIn(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('dayId') dayId: string,
    @Body() dto: ToggleOpenDto,
  ): Promise<FestivalPricingConfig> {
    return this.configService.setDayCheckInOpen(id, dayId, dto.isOpen);
  }

  @Patch('events/:id/products/:productId/distribution')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('config:update')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Open or close an event product for gate distribution' })
  async toggleProductDistribution(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('productId') productId: string,
    @Body() dto: ToggleOpenDto,
  ): Promise<FestivalPricingConfig> {
    return this.configService.setProductDistributionOpen(id, productId, dto.isOpen);
  }
  /** Minimal magic-byte sniffing so renamed/non-image uploads are rejected. */
  private hasImageMagicBytes(buffer: Buffer, ext: string): boolean {
    if (!buffer || buffer.length < 4) return false;
    if (ext === '.jpg' || ext === '.jpeg') {
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    }
    if (ext === '.png') {
      return (
        buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47
      );
    }
    if (ext === '.gif') {
      return buffer.subarray(0, 4).toString('ascii') === 'GIF8';
    }
    if (ext === '.webp') {
      return (
        buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buffer.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    }
    return false;
  }
}
