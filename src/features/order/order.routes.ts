import { Router } from "express";
import { updateOrderStatusController } from "./order.controller";

const orderRouter = Router();

orderRouter.patch("/:orderId/status",updateOrderStatusController)
export default orderRouter;