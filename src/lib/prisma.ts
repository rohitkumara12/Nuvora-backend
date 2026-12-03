import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { env } from '../config/env';

// Prisma 7 membutuhkan driver adapter untuk terhubung ke database.
const adapter = new PrismaPg({ connectionString: env.DATABASE_URL });

export const prisma = new PrismaClient({ adapter });
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import "dotenv/config"


const adapter = new PrismaPg({
    connectionString : process.env.DATABASE_URL!,
});

export const prisma = new PrismaClient({
    adapter,
});
