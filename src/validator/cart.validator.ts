import z from "zod";

const cartBody = z.object({
    
    productId : z.string().uuid().min(1,"product id wajib diisi"),
    quantity : z.int().min(1,"quantity wajib diisi").max(125)
})

export const createCartSchema = z.object({
    body : cartBody
});






export type CreateCartInput = z.infer<typeof createCartSchema> ["body"]