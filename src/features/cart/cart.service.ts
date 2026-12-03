
import { AppError } from "../../errors/appError";
import { prisma } from "../../lib/prisma";
import { randomUUID } from "node:crypto";
import { UpdateCartInput } from "../../validator/cart.validator";
import { count } from "node:console";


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

    static async getCartItems(Id: string) {
        const cart = await prisma.carts.findFirst({
            where : { 
                user_id : Id
        },
        include : {
            cart_items : {
                include : {
                    products : true
                },
            },
        },
        });
        if (!cart) {
            throw new AppError(404,"Cart not found")
        }
        return cart ;
    }
    static async updateCartItem(
        id: number, 
        data : UpdateCartInput
    ) {
        if (!Number.isInteger(data.quantity) || data.quantity <= 0){
            throw new AppError(400,"Quantity must be a positive integer");
        }

        const cartItem = await prisma.cart_items.findUnique({
            where : {
                id : id
            },
        })
        if (!cartItem){
            throw new AppError(404,"Cart item not found")
        }
        const updatedCartItem = await prisma.cart_items.update({
            where : {
                id : id
            },
            data 
        })
        return updatedCartItem
    }

    static async deleteCartItem(
        id : number,
    ) {
        const cartItem = await prisma.cart_items.delete({
            where : {
                id : id
            } 
        })
        return cartItem
    }

static async getCartCount (
    userId : string
) {
    const cart = await prisma.carts.findUnique({
        where : {
            user_id : userId,
        }
    })
    if (!cart){
            return { count: 0}
        }
    const result = await prisma.cart_items.aggregate({
        where : {
            cart_id : cart.id
        },
        _sum:{
            quantity : true
        },
    });
    return  {
        count: result._sum.quantity ?? 0
    };
}

}
