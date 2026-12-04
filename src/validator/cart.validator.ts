import z from "zod";

const cartBody = z.object({

    productId : z.string().uuid().min(1,"product id wajib diisi"),
    quantity : z.int().min(1,"quantity wajib diisi").max(125)
})

const idParams  = z.object({
     Id: z.string().min(1,"id carts perlu diisi")
})


export const createCartSchema = z.object({
    body : cartBody
});

export const getCartByIdSchema = z.object({
    params : idParams
})

export const UpdateCartSchema = z.object({
    params : z.object({
        Id : z.coerce.number().int().positive()
    }),
    body : z.object({
        quantity : z.number().int().min(1,"Quantity must be at least 1").max(125)
    })
})

export const deleteCartsByIdSchema = z.object ({
    params : z.object({
        userId : z.coerce.number().int().positive()
    })
})

export const getCartCountSchema = z.object({
    params : z.object({
        userId : z.string().uuid()
    })
})








export type CreateCartInput = z.infer<typeof createCartSchema> ["body"]
export type UpdateCartInput = z.infer<typeof UpdateCartSchema> ["body"]


