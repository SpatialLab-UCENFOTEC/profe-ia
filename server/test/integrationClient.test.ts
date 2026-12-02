import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { describe, it } from "node:test";
import { createApp, parseApiTokens } from "../src/app.js";
import type { ChatMessage } from "../src/types.js";
// @ts-expect-error módulo JavaScript sin tipos, pensado para clientes externos.
import { createExperienceSession, createOrbitClient, OrbitApiError, WEBXR_TOOL } from "../../integration/orbit-xr-client.mjs";

const TOKEN = "token-de-integracion-con-mas-de-32-caracteres";
const DOC = (body: string) => `<!doctype html><html><head></head><body>${body}</body></html>`;

async function withServer(
  generate: (messages: ChatMessage[], currentHtml?: string) => string[],
  run: (baseUrl: string) => Promise<void>,
  limits: { chatRequestsPerApiClient?: number } = {},
) {
  const app = createApp({
    generateReply: async (messages, currentHtml) => (async function* () {
      for (const chunk of generate(messages, currentHtml)) yield chunk;
    })(),
    providers: [{ id: "falso", label: "Falso", model: "m" }],
    defaultProvider: "falso",
    accessPassword: "clave",
    apiTokens: parseApiTokens(`ai-lab:${TOKEN}`),
    ...limits,
  });
  const server = app.listen(0);
  try {
    await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

describe("cliente de integración (integration/orbit-xr-client.mjs)", () => {
  it("expone una definición de herramienta válida", () => {
    assert.equal(WEBXR_TOOL.parameters.type, "object");
    assert.deepEqual(WEBXR_TOOL.parameters.required, ["pedido"]);
  });

  it("crea, modifica y conserva el HTML cuando la respuesta es solo conversacional", async () => {
    const seen: { messages: ChatMessage[]; currentHtml?: string }[] = [];
    await withServer((messages, currentHtml) => {
      seen.push({ messages, currentHtml });
      const last = messages.at(-1)!.content;
      if (last.startsWith("¿")) return ["<assistant-response>Es un planeta.</assistant-response>"];
      return [`<webxr-html>${DOC(last)}</webxr-html>`, `<assistant-response>Hecho: ${last}</assistant-response>`];
    }, async (baseUrl) => {
      const session = createExperienceSession(createOrbitClient({ baseUrl, token: TOKEN }));
      const first = await session.request("Crea Marte");
      assert.equal(first.changed, true);
      assert.match(first.html, /Crea Marte/);
      assert.match(first.html, /profeia-preview-monitor/);
      assert.equal(first.response, "Hecho: Crea Marte");

      const question = await session.request("¿Qué es Marte?");
      assert.equal(question.changed, false);
      assert.match(question.html, /Crea Marte/);

      await session.request("Hazlo más rojo");
      const last = seen.at(-1)!;
      assert.match(String(last.currentHtml), /Crea Marte/);
      assert.deepEqual(last.messages.map((message) => message.role), ["user", "assistant", "user", "assistant", "user"]);
      assert.equal(last.messages[1].content, "Hecho: Crea Marte");
      assert.match(session.html, /Hazlo más rojo/);

      const restored = createExperienceSession(createOrbitClient({ baseUrl, token: TOKEN }));
      restored.restore(JSON.parse(JSON.stringify(session)));
      assert.equal(restored.html, session.html);
    });
  });

  it("informa token inválido y límite de uso con su estado", async () => {
    await withServer(() => ["<assistant-response>ok</assistant-response>"], async (baseUrl) => {
      const bad = createExperienceSession(createOrbitClient({ baseUrl, token: "x".repeat(40) }));
      await assert.rejects(bad.request("Hola"), (error: InstanceType<typeof OrbitApiError>) => error.status === 401);

      const session = createExperienceSession(createOrbitClient({ baseUrl, token: TOKEN }));
      await session.request("uno");
      await assert.rejects(session.request("dos"), (error: InstanceType<typeof OrbitApiError>) => error.status === 429 && Number(error.retryAfter) > 0);
    }, { chatRequestsPerApiClient: 1 });
  });

  it("recorta el historial a 30 mensajes empezando por el usuario", async () => {
    let lengths: number[] = [];
    await withServer((messages) => {
      lengths.push(messages.length);
      assert.equal(messages[0].role, "user");
      return ["<assistant-response>ok</assistant-response>"];
    }, async (baseUrl) => {
      const session = createExperienceSession(createOrbitClient({ baseUrl, token: TOKEN }));
      for (let index = 0; index < 18; index += 1) await session.request(`pedido ${index}`);
      assert.ok(Math.max(...lengths) <= 30);
    });
  });
});
