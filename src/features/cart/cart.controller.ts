import { success } from "zod";
import { createCartSchema } from "../../validator/cart.validator";
import { validate } from "../../validator/validate";
import { CartService } from "./cart.service";

import { Request,Response } from "express";

export class CartControllers{

    static async addCartItem (req : Request, res : Response) {
    const {body} = validate(createCartSchema,{
        body : req.body,
        
    });
    const cart = await CartService.addCartItem(body);
    res.status(201).json({
        success : true,
        message : "item created successfully",
        data : cart
    })
    }
}