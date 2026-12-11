import { execFile } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { promisify } from 'node:util';
import { Inject, Injectable, Logger, NotImplementedException, NotFoundException, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import type { BookingRecord } from '@garba/shared';
import { createSolidPng } from '../../common/png.util';
import { createStoredZip } from '../../common/zip.util';
import { FestivalConfigService } from '../config/config.service';
import { STORAGE_PROVIDER, type IStorageProvider } from '../storage/storage.interface';
import { BookingEntity } from './entities/booking.entity';
import { Repository } from 'typeorm';

const execFileAsync = promisify(execFile);

function base64Url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/**
 * Generates mobile wallet passes for a booking:
 * - Apple Wallet `.pkpass` (zip bundle signed with the Pass Type ID cert
 *   via `openssl smime`), enabled when APPLE_* env vars are configured.
 * - Google Wallet "Save to Google Wallet" JWT (RS256 service-account
 *   signed), enabled when GOOGLE_WALLET_* env vars are configured.
 * Unconfigured platforms return 501 with setup guidance instead of a
 * broken download.
 */
@Injectable()
export class WalletService {
  private readonly logger = new Logger(WalletService.name);

  constructor(
    @InjectRepository(BookingEntity)
    private readonly bookingRepo: Repository<BookingEntity>,
    private readonly configService: FestivalConfigService,
    private readonly envConfig: ConfigService,
    // Optional only so unit tests can construct the service bare; Nest
    // always resolves the global provider in production.
    @Optional()
    @Inject(STORAGE_PROVIDER)
    private readonly storageProvider?: IStorageProvider,
  ) {}

  private async loadBooking(confirmationCode: string): Promise<{
    record: BookingRecord;
    festivalName: string;
  }> {
    const normalized = confirmationCode.trim().toUpperCase();
    const booking =
      normalized.length <= 24
        ? await this.bookingRepo.findOne({ where: { confirmationCode: normalized } })
        : null;
    if (!booking) {
      throw new NotFoundException('Booking not found');
    }
    let festivalName = 'Temple Festival';
    try {
      const config = booking.eventId
        ? await this.configService.getEventBySlugOrId(booking.eventId)
        : await this.configService.getActiveConfig();
      festivalName = config.festivalName;
    } catch {
      // Keep generic title for legacy/orphaned bookings.
    }
    return { record: booking.toRecord(), festivalName };
  }

  private money(record: BookingRecord, amount: number): string {
    return `${amount.toFixed(2)} ${record.pricing.currency}`;
  }

  /**
   * Hosted wallet-pass fallback (WalletWallet API): used only when our own
   * Apple certs / Google issuer are not configured. Signs with the vendor's
   * certificates on their free tier (1,000 passes/month); own certs always
   * take precedence when present. Returns the vendor response verbatim.
   */
  /** In-flight WalletWallet creations by confirmation code (dedupe). */
  private readonly walletPassInflight = new Map<
    string,
    Promise<{ applePass?: string; googleSaveUrl?: string }>
  >();

  private walletCacheKey(confirmationCode: string): string {
    return `wallets/${confirmationCode}.json`;
  }

  /**
   * A booking's wallet artifacts never change after confirmation (orders
   * are immutable), so the vendor pass is created once per booking and
   * cached in storage; repeat Apple/Google downloads reuse it without
   * another vendor API call (each creation counts toward the quota).
   */
  private async createWalletWalletPassCached(
    record: BookingRecord,
    festivalName: string,
  ): Promise<{ applePass?: string; googleSaveUrl?: string }> {
    const code = record.confirmationCode;
    if (this.storageProvider) {
      try {
        const raw = await this.storageProvider.getObject(this.walletCacheKey(code));
        if (raw) {
          const parsed = JSON.parse(raw.toString('utf8')) as {
            applePass?: unknown;
            googleSaveUrl?: unknown;
          };
          const applePass =
            typeof parsed.applePass === 'string' && parsed.applePass ? parsed.applePass : undefined;
          const googleSaveUrl =
            typeof parsed.googleSaveUrl === 'string' && parsed.googleSaveUrl
              ? parsed.googleSaveUrl
              : undefined;
          if (applePass || googleSaveUrl) return { applePass, googleSaveUrl };
        }
      } catch {
        // Cache read failures must not block pass generation.
      }
    }
    const inflight = this.walletPassInflight.get(code);
    if (inflight) return inflight;
    const promise = this.createWalletWalletPass(record, festivalName)
      .then(async (created) => {
        if (this.storageProvider) {
          try {
            await this.storageProvider.putObject(
              this.walletCacheKey(code),
              JSON.stringify(created),
            );
          } catch (err) {
            this.logger.warn(
              `Failed to cache wallet pass for ${code}: ${err instanceof Error ? err.message : String(err)}`,
            );
          }
        }
        return created;
      })
      .finally(() => {
        this.walletPassInflight.delete(code);
      });
    this.walletPassInflight.set(code, promise);
    return promise;
  }

  private walletWalletApiKey(): string | undefined {
    return this.envConfig.get<string>('WALLETWALLET_API_KEY')?.trim() || undefined;
  }

  private async createWalletWalletPass(
    record: BookingRecord,
    festivalName: string,
  ): Promise<{ applePass?: string; googleSaveUrl?: string }> {
    const apiKey = this.walletWalletApiKey();
    if (!apiKey) throw new Error('WalletWallet API is not configured');
    const baseUrl = (
      this.envConfig.get<string>('WALLETWALLET_BASE_URL')?.trim() ||
      'https://api.walletwallet.dev'
    ).replace(/\/+$/, '');
    const itemLines = record.pricing.lineItems.map(
      (item) =>
        `${item.productName ?? item.key}${item.dayLabel ? ` (${item.dayLabel})` : ''} x${item.quantity} — ${this.money(record, item.subtotal)}`,
    );
    const response = await fetch(`${baseUrl}/api/passes`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        barcodeValue: record.confirmationCode,
        barcodeFormat: 'QR',
        barcodeAltText: record.confirmationCode,
        logoText: festivalName,
        organizationName: festivalName,
        description: 'Temple booking pass',
        colorPreset: 'red',
        primaryFields: [
          { label: 'Confirmation Code', value: record.confirmationCode },
        ],
        secondaryFields: [
          { label: 'Status', value: record.status.replace(/_/g, ' ') },
          { label: 'Total', value: this.money(record, record.pricing.totalAmount) },
        ],
        backFields: [
          { label: 'Guest', value: record.payer.fullName },
          { label: 'Email', value: record.payer.email },
          ...itemLines.map((line) => ({ label: 'Item', value: line })),
          { label: 'Note', value: 'All bookings are non-refundable.' },
          {
            label: 'At the gate',
            value: 'Show this pass or your confirmation code at the temple entrance.',
          },
        ],
      }),
    });
    if (!response.ok) {
      throw new Error(`WalletWallet pass creation failed with HTTP ${response.status}`);
    }
    return (await response.json()) as { applePass?: string; googleSaveUrl?: string };
  }

  /**
   * Builds a signed Apple Wallet pass (`.pkpass` bytes).
   * Requires: APPLE_PASS_TYPE_ID, APPLE_TEAM_ID, APPLE_PASS_CERT_PATH,
   * APPLE_PASS_KEY_PATH, APPLE_WWDR_CERT_PATH.
   */
  async getApplePass(confirmationCode: string): Promise<Buffer> {
    const passTypeId = this.envConfig.get<string>('APPLE_PASS_TYPE_ID')?.trim();
    const teamId = this.envConfig.get<string>('APPLE_TEAM_ID')?.trim();
    const certPath = this.envConfig.get<string>('APPLE_PASS_CERT_PATH')?.trim();
    const keyPath = this.envConfig.get<string>('APPLE_PASS_KEY_PATH')?.trim();
    const wwdrPath = this.envConfig.get<string>('APPLE_WWDR_CERT_PATH')?.trim();
    const ownAppleCertsConfigured = Boolean(
      passTypeId && teamId && certPath && keyPath && wwdrPath,
    );
    if (!ownAppleCertsConfigured && !this.walletWalletApiKey()) {
      throw new NotImplementedException(
        'Apple Wallet is not configured on this server (set APPLE_PASS_TYPE_ID, APPLE_TEAM_ID, APPLE_PASS_CERT_PATH, APPLE_PASS_KEY_PATH, APPLE_WWDR_CERT_PATH, or WALLETWALLET_API_KEY)',
      );
    }

    const { record, festivalName } = await this.loadBooking(confirmationCode);

    if (!ownAppleCertsConfigured) {
      try {
        const created = await this.createWalletWalletPassCached(record, festivalName);
        if (!created.applePass) throw new Error('WalletWallet response missing applePass');
        return Buffer.from(created.applePass, 'base64');
      } catch (error) {
        this.logger.error(
          'WalletWallet Apple pass creation failed',
          error instanceof Error ? error.stack : String(error),
        );
        throw new NotImplementedException(
          'Apple Wallet pass could not be generated (wallet service error). Please use the PDF receipt instead.',
        );
      }
    }
    const itemLines = record.pricing.lineItems.map(
      (item) =>
        `${item.productName ?? item.key}${item.dayLabel ? ` (${item.dayLabel})` : ''} x${item.quantity} — ${this.money(record, item.subtotal)}`,
    );

    const pass = {
      formatVersion: 1,
      passTypeIdentifier: passTypeId,
      serialNumber: record.confirmationCode,
      teamIdentifier: teamId,
      organizationName: festivalName,
      description: 'Temple booking pass',
      logoText: festivalName,
      foregroundColor: 'rgb(255, 255, 255)',
      backgroundColor: 'rgb(107, 29, 47)',
      labelColor: 'rgb(255, 213, 79)',
      suppressStripShadow: true,
      generic: {
        primaryFields: [
          { key: 'code', label: 'Confirmation Code', value: record.confirmationCode },
        ],
        secondaryFields: [
          { key: 'status', label: 'Status', value: record.status.replace(/_/g, ' ') },
          { key: 'total', label: 'Total', value: this.money(record, record.pricing.totalAmount) },
        ],
        auxiliaryFields: [
          { key: 'guest', label: 'Guest', value: record.payer.fullName },
          { key: 'email', label: 'Email', value: record.payer.email },
        ],
        backFields: [
          ...itemLines.map((line, idx) => ({
            key: `item-${idx}`,
            label: 'Item',
            value: line,
          })),
          { key: 'note', label: 'Note', value: 'All bookings are non-refundable.' },
          {
            key: 'help',
            label: 'At the gate',
            value: 'Show this pass or your confirmation code at the temple entrance.',
          },
        ],
      },
      barcodes: [
        {
          message: record.confirmationCode,
          format: 'PKBarcodeFormatQR',
          messageEncoding: 'iso-8859-1',
          altText: record.confirmationCode,
        },
      ],
    };

    const brandColor: [number, number, number] = [107, 29, 47];
    const files: Record<string, Buffer> = {
      'pass.json': Buffer.from(JSON.stringify(pass), 'utf8'),
      'icon.png': createSolidPng(29, brandColor),
      'icon@2x.png': createSolidPng(58, brandColor),
      'icon@3x.png': createSolidPng(87, brandColor),
    };

    const manifest: Record<string, string> = {};
    for (const [name, data] of Object.entries(files)) {
      manifest[name] = crypto.createHash('sha1').update(data).digest('hex');
    }
    files['manifest.json'] = Buffer.from(JSON.stringify(manifest), 'utf8');

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pkpass-'));
    try {
      for (const [name, data] of Object.entries(files)) {
        await fs.writeFile(path.join(tmpDir, name), data);
      }
      await execFileAsync('openssl', [
        'smime',
        '-sign',
        '-binary',
        '-in',
        'manifest.json',
        '-signer',
        certPath!,
        '-inkey',
        keyPath!,
        '-certfile',
        wwdrPath!,
        '-outform',
        'DER',
        '-out',
        'signature',
      ], { cwd: tmpDir });
      const signature = await fs.readFile(path.join(tmpDir, 'signature'));
      files['signature'] = signature;
    } catch (error) {
      this.logger.error(
        'Apple pass signing failed',
        error instanceof Error ? error.stack : String(error),
      );
      throw new NotImplementedException(
        'Apple Wallet pass could not be generated (signing failed). Please use the PDF receipt instead.',
      );
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
    }

    return createStoredZip(
      Object.entries(files).map(([name, data]) => ({ name, data })),
    );
  }

  /**
   * Builds a Google Wallet "Save to Google Wallet" URL (signed JWT).
   * Requires: GOOGLE_WALLET_ISSUER_ID, GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL,
   * GOOGLE_WALLET_PRIVATE_KEY.
   */
  async getGoogleWalletSaveUrl(confirmationCode: string): Promise<{ saveUrl: string }> {
    const issuerId = this.envConfig.get<string>('GOOGLE_WALLET_ISSUER_ID')?.trim();
    const serviceAccountEmail = this.envConfig
      .get<string>('GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL')
      ?.trim();
    const privateKeyRaw = this.envConfig.get<string>('GOOGLE_WALLET_PRIVATE_KEY')?.trim();
    const ownGoogleIssuerConfigured = Boolean(
      issuerId && serviceAccountEmail && privateKeyRaw,
    );
    if (!ownGoogleIssuerConfigured && !this.walletWalletApiKey()) {
      throw new NotImplementedException(
        'Google Wallet is not configured on this server (set GOOGLE_WALLET_ISSUER_ID, GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL, GOOGLE_WALLET_PRIVATE_KEY, or WALLETWALLET_API_KEY)',
      );
    }

    const { record, festivalName } = await this.loadBooking(confirmationCode);

    if (!ownGoogleIssuerConfigured) {
      try {
        const created = await this.createWalletWalletPassCached(record, festivalName);
        if (!created.googleSaveUrl) throw new Error('WalletWallet response missing googleSaveUrl');
        return { saveUrl: created.googleSaveUrl };
      } catch (error) {
        this.logger.error(
          'WalletWallet Google pass creation failed',
          error instanceof Error ? error.stack : String(error),
        );
        throw new NotImplementedException(
          'Google Wallet link could not be generated (wallet service error). Please use the PDF receipt instead.',
        );
      }
    }
    const privateKey = privateKeyRaw!.replace(/\\n/g, '\n');
    const itemLines = record.pricing.lineItems
      .map(
        (item) =>
          `${item.productName ?? item.key}${item.dayLabel ? ` (${item.dayLabel})` : ''} x${item.quantity} — ${this.money(record, item.subtotal)}`,
      )
      .join('\n');

    const classId = `${issuerId}.temple_booking_pass`;
    const objectId = `${issuerId}.${record.confirmationCode}`;
    const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const payload = {
      iss: serviceAccountEmail,
      aud: 'google',
      typ: 'savetowallet',
      iat: Math.floor(Date.now() / 1000),
      payload: {
        genericClass: {
          id: classId,
          classId,
          hexBackgroundColor: '#6b1d2f',
          reviewStatus: 'UNDER_REVIEW',
        },
        genericObject: {
          id: objectId,
          classId,
          state: record.status === 'PAID' ? 'ACTIVE' : 'EXPIRED',
          hexBackgroundColor: '#6b1d2f',
          cardTitle: { defaultMessage: { text: festivalName } },
          subheader: { defaultMessage: { text: record.status.replace(/_/g, ' ') } },
          header: {
            defaultMessage: { text: this.money(record, record.pricing.totalAmount) },
          },
          textModulesData: [
            {
              id: 'code',
              header: 'Confirmation Code',
              body: record.confirmationCode,
            },
            { id: 'guest', header: 'Guest', body: record.payer.fullName },
            ...(itemLines
              ? [{ id: 'items', header: 'Items', body: itemLines }]
              : []),
            {
              id: 'note',
              header: 'Note',
              body: 'All bookings are non-refundable. Show this code at the temple gate.',
            },
          ],
          barcode: {
            type: 'QR_CODE',
            value: record.confirmationCode,
            alternateText: record.confirmationCode,
          },
        },
      },
    };
    const signingInput = `${header}.${base64Url(JSON.stringify(payload))}`;
    const signer = crypto.createSign('RSA-SHA256');
    signer.update(signingInput);
    const signature = signer.sign(privateKey);
    const jwt = `${signingInput}.${base64Url(signature)}`;
    return { saveUrl: `https://pay.google.com/gpay/save/${jwt}` };
  }
}
