import { Router } from "express";
import { CartControllers } from "./cart.controller";



export const CartRouter = Router()


CartRouter.post("/addcart", CartControllers.addCartItem)
CartRouter.get("/count/:userId",CartControllers.getCountCart);
CartRouter.get("/:Id", CartControllers.getCartItems)
CartRouter.patch("/items/:Id", CartControllers.updateCartItem)
CartRouter.delete("/:id",CartControllers.deleteCartItem)