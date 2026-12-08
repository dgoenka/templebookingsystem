import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FestivalConfigController } from './config.controller';
import { FestivalConfigService } from './config.service';
import { FestivalConfigEntity } from './entities/festival-config.entity';

/**
 * Module encapsulating configurable festival pricing and schedule rules.
 */
@Module({
  imports: [TypeOrmModule.forFeature([FestivalConfigEntity])],
  controllers: [FestivalConfigController],
  providers: [FestivalConfigService],
  exports: [FestivalConfigService],
})
export class FestivalConfigModule {}
