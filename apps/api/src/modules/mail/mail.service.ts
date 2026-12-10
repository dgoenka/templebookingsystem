import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import { isProduction } from '../../common/secrets.util';

/** Escapes user-controlled values interpolated into HTML email bodies. */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface SendMailOptions {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/**
 * Email delivery service using SMTP when configured (`SMTP_HOST`),
 * or logging + saving `.eml.json` files locally in development when SMTP is unconfigured.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: Transporter | null;
  private readonly fromAddress: string;
  private readonly adminPortalUrl: string;

  constructor(private readonly configService: ConfigService) {
    const host = this.configService.get<string>('SMTP_HOST')?.trim();
    const port = Number(this.configService.get<string>('SMTP_PORT', '587'));
    const user = this.configService.get<string>('SMTP_USER')?.trim();
    const pass = this.configService.get<string>('SMTP_PASS')?.trim();

    this.fromAddress =
      this.configService.get<string>('SMTP_FROM')?.trim() ||
      'Temple Events <noreply@templeevents.local>';
    this.adminPortalUrl =
      this.configService.get<string>('ADMIN_PORTAL_URL')?.trim()?.replace(/\/+$/, '') ||
      'http://localhost:5174';

    if (host) {
      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: user && pass ? { user, pass } : undefined,
        // Bounded waits: a dead SMTP server must never hang a request.
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 20_000,
      });
      this.logger.log(`SMTP mail transport configured (${host}:${port})`);
    } else {
      this.transporter = null;
      this.logger.warn(
        'SMTP_HOST not configured; emails will be logged and written to ./storage/emails.',
      );
    }
  }

  getAdminPortalUrl(): string {
    return this.adminPortalUrl;
  }

  async sendMail(options: SendMailOptions): Promise<void> {
    if (this.transporter) {
      await this.transporter.sendMail({
        from: this.fromAddress,
        to: options.to,
        subject: options.subject,
        text: options.text,
        html: options.html,
      });
      this.logger.log(`Sent email "${options.subject}" to ${options.to}`);
      return;
    }

    if (isProduction()) {
      // Fail closed: never log or persist token-bearing email bodies here.
      this.logger.error(
        `SMTP not configured in production; email "${options.subject}" to ${options.to} was NOT sent`,
      );
      throw new Error('SMTP is not configured');
    }

    // Local development fallback: log + write to ./storage/emails for easy inspection
    this.logger.log(`[DEV EMAIL] To: ${options.to} | Subject: ${options.subject}\n${options.text}`);
    try {
      const baseDir = this.configService.get<string>('LOCAL_STORAGE_PATH', './storage');
      const emailDir = path.resolve(baseDir, 'emails');
      await fs.mkdir(emailDir, { recursive: true });
      const safeTo = options.to.replace(/[^a-z0-9._-]/gi, '_');
      const filename = `${Date.now()}-${safeTo}.json`;
      await fs.writeFile(
        path.join(emailDir, filename),
        JSON.stringify(
          {
            from: this.fromAddress,
            to: options.to,
            subject: options.subject,
            text: options.text,
            html: options.html,
            createdAt: new Date().toISOString(),
          },
          null,
          2,
        ),
        'utf-8',
      );
    } catch (err) {
      this.logger.warn(`Failed to persist dev email copy: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async sendStaffInviteEmail(params: {
    to: string;
    fullName: string;
    roleLabel: string;
    invitedBy: string;
    resetToken: string;
  }): Promise<void> {
    const link = `${this.adminPortalUrl}/reset-password?token=${encodeURIComponent(params.resetToken)}&invite=1`;
    const subject = 'You are invited to the Temple Staff Portal';
    const text = [
      `Namaste ${params.fullName},`,
      '',
      `${params.invitedBy} has added you to the Temple Staff Portal as ${params.roleLabel}.`,
      `Your sign-in email is: ${params.to}`,
      '',
      'Set your password and activate your account using the link below (valid for 48 hours):',
      link,
      '',
      'If you were already given an initial password, you can sign in directly at:',
      this.adminPortalUrl,
    ].join('\n');

    const html = `
      <div style="font-family: sans-serif; line-height: 1.6; color: #231815;">
        <h2 style="color: #6B1D2F;">Welcome to Temple Staff Portal</h2>
        <p>Namaste ${escapeHtml(params.fullName)},</p>
        <p><strong>${escapeHtml(params.invitedBy)}</strong> has invited you as <strong>${escapeHtml(params.roleLabel)}</strong>.</p>
        <p>Your sign-in email: <code>${escapeHtml(params.to)}</code></p>
        <p>
          <a href="${link}" style="display:inline-block;padding:10px 18px;background:#6B1D2F;color:#fff;text-decoration:none;border-radius:6px;font-weight:bold;">
            Set Password &amp; Sign In
          </a>
        </p>
        <p style="font-size:12px;color:#5C4A44;">Or copy this link: ${link}</p>
      </div>
    `;

    await this.sendMail({ to: params.to, subject, text, html });
  }

  async sendPasswordResetEmail(params: {
    to: string;
    fullName: string;
    resetToken: string;
  }): Promise<void> {
    const link = `${this.adminPortalUrl}/reset-password?token=${encodeURIComponent(params.resetToken)}`;
    const subject = 'Temple Staff Portal — Password Recovery';
    const text = [
      `Namaste ${params.fullName},`,
      '',
      'We received a request to reset your Temple Staff Portal password.',
      'Use the link below to choose a new password (valid for 1 hour):',
      link,
      '',
      'If you did not request this, you can safely ignore this email.',
    ].join('\n');

    const html = `
      <div style="font-family: sans-serif; line-height: 1.6; color: #231815;">
        <h2 style="color: #6B1D2F;">Password Recovery</h2>
        <p>Namaste ${escapeHtml(params.fullName)},</p>
        <p>We received a request to reset your Temple Staff Portal password.</p>
        <p>
          <a href="${link}" style="display:inline-block;padding:10px 18px;background:#6B1D2F;color:#fff;text-decoration:none;border-radius:6px;font-weight:bold;">
            Reset Password
          </a>
        </p>
        <p style="font-size:12px;color:#5C4A44;">This link expires in 1 hour. Or copy: ${link}</p>
      </div>
    `;

    await this.sendMail({ to: params.to, subject, text, html });
  }
}
