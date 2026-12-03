import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import "dotenv/config"
import { randomUUID } from "node:crypto";
import { error } from "node:console";


const adapter = new PrismaPg({
    connectionString : process.env.DATABASE_URL!,
});

const prisma = new PrismaClient({
    adapter
})


 async function main() {
 const orders = await prisma.orders.findMany({
  where : {
    order_number : "NUVORA-SEED-ORDER-001",
  },
  include : {
    order_items : true,
    order_status_histories : true,
    users : true,
    stores : true
  },
 });

 console.log(JSON.stringify(orders,null,2))
}
main()
.catch((e)=> {
    console.error(e);
    process.exit(1)
})
.finally(async()=>{
    await prisma.$disconnect();
});
