DROP INDEX IF EXISTS "regulation_chunks_embedding_idx";
DROP INDEX IF EXISTS "regulations_embedding_idx";

ALTER TABLE "regulations"
  ALTER COLUMN "embedding" TYPE vector(768);

ALTER TABLE "regulation_chunks"
  ALTER COLUMN "embedding" TYPE vector(768);

CREATE INDEX "regulations_embedding_idx"
  ON "regulations"
  USING ivfflat ("embedding" vector_cosine_ops)
  WITH (lists = 50);

CREATE INDEX regulation_chunks_embedding_idx
  ON regulation_chunks
  USING ivfflat (embedding vector_cosine_ops)
  WITH (lists = 50);
