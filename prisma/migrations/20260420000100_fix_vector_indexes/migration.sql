DROP INDEX IF EXISTS "regulation_chunks_embedding_idx";
DROP INDEX IF EXISTS "regulations_embedding_idx";
DROP INDEX IF EXISTS "regulation_chunks_embedding_ivfflat_idx";
DROP INDEX IF EXISTS "regulations_embedding_ivfflat_idx";

CREATE INDEX "regulation_chunks_embedding_ivfflat_idx"
  ON "regulation_chunks"
  USING ivfflat ("embedding" vector_cosine_ops)
  WITH (lists = 50);

CREATE INDEX "regulations_embedding_ivfflat_idx"
  ON "regulations"
  USING ivfflat ("embedding" vector_cosine_ops)
  WITH (lists = 50);
