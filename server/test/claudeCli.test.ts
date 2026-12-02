import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { createClaudeCliProvider, parseStreamJsonLine, serializeConversation } from "../src/llm/claudeCli.js";

/** CLI falsa: anota que arrancó y se queda esperando, como una generación larga. */
function fakeCli() {
  const dir = mkdtempSync(path.join(tmpdir(), "fake-claude-"));
  const marker = path.join(dir, "started");
  const command = path.join(dir, "claude");
  writeFileSync(command, `#!/bin/sh\necho $$ > "${marker}"\nexec sleep 30\n`);
  chmodSync(command, 0o755);
  return { command, marker };
}

const alive = (pid: number) => {
  try { process.kill(pid, 0); return true; } catch { return false; }
};

describe("Adaptador Claude CLI", () => {
  it("extrae solo los deltas de texto del stream-json", () => {
    const delta = JSON.stringify({ type: "stream_event", event: { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Hola" } } });
    assert.deepEqual(parseStreamJsonLine(delta), { type: "text", text: "Hola" });
    assert.equal(parseStreamJsonLine(JSON.stringify({ type: "stream_event", event: { type: "message_start" } })), null);
    assert.equal(parseStreamJsonLine(JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text: "Hola" }] } })), null);
    assert.equal(parseStreamJsonLine(JSON.stringify({ type: "result", is_error: false, result: "Hola" })), null);
    assert.equal(parseStreamJsonLine("no es json"), null);
  });

  it("convierte un resultado con error en un evento de error", () => {
    const event = parseStreamJsonLine(JSON.stringify({ type: "result", subtype: "error_during_execution", is_error: true, result: "Not logged in" }));
    assert.equal(event?.type, "error");
    assert.match(event?.type === "error" ? event.message : "", /Not logged in/);
  });

  it("envía un único mensaje sin envoltorio y serializa el historial", () => {
    assert.equal(serializeConversation([{ role: "user", content: "Hola" }]), "Hola");
    const prompt = serializeConversation([
      { role: "user", content: "Crea un cubo" },
      { role: "assistant", content: "<assistant-response>Listo</assistant-response>" },
      { role: "user", content: "Hazlo rojo" },
    ]);
    assert.match(prompt, /<turn role="user">\nCrea un cubo\n<\/turn>/);
    assert.match(prompt, /<turn role="assistant">/);
    assert.ok(prompt.trimEnd().endsWith("Hazlo rojo"));
  });

  it("no lanza la CLI si el cliente ya se desconectó", async () => {
    const { command, marker } = fakeCli();
    const provider = createClaudeCliProvider({ model: "haiku", command });
    const controller = new AbortController();
    controller.abort();
    const stream = provider.streamText({ system: "s", messages: [{ role: "user", content: "Hola" }], signal: controller.signal });
    await assert.rejects(stream[Symbol.asyncIterator]().next(), { name: "AbortError" });
    assert.throws(() => readFileSync(marker), { code: "ENOENT" });
  });

  it("mata el proceso de la CLI cuando se aborta a mitad de la generación", async () => {
    const { command, marker } = fakeCli();
    const provider = createClaudeCliProvider({ model: "haiku", command });
    const controller = new AbortController();
    const pending = provider.streamText({ system: "s", messages: [{ role: "user", content: "Hola" }], signal: controller.signal })[Symbol.asyncIterator]().next();
    pending.catch(() => undefined);
    let pid = 0;
    for (let index = 0; index < 50 && !pid; index += 1) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      try { pid = Number(readFileSync(marker, "utf8")); } catch { /* todavía no arrancó */ }
    }
    assert.ok(pid > 0 && alive(pid));
    controller.abort();
    await pending.catch(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(alive(pid), false);
  });
});
