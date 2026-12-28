import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import { env, isProduction } from './config/env';
import { authRouter } from './features/auth/auth.router';
import { adminRouter } from './features/admin/admin.router';
import { storesRouter } from './features/stores/stores.router';
import { productsRouter } from './features/products/products.router';
import { categoriesRouter } from './features/categories/categories.router';
import { cartRouter } from './features/cart/cart.router';
import { orderRouter } from './features/order/order.router';
import { checkoutDiscountsRouter } from './features/discounts/discounts.router';
import { userVouchersRouter } from './features/vouchers/vouchers.router';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler';
import { LOCAL_UPLOAD_DIR, LOCAL_UPLOAD_ROUTE } from './lib/storage';

export const app = express();

app.use(helmet());
app.use(cors({ origin: env.FRONTEND_URL, credentials: true }));
app.use(morgan(isProduction ? 'combined' : 'dev'));
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// File upload lokal (development, tanpa Supabase). Dengan Supabase, URL file mengarah ke Supabase.
app.use(LOCAL_UPLOAD_ROUTE, express.static(LOCAL_UPLOAD_DIR, { fallthrough: true, index: false, dotfiles: 'deny' }));

app.use('/api/auth', authRouter);
app.use('/api/admin', adminRouter);
app.use('/api/stores', storesRouter);
app.use('/api/products', productsRouter);
app.use('/api/categories', categoriesRouter);
app.use('/api/cart', cartRouter);
app.use('/api/orders', orderRouter);
app.use('/api/discounts', checkoutDiscountsRouter);
app.use('/api/vouchers', userVouchersRouter);

app.use(notFoundHandler);
app.use(errorHandler);
