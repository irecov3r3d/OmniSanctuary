import { openDB, IDBPDatabase } from 'idb';
import { GoogleGenAI } from "@google/genai";

export interface BeliefChunk {
  id: string;
  text: string;
  embedding: number[];
  metadata: {
    source: string;
    page?: number;
  };
}

const DB_NAME = 'sanctuary_belief_engine';
const STORE_NAME = 'chunks';

export class BeliefEngine {
  private db: Promise<IDBPDatabase>;
  private ai: GoogleGenAI;

  constructor(apiKey: string) {
    this.ai = new GoogleGenAI({ apiKey });
    this.db = openDB(DB_NAME, 1, {
      upgrade(db) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      },
    });
  }

  async ingestText(text: string, sourceName: string) {
    // Simple chunking logic (approx 500 chars)
    const chunks = text.match(/[^.!?]+[.!?]+/g) || [text];
    const groupedChunks: string[] = [];
    let currentChunk = "";

    for (const sentence of chunks) {
      if ((currentChunk + sentence).length > 500) {
        groupedChunks.push(currentChunk.trim());
        currentChunk = sentence;
      } else {
        currentChunk += sentence;
      }
    }
    if (currentChunk) groupedChunks.push(currentChunk.trim());

    const processedChunks: BeliefChunk[] = [];

    for (let i = 0; i < groupedChunks.length; i++) {
      const chunkText = groupedChunks[i];
      try {
        const result = await this.ai.models.embedContent({
          model: 'gemini-embedding-2-preview',
          contents: [chunkText],
        });

        const embedding = result.embeddings[0].values;
        const id = `${sourceName}-${i}`;
        
        const chunk: BeliefChunk = {
          id,
          text: chunkText,
          embedding,
          metadata: { source: sourceName }
        };

        processedChunks.push(chunk);
      } catch (error) {
        console.error(`Error embedding chunk ${i}:`, error);
      }
    }

    const db = await this.db;
    const tx = db.transaction(STORE_NAME, 'readwrite');
    for (const chunk of processedChunks) {
      await tx.store.put(chunk);
    }
    await tx.done;
    
    return processedChunks.length;
  }

  async search(query: string, limit: number = 3): Promise<string[]> {
    try {
      const result = await this.ai.models.embedContent({
        model: 'gemini-embedding-2-preview',
        contents: [query],
      });
      const queryEmbedding = result.embeddings[0].values;

      const db = await this.db;
      const allChunks = await db.getAll(STORE_NAME) as BeliefChunk[];
      
      if (allChunks.length === 0) return [];

      // Simple cosine similarity (dot product since embeddings are normalized)
      const scoredChunks = allChunks.map(chunk => {
        const score = queryEmbedding.reduce((acc, val, i) => acc + val * chunk.embedding[i], 0);
        return { text: chunk.text, score };
      });

      return scoredChunks
        .sort((a, b) => b.score - a.score)
        .slice(0, limit)
        .map(c => c.text);
    } catch (error) {
      console.error("Search error:", error);
      return [];
    }
  }

  async clear() {
    const db = await this.db;
    await db.clear(STORE_NAME);
  }
}
