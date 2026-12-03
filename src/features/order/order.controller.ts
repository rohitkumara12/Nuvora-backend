import { Request, Response, NextFunction } from "express";
import { order_status } from "@prisma/client";
import { updateOrderSatus } from "./order.service";
import { AppError } from "../../errors/appError";


export async function updateOrderStatusController(
    req : Request,
    res : Response,
    next : NextFunction
) {
    const orderId = req.params.orderId;
    const {nextStatus,note} = req.body;


    if(typeof orderId !== "string"){
        throw new AppError(400,"Invalid order ID")
    }
    const updatedOrder = await updateOrderSatus ({
        orderId,
        nextStatus,
        note,
    });
    return res.status(200).json({
        message : "Order status updated successfully",
        data : updatedOrder
    })
}