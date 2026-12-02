import assert from "node:assert/strict";
import { it } from "node:test";
import { errorMessage } from "../src/errorMessage";

it("traduce los cortes de red del navegador y conserva los mensajes propios", () => {
  for (const message of ["Failed to fetch", "Load failed", "NetworkError when attempting to fetch resource.", "network error"]) {
    assert.match(errorMessage(new TypeError(message), "x"), /No se pudo conectar con el servidor/);
  }
  assert.equal(errorMessage(new Error("No existe la escena."), "x"), "No existe la escena.");
  assert.equal(errorMessage(new TypeError("Cannot read properties of undefined"), "x"), "Cannot read properties of undefined");
  assert.equal(errorMessage("texto", "Ocurrió un error inesperado."), "Ocurrió un error inesperado.");
  assert.equal(errorMessage(new Error(""), "Respaldo"), "Respaldo");
});
