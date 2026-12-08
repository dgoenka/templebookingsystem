import { Body, Controller, Delete, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { FestivalPricingConfig } from '@garba/shared';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { JwtAuthGuard } from '../auth/guards/auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { FestivalConfigService } from './config.service';
import { UpdateFestivalConfigDto } from './dto/update-config.dto';

/**
 * Controller exposing configurable multi-event CMS, pricing, age bands, and dates.
 */
@ApiTags('Configuration')
@Controller('config')
export class FestivalConfigController {
  constructor(private readonly configService: FestivalConfigService) {}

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
}
