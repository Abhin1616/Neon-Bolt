import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const FLAVORS = [
  {
    name: "Classic",
    description: "Classic lemon citrus for that neuron activation.",
    price: 350, // $3.50
    imageUrl: "/cans/classic.png",
    flavor: "classic",
    stock: 100,
  },
  {
    name: "Blue Razz",
    description: "Charge your entire day with a jolt of blue raspberry.",
    price: 350, // $3.50
    imageUrl: "/cans/blue-razz.png",
    flavor: "blue-razz",
    stock: 100,
  },
  {
    name: "Fruit Punch",
    description: "Our secret blend of tropical fruit, in every sip.",
    price: 350, // $3.50
    imageUrl: "/cans/fruit-punch.png",
    flavor: "fruit-punch",
    stock: 100,
  },
  {
    name: "Grape",
    description: "Dark grape that hits first and lingers.",
    price: 350, // $3.50
    imageUrl: "/cans/grape.png",
    flavor: "grape",
    stock: 100,
  },
];

async function main() {
  console.log("Seeding products...");
  for (const flavor of FLAVORS) {
    // Check if product already exists by flavor
    const existing = await prisma.product.findFirst({
      where: { flavor: flavor.flavor },
    });

    if (existing) {
      // Update existing product
      await prisma.product.update({
        where: { id: existing.id },
        data: {
          name: flavor.name,
          description: flavor.description,
          price: flavor.price,
          imageUrl: flavor.imageUrl,
          stock: flavor.stock,
          isActive: true,
        },
      });
      console.log(`Updated: ${flavor.name}`);
    } else {
      // Create new product
      await prisma.product.create({
        data: {
          name: flavor.name,
          description: flavor.description,
          price: flavor.price,
          imageUrl: flavor.imageUrl,
          flavor: flavor.flavor,
          stock: flavor.stock,
          isActive: true,
        },
      });
      console.log(`Created: ${flavor.name}`);
    }
  }
  console.log("Seed complete.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
