import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import { env, isProduction } from './config/env';
import { authRouter } from './features/auth/auth.router';
import { adminRouter } from './features/admin/admin.router';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler';

export const app = express();

app.use(helmet());
app.use(cors({ origin: env.FRONTEND_URL, credentials: true }));
app.use(morgan(isProduction ? 'combined' : 'dev'));
app.use(express.json());
app.use(cookieParser());

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.use('/api/auth', authRouter);
app.use('/api/admin', adminRouter);

app.use(notFoundHandler);
app.use(errorHandler);
import express  from "express";
import orderRouter from "./features/order/order.routes";
import { errorHandler } from "./errors/errorHandler";
import { CartRouter } from "./features/cart/cart.routes";

const app = express()

app.use(express.json());
app.use("/orders",orderRouter)
app.use("/cart",CartRouter)



app.use(errorHandler);

export default app;
