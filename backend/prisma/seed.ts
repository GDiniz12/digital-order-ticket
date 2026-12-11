import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  await prisma.barSettings.upsert({
    where: { id: "default" },
    update: {},
    create: {
      id: "default",
      barName: "Bar do Fefe",
      eventSubtitle: "Aniversário no Bar do Vô • Peça pelo celular!",
      pixKey: "",
      pixBeneficiary: "",
      isOrderingOpen: true,
    },
  });

  const existingCategories = await prisma.category.count();
  if (existingCategories > 0) {
    console.log("Cardápio já possui categorias cadastradas — seed ignorado.");
    return;
  }

  const cervejas = await prisma.category.create({
    data: { name: "🍺 Cervejas", sortOrder: 0 },
  });

  const drinks = await prisma.category.create({
    data: { name: "🍹 Drinks & Doses", sortOrder: 1 },
  });

  const porcoes = await prisma.category.create({
    data: { name: "🍟 Porções & Petiscos", sortOrder: 2 },
  });

  const semAlcool = await prisma.category.create({
    data: { name: "🥤 Sem Álcool", sortOrder: 3 },
  });

  await prisma.product.createMany({
    data: [
      {
        categoryId: cervejas.id,
        name: "Heineken 600ml",
        description: "Garrafa trincando de gelada",
        priceInCents: 1600,
        sortOrder: 0,
      },
      {
        categoryId: cervejas.id,
        name: "Original 600ml",
        description: "Clássica de boteco bem gelada",
        priceInCents: 1400,
        sortOrder: 1,
      },
      {
        categoryId: cervejas.id,
        name: "Brahma Duplo Malte Lata 350ml",
        description: "Lata 350ml gelada",
        priceInCents: 650,
        sortOrder: 2,
      },
      {
        categoryId: drinks.id,
        name: "Caipirinha de Limão",
        description: "Cachaça artesanal, limão taiti e açúcar na medida",
        priceInCents: 1800,
        sortOrder: 0,
      },
      {
        categoryId: porcoes.id,
        name: "Porção de Batata Frita",
        description: "Crocante e sequinha (400g)",
        priceInCents: 2500,
        sortOrder: 0,
      },
      {
        categoryId: porcoes.id,
        name: "Calabresa Acebolada",
        description: "Acompanha pãozinho fatiado",
        priceInCents: 3200,
        sortOrder: 1,
      },
      {
        categoryId: semAlcool.id,
        name: "Coca-Cola Lata 350ml",
        description: "Normal ou Zero (avise na observação)",
        priceInCents: 600,
        sortOrder: 0,
      },
      {
        categoryId: semAlcool.id,
        name: "Água Mineral 500ml",
        description: "Com ou sem gás",
        priceInCents: 400,
        sortOrder: 1,
      },
    ],
  });

  console.log("✅ Cardápio inicial de exemplo criado com sucesso!");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
