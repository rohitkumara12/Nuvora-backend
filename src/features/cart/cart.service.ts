
import { AppError } from "../../errors/appError";
import { prisma } from "../../lib/prisma";
import { randomUUID } from "node:crypto";


interface AddCartItemParams{
    userId: string;
    productId : string;
    quantity : number;
}


export class CartService {
    static async addCartItem({
        userId,
        productId,
        quantity,
    }: AddCartItemParams) {
        if (!Number.isInteger(quantity) || quantity <= 0){
            throw new AppError(400,"Quantity must be a positive integer");
        }
        const product = await prisma.products.findUnique({
            where : {
                id : productId,
            },
        });
        if (!product){
            throw new AppError(404,"Product not found")
        }
        const result = await prisma.$transaction(async(tx)=>{
       
            const cart = await tx.carts.upsert({
            where : {
                user_id : userId,
            },
            update : {
                updated_at : new Date(),
            },
            create : {
                id : randomUUID(),
                user_id : userId,
                updated_at : new Date()
            }
        })

        const CartItem = await tx.cart_items.upsert({
            where : {
                cart_id_product_id : {
                    product_id : productId,
                    cart_id : cart.id
                },
            },
            update : {
                quantity : {increment: quantity},
                updated_at : new Date()
            },
            create : {
                cart_id : cart.id,
                product_id : product.id,
                quantity : quantity,
                updated_at : new Date()
            }
        })
        return CartItem
        })
        return result
        
    }
}