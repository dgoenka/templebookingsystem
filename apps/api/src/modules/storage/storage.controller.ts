import { Controller, Get, Inject, NotFoundException, Param, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import * as path from 'node:path';
import { STORAGE_PROVIDER, type IStorageProvider } from './storage.interface';

const MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
};

@ApiTags('Storage')
@Controller('storage')
export class StorageController {
  constructor(
    @Inject(STORAGE_PROVIDER)
    private readonly storageProvider: IStorageProvider,
  ) {}

  @Get('events/:filename')
  @ApiOperation({ summary: 'Serve uploaded event image' })
  async getEventImage(
    @Param('filename') filename: string,
    @Res() res: Response,
  ): Promise<void> {
    const safeName = path.basename(filename);
    const data = await this.storageProvider.getObject(`events/${safeName}`);
    if (!data) {
      throw new NotFoundException('Image not found');
    }
    const ext = path.extname(safeName).toLowerCase();
    res.setHeader('Content-Type', MIME_BY_EXT[ext] ?? 'application/octet-stream');
    res.setHeader('Cache-Control', 'public, max-age=31536000');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // Uploaded assets are untrusted content: never let them execute script
    // in this origin (legacy SVGs included).
    res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'");
    res.send(data);
  }
}
