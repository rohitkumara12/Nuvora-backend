import { CorsOptions } from 'cors';
import 'dotenv/config';

// CORS untuk menyelaraskan port yang berbeda antara FE dan BE
export const corsOptions: CorsOptions = {
  origin: function (
    origin: string | undefined,
    callback: (err: Error | null, allow?: boolean) => void,
  ) {
    const ALLOWED_ORIGINS = process.env.ALLOWED_ORIGINS?.split(',');

    // Memeriksa apakah origin diizinkan
    if (!origin || ALLOWED_ORIGINS?.includes(origin)) {
      return callback(null, true);
    }

    return callback(new Error('Origin not allowed by CORS'));
  },

  // Wajib true karena FE menggunakan axios withCredentials: true
  credentials: true,
};