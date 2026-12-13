import "dotenv/config";
import { prisma } from "../src/lib/db";

const FLAVORS = [
  {
    name: "Classic",
    description: "Classic lemon citrus for that neuron activation.",
    price: 2.99,
    imageUrl: "/cans/classic.png",
    flavor: "classic",
    stock: 100,
  },
  {
    name: "Blue Razz",
    description: "Charge your entire day with a jolt of blue raspberry.",
    price: 2.99,
    imageUrl: "/cans/blue-razz.png",
    flavor: "blue-razz",
    stock: 100,
  },
  {
    name: "Fruit Punch",
    description: "Our secret blend of tropical fruit, in every sip.",
    price: 2.99,
    imageUrl: "/cans/fruit-punch.png",
    flavor: "fruit-punch",
    stock: 100,
  },
  {
    name: "Grape",
    description: "Dark grape that hits first and lingers.",
    price: 2.99,
    imageUrl: "/cans/grape.png",
    flavor: "grape",
    stock: 100,
  },
];

async function main() {
  console.log("Seeding products...");
  for (const f of FLAVORS) {
    // Re-running the seed fixes names, prices and images but never resets stock.
    await prisma.product.upsert({
      where: { flavor: f.flavor },
      update: { name: f.name, description: f.description, price: f.price, imageUrl: f.imageUrl, isActive: true },
      create: { ...f, isActive: true },
    });
    console.log(`Ready: ${f.name}`);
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
