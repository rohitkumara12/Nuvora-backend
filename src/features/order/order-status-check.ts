import { order_status } from "@prisma/client";
import { isValidOrderTransition } from "../../constants/order-status";


console.log(
    "WAITING_PAYMENT -> WAITING_CONFIRMATION :",
    isValidOrderTransition(
        order_status.WAITING_PAYMENT,
        order_status.WAITING_CONFIRMATION,
    ),
);

console.log(
    "WAITING_PAYMENT -> CANCELLED:",
    isValidOrderTransition(
        order_status.WAITING_PAYMENT,
        order_status.CANCELLED,
    ),
);

console.log(
    "WAITING_PAYMENT -> SHIPPED:",
    isValidOrderTransition (
        order_status.WAITING_PAYMENT,
        order_status.SHIPPED
    ),
);

console.log(
    "CONFIRMED -> PROCESSING:",
    isValidOrderTransition(
        order_status.CONFIRMED,
        order_status.PROCESSING
    )
)