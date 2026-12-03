import { Prisma, TokenType } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { env } from '../../config/env';
import { sendMail } from '../../lib/mailer';
import { AppError } from '../../errors/appError';
import { generateToken, hashToken } from '../../utils/token';

/**
 * Undangan aktivasi akun: user menerima link via email lalu membuat password sendiri.
 * Dipakai untuk store admin yang dibuat super admin (dan nanti bisa dipakai untuk registrasi user).
 */
export const INVITATION_TTL_DAYS = 3;
const INVITATION_TTL_MS = INVITATION_TTL_DAYS * 24 * 60 * 60 * 1000;

const INVALID_LINK = 'Link tidak valid atau sudah digunakan';
const EXPIRED_LINK = `Link sudah kedaluwarsa (berlaku ${INVITATION_TTL_DAYS} hari). Minta super admin mengirim ulang undangan.`;

/**
 * Buat token undangan baru. Token lama yang belum dipakai langsung dinonaktifkan,
 * jadi hanya link di email terakhir yang berlaku.
 * Panggil di dalam transaksi bersama pembuatan/perubahan user.
 */
export async function createInvitation(tx: Prisma.TransactionClient, userId: string) {
  const now = new Date();
  await tx.userToken.updateMany({
    where: { userId, type: TokenType.VERIFY_EMAIL, usedAt: null },
    data: { usedAt: now },
  });

  const { token, tokenHash } = generateToken();
  const expiresAt = new Date(now.getTime() + INVITATION_TTL_MS);
  await tx.userToken.create({
    data: { userId, type: TokenType.VERIFY_EMAIL, tokenHash, expiresAt },
  });
  return { token, expiresAt };
}

export async function sendInvitationEmail(params: {
  to: string;
  name: string | null;
  storeName: string | null;
  token: string;
  expiresAt: Date;
}) {
  const link = `${env.FRONTEND_URL}/set-password?token=${encodeURIComponent(params.token)}`;
  const deadline = params.expiresAt.toLocaleString('id-ID', {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone: 'Asia/Jakarta',
  });
  const greeting = params.name ? `Halo ${escapeHtml(params.name)},` : 'Halo,';
  const store = params.storeName ? ` untuk toko <b>${escapeHtml(params.storeName)}</b>` : '';

  await sendMail({
    to: params.to,
    subject: 'Aktivasi akun Store Admin Nuvora',
    text: [
      params.name ? `Halo ${params.name},` : 'Halo,',
      '',
      `Anda ditambahkan sebagai Store Admin Nuvora${params.storeName ? ` untuk toko ${params.storeName}` : ''}.`,
      'Buat password Anda melalui link berikut:',
      link,
      '',
      `Link berlaku sampai ${deadline} WIB dan hanya bisa dipakai sekali.`,
    ].join('\n'),
    html: `
      <div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;color:#0f172a">
        <h2 style="color:#059669">Nuvora</h2>
        <p>${greeting}</p>
        <p>Anda ditambahkan sebagai <b>Store Admin</b>${store}. Klik tombol di bawah untuk membuat password akun Anda.</p>
        <p style="margin:28px 0">
          <a href="${link}" style="background:#059669;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none">Buat Password</a>
        </p>
        <p style="font-size:13px;color:#64748b">Link berlaku sampai <b>${deadline} WIB</b> dan hanya bisa dipakai sekali.
        Jika tombol tidak berfungsi, salin link ini ke browser:<br>${link}</p>
      </div>`,
  });
}

/** Cek link undangan sebelum form password ditampilkan. */
export async function getInvitation(token: string) {
  const record = await prisma.userToken.findUnique({
    where: { tokenHash: hashToken(token) },
    select: {
      type: true,
      usedAt: true,
      expiresAt: true,
      user: { select: { email: true, name: true, deletedAt: true } },
    },
  });
  if (!record || record.type !== TokenType.VERIFY_EMAIL || record.usedAt || record.user.deletedAt) {
    throw AppError.notFound(INVALID_LINK);
  }
  if (record.expiresAt <= new Date()) throw AppError.gone(EXPIRED_LINK);

  return { email: record.user.email, name: record.user.name, expiresAt: record.expiresAt };
}

/**
 * Pakai token untuk membuat password. Token ditandai terpakai secara atomik,
 * jadi dua request bersamaan dengan link yang sama tidak bisa sama-sama berhasil.
 */
export async function acceptInvitation(token: string, passwordHash: string) {
  const tokenHash = hashToken(token);
  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const claimed = await tx.userToken.updateMany({
      where: { tokenHash, type: TokenType.VERIFY_EMAIL, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    });
    if (claimed.count === 0) {
      await getInvitation(token); // lempar error yang tepat: tidak valid / kedaluwarsa
      throw AppError.notFound(INVALID_LINK);
    }

    const { userId } = await tx.userToken.findUniqueOrThrow({ where: { tokenHash }, select: { userId: true } });
    const user = await tx.user.update({
      where: { id: userId, deletedAt: null },
      data: { passwordHash, isVerified: true },
      select: { id: true, role: true },
    });
    return user;
  });
}

function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
