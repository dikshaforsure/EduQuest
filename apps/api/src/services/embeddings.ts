import { pipeline, type FeatureExtractionPipeline } from "@huggingface/transformers";
import { logger } from "../logger.js";

/**
 * Local multilingual embeddings (English + Tamil), no API cost.
 * multilingual-e5-small: 384 dimensions; expects "query: " / "passage: " prefixes.
 */
export const EMBEDDING_MODEL = "Xenova/multilingual-e5-small";
export const EMBEDDING_DIM = 384;

let extractor: Promise<FeatureExtractionPipeline> | null = null;

function getExtractor() {
  if (!extractor) {
    logger.info(`loading embedding model ${EMBEDDING_MODEL} (first run downloads ~120 MB)`);
    // Narrow cast: pipeline()'s overload union is too large for tsc (TS2590).
    const load = pipeline as unknown as (task: string, model: string, opts: object) => Promise<FeatureExtractionPipeline>;
    extractor = load("feature-extraction", EMBEDDING_MODEL, { dtype: "q8" });
  }
  return extractor;
}

export async function embed(texts: string[], kind: "query" | "passage"): Promise<number[][]> {
  const fx = await getExtractor();
  const out: number[][] = [];
  const BATCH = 16;
  for (let i = 0; i < texts.length; i += BATCH) {
    const batch = texts.slice(i, i + BATCH).map((t) => `${kind}: ${t}`);
    const tensor = await fx(batch, { pooling: "mean", normalize: true });
    out.push(...(tensor.tolist() as number[][]));
  }
  return out;
}

export const toVectorLiteral = (v: number[]) => `[${v.join(",")}]`;
