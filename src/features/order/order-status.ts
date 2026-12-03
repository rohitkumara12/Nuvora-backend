import { OrderStatus } from '@prisma/client';

/** Status berikutnya yang diizinkan dari setiap status pesanan. */
export const ORDER_STATUS_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  [OrderStatus.WAITING_PAYMENT]: [OrderStatus.WAITING_CONFIRMATION, OrderStatus.CANCELLED],
  [OrderStatus.WAITING_CONFIRMATION]: [OrderStatus.PROCESSING, OrderStatus.CANCELLED],
  [OrderStatus.PROCESSING]: [OrderStatus.SHIPPED, OrderStatus.CANCELLED],
  [OrderStatus.SHIPPED]: [OrderStatus.CONFIRMED],
  [OrderStatus.CONFIRMED]: [],
  [OrderStatus.CANCELLED]: [],
};

export function isValidOrderTransition(currentStatus: OrderStatus, nextStatus: OrderStatus): boolean {
  return ORDER_STATUS_TRANSITIONS[currentStatus].includes(nextStatus);
}
