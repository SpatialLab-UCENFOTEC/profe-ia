import { GoogleGenAI, type Content, type ThinkingLevel as GeminiThinkingLevel } from "@google/genai";
import type { LlmProvider, ProviderDefinition, StreamTextRequest } from "./types.js";

export const THINKING_LEVELS = ["minimal", "low", "medium", "high"] as const;
export type ThinkingLevelName = typeof THINKING_LEVELS[number];

/** Adaptador de Google Gemini mediante el SDK @google/genai y una API key de Google AI Studio. */
export interface GeminiOptions {
  apiKey: string;
  model: string;
  temperature?: number;
  thinkingLevel?: ThinkingLevelName;
}

export function createGeminiProvider({ apiKey, model, temperature = 0.45, thinkingLevel }: GeminiOptions): LlmProvider {
  const ai = new GoogleGenAI({ apiKey });
  return {
    id: "gemini",
    label: `Gemini ${model}`,
    model,
    async *streamText({ system, messages, signal }: StreamTextRequest) {
      // Gemini llama "model" al rol del asistente.
      const contents: Content[] = messages.map(({ role, content }) => ({
        role: role === "assistant" ? "model" : "user",
        parts: [{ text: content }],
      }));
      const stream = await ai.models.generateContentStream({
        model,
        contents,
        config: {
          systemInstruction: system,
          temperature,
          abortSignal: signal,
          // Menos razonamiento interno = la primera operación llega antes. Medido (OPA-732) con
          // gemini-3.6-flash: crear baja de 26-31 s a 7-9 s y un cambio chico de ~3 s a ~2 s, con
          // escenas equivalentes. Sin valor, el default del modelo.
          ...(thinkingLevel ? { thinkingConfig: { thinkingLevel: thinkingLevel.toUpperCase() as GeminiThinkingLevel } } : {}),
        },
      });
      for await (const chunk of stream) {
        if (chunk.text) yield chunk.text;
      }
    },
  };
}

/**
 * Resuelve GEMINI_THINKING_LEVEL: minimal/low/medium/high, o "default" para el del modelo.
 * Sin valor, "minimal" en modelos gemini-3 (los 2.x no aceptan thinkingLevel); en cualquier otro
 * modelo, "default". Medido 2026-12-03 con la escena base y gemini-3.6-flash: crear se ve a los
 * 6,9 s con "minimal" contra 13,2 s con "low", con la misma escena completa. Lanza si el valor explícito no es válido.
 */
export function resolveThinkingLevel(model: string, rawEnvValue: string | undefined): ThinkingLevelName | undefined {
  const setting = rawEnvValue?.trim().toLowerCase() || (model.startsWith("gemini-3") ? "minimal" : "default");
  if (setting === "default") return undefined;
  if (!(THINKING_LEVELS as readonly string[]).includes(setting)) {
    throw new Error(`GEMINI_THINKING_LEVEL debe ser uno de: ${THINKING_LEVELS.join(", ")}, default (valor actual: ${setting}).`);
  }
  return setting as ThinkingLevelName;
}

/**
 * Variables: GEMINI_API_KEY (obligatoria), GEMINI_MODEL (por defecto gemini-3.6-flash),
 * GEMINI_THINKING_LEVEL (minimal|low|medium|high|default; sin valor, minimal en gemini-3).
 */
export const geminiDefinition: ProviderDefinition = {
  id: "gemini",
  create: (env) => {
    if (!env.GEMINI_API_KEY) throw new Error("El adaptador gemini necesita GEMINI_API_KEY.");
    const model = env.GEMINI_MODEL || "gemini-3.6-flash";
    return createGeminiProvider({
      apiKey: env.GEMINI_API_KEY,
      model,
      thinkingLevel: resolveThinkingLevel(model, env.GEMINI_THINKING_LEVEL),
    });
  },
};
