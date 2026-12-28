import bcrypt from 'bcrypt';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../errors/appError';
import { signAccessToken } from '../../utils/jwt';
import { acceptInvitation } from './invitation.service';
import { deleteImage, saveImage } from '../../lib/storage';
import type { LoginInput, SetPasswordInput } from './auth.schema';

/** Field user yang aman dikirim ke client (tanpa passwordHash). */
const publicUserSelect = {
  id: true,
  email: true,
  name: true,
  avatarUrl: true,
  role: true,
  isVerified: true,
  referralCode: true,
  store: { select: { id: true, name: true } },
} as const;

export async function login({ email, password }: LoginInput) {
  const user = await prisma.user.findFirst({
    where: { email, deletedAt: null },
    select: { id: true, role: true, passwordHash: true },
  });

  // Pesan sengaja dibuat sama agar tidak membocorkan email mana yang terdaftar.
  const invalid = AppError.unauthorized('Email atau password salah');
  if (!user?.passwordHash) throw invalid;

  const match = await bcrypt.compare(password, user.passwordHash);
  if (!match) throw invalid;

  const token = signAccessToken({ sub: user.id, role: user.role });
  const profile = await getProfile(user.id);
  return { token, user: profile };
}

/** Buat password dari link undangan, lalu langsung login. */
export async function setPassword({ token, password }: SetPasswordInput) {
  const user = await acceptInvitation(token, await bcrypt.hash(password, 10));
  const accessToken = signAccessToken({ sub: user.id, role: user.role });
  return { token: accessToken, user: await getProfile(user.id) };
}

export async function getProfile(userId: string) {
  const user = await prisma.user.findFirst({
    where: { id: userId, deletedAt: null },
    select: publicUserSelect,
  });
  if (!user) throw AppError.unauthorized('Akun tidak ditemukan');
  return user;
}

/** Ganti foto profil: simpan file baru, update user, lalu hapus file lama. */
export async function updateAvatar(userId: string, file: Express.Multer.File) {
  const current = await getProfile(userId);
  const avatarUrl = await saveImage(file, 'avatars');

  try {
    await prisma.user.update({ where: { id: userId }, data: { avatarUrl } });
  } catch (error) {
    await deleteImage(avatarUrl); // jangan tinggalkan file yatim jika update DB gagal
    throw error;
  }

  await deleteImage(current.avatarUrl);
  return getProfile(userId);
}

export async function removeAvatar(userId: string) {
  const current = await getProfile(userId);
  if (!current.avatarUrl) return current;

  await prisma.user.update({ where: { id: userId }, data: { avatarUrl: null } });
  await deleteImage(current.avatarUrl);
  return getProfile(userId);
}
