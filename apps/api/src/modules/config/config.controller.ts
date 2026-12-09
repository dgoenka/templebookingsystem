import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Put,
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
import type { FestivalPricingConfig } from '@garba/shared';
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
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 10 * 1024 * 1024 },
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
    if (!file.mimetype.startsWith('image/')) {
      throw new BadRequestException('Only image files are allowed');
    }
    const ext = path.extname(file.originalname || '').toLowerCase() || '.jpg';
    const safeExt = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.svg'].includes(ext) ? ext : '.jpg';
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
  @ApiOperation({ summary: 'Get primary active festival configuration' })
  @ApiResponse({ status: 200, description: 'Active festival configuration returned.' })
  async getConfig(): Promise<FestivalPricingConfig> {
    return this.configService.getActiveConfig();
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
  @ApiOperation({ summary: 'List all published temple events for the customer homepage' })
  async listPublishedEvents(): Promise<FestivalPricingConfig[]> {
    return this.configService.listEvents(false);
  }

  @Get('events/all')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('config:read')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List all events including drafts for the Admin CMS' })
  async listAllEvents(): Promise<FestivalPricingConfig[]> {
    return this.configService.listEvents(true);
  }

  @Get('events/:slugOrId')
  @ApiOperation({ summary: 'Get a single event configuration by slug or ID' })
  async getEvent(@Param('slugOrId') slugOrId: string): Promise<FestivalPricingConfig> {
    return this.configService.getEventBySlugOrId(slugOrId);
  }

  @Post('events')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('config:update')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a new event with dates, products, and cost structure' })
  async createEvent(@Body() dto: UpdateFestivalConfigDto): Promise<FestivalPricingConfig> {
    return this.configService.createEvent(dto);
  }

  @Put('events/:id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('config:update')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update an existing event configuration' })
  async updateEvent(
    @Param('id') id: string,
    @Body() dto: UpdateFestivalConfigDto,
  ): Promise<FestivalPricingConfig> {
    return this.configService.updateEvent(id, dto);
  }

  @Delete('events/:id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('config:update')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Delete an event configuration' })
  async deleteEvent(@Param('id') id: string): Promise<{ deleted: true }> {
    return this.configService.deleteEvent(id);
  }

  @Post('events/:id/duplicate')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('config:update')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Duplicate an event with fresh IDs and a Copy title suffix' })
  async duplicateEvent(@Param('id') id: string): Promise<FestivalPricingConfig> {
    return this.configService.duplicateEvent(id);
  }

  @Patch('events/:id/days/:dayId/check-in')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('config:update')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Open or close an event day for gate check-in' })
  async toggleDayCheckIn(
    @Param('id') id: string,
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
    @Param('id') id: string,
    @Param('productId') productId: string,
    @Body() dto: ToggleOpenDto,
  ): Promise<FestivalPricingConfig> {
    return this.configService.setProductDistributionOpen(id, productId, dto.isOpen);
  }
}
