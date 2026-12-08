import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { FestivalPricingConfig } from '@garba/shared';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { JwtAuthGuard } from '../auth/guards/auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { FestivalConfigService } from './config.service';
import { UpdateFestivalConfigDto } from './dto/update-config.dto';

/**
 * Controller exposing configurable festival pricing, age bands, and dates.
 */
@ApiTags('Configuration')
@Controller('config')
export class FestivalConfigController {
  constructor(private readonly configService: FestivalConfigService) {}

  /**
   * Retrieves the active festival pricing, age thresholds, and schedule.
   */
  @Get()
  @ApiOperation({
    summary: 'Get active festival configuration',
    description:
      'Returns all configurable ticket prices, age thresholds, currency, and active festival dates.',
  })
  @ApiResponse({ status: 200, description: 'Active festival configuration returned.' })
  async getConfig(): Promise<FestivalPricingConfig> {
    return this.configService.getActiveConfig();
  }

  /**
   * Updates the active festival pricing, age thresholds, or dates (Admin only).
   */
  @Put()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('config:update')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Update festival configuration (requires config:update)',
    description:
      'Allows authorized organizers (Admin) to update ticket prices, age rules, or festival nights.',
  })
  @ApiResponse({ status: 200, description: 'Updated festival configuration.' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  @ApiResponse({ status: 403, description: 'Forbidden (missing config:update permission).' })
  async updateConfig(@Body() dto: UpdateFestivalConfigDto): Promise<FestivalPricingConfig> {
    return this.configService.updateConfig(dto);
  }
}
