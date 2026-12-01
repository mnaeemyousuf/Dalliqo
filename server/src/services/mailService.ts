import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../config/env';
import { logger } from '../config/logger';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
  /** Full From header (tenant sender name); defaults to MAIL_FROM. */
  from?: string;
}

/**
 * Outbox used when SMTP is not configured (development and tests only —
 * production refuses to start without SMTP_HOST). Tests read reset links here.
 */
export const devOutbox: MailMessage[] = [];

let transporter: Transporter | undefined;

function getTransporter(): Transporter | undefined {
  if (!env.SMTP_HOST) return undefined;
  transporter ??= nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT ?? 587,
    secure: env.SMTP_SECURE ?? false,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  });
  return transporter;
}

/** The address part of MAIL_FROM ("Name <a@b>" or "a@b"). */
const fromAddress = () => (/<([^>]+)>/.exec(env.MAIL_FROM)?.[1] ?? env.MAIL_FROM).trim();

export const mailService = {
  configured(): boolean {
    return !!env.SMTP_HOST;
  },

  /** Sender for a tenant: its white-label sender name with the platform's address (no spoofing of other domains). */
  fromFor(name?: string | null): string {
    const clean = (name ?? '').replace(/[\r\n"<>]/g, '').trim();
    return clean ? `"${clean}" <${fromAddress()}>` : env.MAIL_FROM;
  },

  async send(message: MailMessage): Promise<void> {
    const t = getTransporter();
    if (!t) {
      devOutbox.push(message);
      if (devOutbox.length > 100) devOutbox.shift();
      logger.info({ to: message.to, subject: message.subject }, 'SMTP not configured; message kept in dev outbox');
      if (env.NODE_ENV === 'development') logger.info(message.text);
      return;
    }
    await t.sendMail({ ...message, from: message.from ?? env.MAIL_FROM });
  },
};
