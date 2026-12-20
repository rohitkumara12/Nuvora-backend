// Unit test tidak boleh menyentuh database. Env minimal diisi sebelum src/config/env.ts dibaca,
// supaya import lib/prisma tidak memanggil process.exit(1). dotenv tidak menimpa nilai yang sudah ada,
// jadi DATABASE_URL di .env (DB dev bersama) tidak pernah dipakai saat test.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test';
process.env.JWT_SECRET ??= 'test-secret-yang-panjangnya-minimal-32-karakter';
