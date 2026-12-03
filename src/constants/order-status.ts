import { order_status } from "@prisma/client";


export const ORDER_STATUS = {
  WAITING_PAYMENT: "WAITING_PAYMENT",
  WAITING_CONFIRMATION: "WAITING_CONFIRMATION",
  PROCESSING: "PROCESSING",
  SHIPPED: "SHIPPED",
  CONFIRMED: "CONFIRMED",
  CANCELLED: "CANCELLED"
} as const;

export const ORDER_STATUS_TRANSITIONS = {
    [order_status.WAITING_PAYMENT] : [
        ORDER_STATUS.WAITING_CONFIRMATION,
        ORDER_STATUS.CANCELLED
    ],

    [order_status.WAITING_CONFIRMATION] : [
        ORDER_STATUS.PROCESSING,
        ORDER_STATUS.CANCELLED,
    ],
    

   [order_status.PROCESSING] : [
        ORDER_STATUS.SHIPPED,
        ORDER_STATUS.CANCELLED,
    ],

    [order_status.SHIPPED] : [
        ORDER_STATUS.CONFIRMED,
    ],

    [order_status.CONFIRMED]: [],
    [order_status.CANCELLED] : [],
} as const;


export function isValidOrderTransition(
    currentStatus : order_status,
    nextStatus : order_status,
): boolean {
    const allowedTransitions = ORDER_STATUS_TRANSITIONS[currentStatus];

    return allowedTransitions.some(
        (status) => status === nextStatus
    );

    
}