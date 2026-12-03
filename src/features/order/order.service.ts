import { prisma } from "../../lib/prisma";
import { order_status } from "@prisma/client";
import { isValidOrderTransition } from "../../constants/order-status";
import { AppError } from "../../errors/appError";

interface UpdateOrderStatusParams{
    orderId : string;
    nextStatus: order_status;
    changeById?: string;
    note?: string;
}

export async function updateOrderSatus({
    orderId,
    nextStatus,
    changeById,
    note,
}:UpdateOrderStatusParams) {
    return await prisma.$transaction(async(tx)=> {
        const order = await tx.orders.findUnique({
            where : {
                id : orderId
            },

        });
        if (!order){
            throw new AppError(404,"Order Not found");
        }

        const isValid = isValidOrderTransition(
            order.status,
            nextStatus,
        );

        if (!isValid){
            throw new AppError(400,`Invalid order status transition: ${order.status}-> ${nextStatus}`,)
        }
        const updatedOrder = await tx.orders.update({
            where : {
                id : orderId,
            },
            data : {
                status : nextStatus
            },
        });
    await tx.order_status_histories.create({
        data : {
            from_status : order.status,
            to_status : nextStatus,
            note : note ?? null,
            changed_by_id : changeById ?? null,
            order_id : order.id,
        },
    });

    return updatedOrder
    })
}

