import type { Role } from '@prisma/client';

declare global {
  namespace Express {
    interface Request {
      /** Diisi oleh middleware `authenticate`. */
      user?: {
        id: string;
        role: Role;
        storeId: string | null;
      };
    }
  }
}

export {};
