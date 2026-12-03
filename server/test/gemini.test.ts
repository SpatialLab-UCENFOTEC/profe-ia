import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { geminiDefinition, resolveThinkingLevel } from "../src/llm/gemini.js";

describe("Adaptador Gemini: nivel de razonamiento", () => {
  it("usa minimal por defecto en modelos gemini-3, y nada en los demás", () => {
    assert.equal(resolveThinkingLevel("gemini-3.6-flash", undefined), "minimal");
    assert.equal(resolveThinkingLevel("gemini-3-pro", undefined), "minimal");
    assert.equal(resolveThinkingLevel("gemini-2.5-flash", undefined), undefined);
  });

  it("respeta un valor explícito, incluido default para volver al del modelo", () => {
    assert.equal(resolveThinkingLevel("gemini-3.6-flash", "high"), "high");
    assert.equal(resolveThinkingLevel("gemini-3.6-flash", "low"), "low");
    assert.equal(resolveThinkingLevel("gemini-3.6-flash", " MEDIUM "), "medium");
    assert.equal(resolveThinkingLevel("gemini-3.6-flash", "default"), undefined);
    assert.equal(resolveThinkingLevel("gemini-2.5-flash", "minimal"), "minimal");
  });

  it("trata un GEMINI_THINKING_LEVEL vacío como si no estuviera, no como invalido", () => {
    assert.equal(resolveThinkingLevel("gemini-3.6-flash", ""), "minimal");
    assert.equal(resolveThinkingLevel("gemini-2.5-flash", "   "), undefined);
  });

  it("rechaza un valor que no es uno de los niveles válidos", () => {
    assert.throws(() => resolveThinkingLevel("gemini-3.6-flash", "turbo"), /GEMINI_THINKING_LEVEL debe ser uno de/);
  });

  it("geminiDefinition.create exige la API key y aplica el default de gemini-3", () => {
    assert.throws(() => geminiDefinition.create({}), /GEMINI_API_KEY/);
    const provider = geminiDefinition.create({ GEMINI_API_KEY: "x" });
    assert.equal(provider.model, "gemini-3.6-flash");
  });
});
