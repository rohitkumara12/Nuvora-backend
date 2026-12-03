import { Router } from 'express';
import { updateOrderStatusController } from './order.controller';
import { authenticate } from '../../middlewares/authenticate';
import { authorize, ADMIN_ROLES } from '../../middlewares/authorize';
import { validateBody } from '../../middlewares/validate';
import { updateOrderStatusSchema } from './order.schema';

export const orderRouter = Router();

// Perubahan status pesanan dilakukan admin (super admin atau store admin tokonya).
orderRouter.use(authenticate, authorize(...ADMIN_ROLES));

orderRouter.patch('/:orderId/status', validateBody(updateOrderStatusSchema), updateOrderStatusController);
