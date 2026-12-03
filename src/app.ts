import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import { env, isProduction } from './config/env';
import { authRouter } from './features/auth/auth.router';
import { adminRouter } from './features/admin/admin.router';
import { storesRouter } from './features/stores/stores.router';
import { cartRouter } from './features/cart/cart.router';
import { orderRouter } from './features/order/order.router';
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
app.use('/api/stores', storesRouter);
app.use('/api/cart', cartRouter);
app.use('/api/orders', orderRouter);

app.use(notFoundHandler);
app.use(errorHandler);
