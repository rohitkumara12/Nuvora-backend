
import { success } from "zod";
import { createCartSchema, deleteCartsByIdSchema, getCartByIdSchema, getCartCountSchema, UpdateCartSchema } from "../../validator/cart.validator";
import { validate } from "../../validator/validate";
import { CartService } from "./cart.service";
import { Request,Response } from "express";
import { Param } from "@prisma/client/runtime/client";

export class CartControllers{

    static async addCartItem (req : Request, res : Response) {
    const {body} = validate(createCartSchema,{
        body : req.body,
        
    });
    const cart = await CartService.addCartItem({
        ...body,
        userId : "efb5c695-aa98-43b4-8cbd-3e9d6236d9da"

    });
    res.status(201).json({
        success : true,
        message : "item created successfully",
        data : cart
    })
    }

    static async getCartItems (req : Request, res : Response) {
        const {params} = validate(getCartByIdSchema,{
            params : req.params
        })
        const cartItems = await CartService.getCartItems(params.id) 
        res.status(200).json({
            success : true,
            message : "cart items retrieved successfully",
            data : cartItems
        })

    }
    static async updateCartItem (req : Request, res : Response) {
        const {params,body} = validate(UpdateCartSchema,{
            body : req.body,
            params : req.params
        })
        const cart = await CartService.updateCartItem(params.Id,body);
        res.status(200).json({
            success : true,
            message : "Item updated successfully",
            data : cart
        })
        
        }

        static async deleteCartItem (req : Request, res : Response) {
            const {params} = validate(deleteCartsByIdSchema,{
                params : req.params
            })
            const cart = await CartService.deleteCartItem(params.id);
            res.status(200).json({
                success : true,
                message : "Item deleted Succesfully",
                data : cart
            })
        }

        static async getCountCart (req : Request, res : Response) {
            const {params} = validate(getCartCountSchema,{
                params : req.params
            })
            const cart = await CartService.getCartCount(params.userId);
            res.status(200).json({
                success : true,
                message : "Item deleted Succesfully",
                data : cart
            })
        }
}