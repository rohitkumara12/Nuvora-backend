import { app } from './app';
import { env } from './config/env';

app.listen(env.PORT, () => {
  console.log(`🚀 Nuvora API berjalan di http://localhost:${env.PORT}`);
});
import app from "./app";

const PORT = process.env.PORT || 3000;

app.listen(PORT,()=>{
    console.log(`Server running on port ${PORT}`)
})
import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { corsOptions } from './config/cors.config';
import { errorMiddleware } from './middleware/error.middleware';

// ===========================================
// GLENN - FEATURE 1 SPRINT 1
// Homepage & Location-Based Store Selection
// ===========================================
import { StoresRoute } from './features/feature1-sprint1/stores/stores.route';

// ===========================================
// GLENN - FEATURE 1 SPRINT 2
// User Authentication & Authorization
// ===========================================
import { AuthsRoute } from './features/feature1-sprint2/auths/auths.route';

const PORT: number = parseInt(process.env.PORT!);
const API_PREFIX: string = process.env.API_PREFIX!;
const app = express();

// CORS configuration
app.use(cors(corsOptions));

// Parse JSON request body
app.use(express.json());

// Parse cookies for JWT authentication
app.use(cookieParser());

// ===========================================
// GLENN - FEATURE 1 SPRINT 1
// Homepage & Location-Based Store Routes
// ===========================================
app.use(`${API_PREFIX}/stores`, StoresRoute);

// ===========================================
// GLENN - FEATURE 1 SPRINT 2
// User Authentication & Authorization Routes
// ===========================================
app.use(`${API_PREFIX}/auths`, AuthsRoute);

// ===========================================
// GLOBAL ERROR HANDLING
// Wajib dipasang setelah semua routes
// ===========================================
app.use(errorMiddleware);

app.listen(PORT, () => {
  console.log(`Application Running on PORT: ${PORT}`);
});

export default app;
