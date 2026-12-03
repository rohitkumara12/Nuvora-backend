import { Router } from "express";
import { CartControllers } from "./cart.controller";



export const CartRouter = Router()


CartRouter.post(
    "/addcart", CartControllers.addCartItem
)