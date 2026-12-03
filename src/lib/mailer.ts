import nodemailer from 'nodemailer';
import { env } from '../config/env';

type Mail = { to: string; subject: string; html: string; text: string };

const transporter = env.SMTP_HOST
  ? nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    })
  : null;

/**
 * Kirim email. Tanpa SMTP_HOST (development), isi email dicetak ke console
 * supaya link di dalamnya tetap bisa dibuka untuk testing.
 */
export async function sendMail(mail: Mail) {
  if (!transporter) {
    console.log(`\n📧 [EMAIL DEV] Ke: ${mail.to}\nSubjek: ${mail.subject}\n${mail.text}\n`);
    return;
  }
  await transporter.sendMail({ from: env.MAIL_FROM, ...mail });
}
