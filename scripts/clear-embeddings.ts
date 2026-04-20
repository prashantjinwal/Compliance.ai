import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function clearEmbeddings() {
  console.log("Clearing old incompatible embeddings...");

  const deletedChunks = await prisma.regulationChunk.deleteMany({});
  console.log(`Deleted ${deletedChunks.count} regulation chunks`);

  const updatedRegs = await prisma.$executeRaw`
    UPDATE regulations SET embedding = NULL WHERE embedding IS NOT NULL
  `;
  console.log(`Cleared embeddings from ${updatedRegs} regulations`);

  console.log("Done. Re-run the scraper to regenerate embeddings with Gemini.");
  await prisma.$disconnect();
}

clearEmbeddings().catch((e) => {
  console.error(e);
  process.exit(1);
});
