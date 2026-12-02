import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp, parseApiTokens, type ApiToken } from "./app.js";
import { createProviderRegistry, type ProviderRegistry } from "./llm/index.js";
import { createGenerator } from "./orchestrator.js";

const serverDirectory = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(serverDirectory, "../../.env") });

const accessPassword = process.env.ACCESS_PASSWORD;
const rawLogDir = process.env.LLM_RAW_DEBUG === "true" ? path.resolve(serverDirectory, "../../.experiments") : undefined;
const port = Number(process.env.PORT) || 3000;

if (!accessPassword) {
  console.error("Falta ACCESS_PASSWORD en el archivo .env de la raíz.");
  process.exit(1);
}

let registry: ProviderRegistry;
let apiTokens: ApiToken[];
try {
  registry = createProviderRegistry(process.env);
  apiTokens = parseApiTokens(process.env.API_TOKENS);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

// En Railway, su proxy de borde sobrescribe X-Real-IP con la IP del cliente y la cantidad de saltos no
// es fija, así que `trust proxy` de Express no sirve ahí (respuesta del equipo de Railway en
// station.railway.com, 2026-10; no medido en este servicio). Si la cabecera no llega, el servidor avisa en el log.
// Ojo: otro servicio del mismo proyecto que llegue por la red privada podría mandar esa cabecera.
const clientIpHeader = process.env.CLIENT_IP_HEADER || (process.env.RAILWAY_ENVIRONMENT_NAME ? "x-real-ip" : undefined);

function positiveInteger(name: string) {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return undefined;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) {
    console.error(`${name} debe ser un entero mayor que 0 (valor actual: ${raw}).`);
    process.exit(1);
  }
  return value;
}

const corsOrigins = (process.env.CORS_ORIGINS ?? "").split(",").map((origin) => origin.trim()).filter(Boolean);
const clientDist = path.resolve(serverDirectory, "../../client/dist");
const app = createApp({
  generateReply: createGenerator(registry.get, { rawLogDir }),
  providers: registry.providers.map(({ id, label, model }) => ({ id, label, model })),
  defaultProvider: registry.defaultId,
  accessPassword,
  apiTokens,
  corsOrigins,
  clientDist,
  clientIpHeader,
  chatRequestsPerSession: positiveInteger("CHAT_REQUESTS_PER_SESSION"),
  chatRequestsPerApiClient: positiveInteger("CHAT_REQUESTS_PER_API_CLIENT"),
  chatRequestsPerHour: positiveInteger("CHAT_REQUESTS_PER_HOUR"),
});

app.listen(port, () => {
  const providers = registry.providers.map((provider) => `${provider.id} (${provider.model})`).join(", ");
  console.log(`Servidor listo en http://localhost:${port} | proveedores: ${providers} | predeterminado: ${registry.defaultId} | clientes API: ${apiTokens.length}`);
});
