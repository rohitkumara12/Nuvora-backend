import { Router } from 'express';
import { CartController } from './cart.controller';
import { authenticate } from '../../middlewares/authenticate';
import { validateBody } from '../../middlewares/validate';
import { addCartItemSchema } from './cart.schema';

export const cartRouter = Router();

// Keranjang milik user yang sedang login.
cartRouter.use(authenticate);

cartRouter.post('/addcart', validateBody(addCartItemSchema), CartController.addCartItem);
