DROP INDEX IF EXISTS public.regulation_chunks_embedding_idx;
DROP INDEX IF EXISTS public.regulations_embedding_idx;

CREATE INDEX IF NOT EXISTS regulation_chunks_embedding_ivfflat_idx
ON public.regulation_chunks
USING ivfflat (embedding vector_cosine_ops)
WITH (lists = 50);

CREATE INDEX IF NOT EXISTS regulations_embedding_ivfflat_idx
ON public.regulations
USING ivfflat (embedding vector_cosine_ops)
WITH (lists = 50);
