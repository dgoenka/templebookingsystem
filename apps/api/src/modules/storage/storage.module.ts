import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LocalStorageProvider } from './local-storage.provider';
import { StorageController } from './storage.controller';
import { STORAGE_PROVIDER } from './storage.interface';

/**
 * Global storage module that binds {@link STORAGE_PROVIDER} based on
 * the `STORAGE_PROVIDER` environment variable (`local` by default, or `s3`).
 */
@Global()
@Module({
  controllers: [StorageController],
  providers: [
    {
      provide: STORAGE_PROVIDER,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const provider = configService.get<string>('STORAGE_PROVIDER', 'local').toLowerCase();
        if (provider === 's3') {
          // Fail fast instead of silently "succeeding" against an in-memory
          // stub that loses every object on restart.
          throw new Error(
            'STORAGE_PROVIDER=s3 is not implemented in this build; set STORAGE_PROVIDER=local or provide a real S3 provider',
          );
        }
        const localPath = configService.get<string>('LOCAL_STORAGE_PATH', './storage');
        return new LocalStorageProvider(localPath);
      },
    },
  ],
  exports: [STORAGE_PROVIDER],
})
export class StorageModule {}
