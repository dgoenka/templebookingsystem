import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { StaffUserEntity } from './entities/staff-user.entity';
import { JwtAuthGuard } from './guards/auth.guard';
import { PermissionsGuard } from './guards/permissions.guard';

/**
 * Global authentication & PBAC authorization module.
 */
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([StaffUserEntity])],
  controllers: [AuthController],
  providers: [AuthService, JwtAuthGuard, PermissionsGuard],
  exports: [AuthService, JwtAuthGuard, PermissionsGuard, TypeOrmModule],
})
export class AuthModule {}
