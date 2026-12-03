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