import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import { SPANISH_STRINGS } from "../../frontend/src/i18n/es.ts";
import { interpolate, tf, translateIn, translateText } from "../../frontend/src/i18n/index.ts";
import { translateServerMessage } from "../../frontend/src/i18n/serverMessages.ts";

test("English returns the text unchanged", () => {
  assert.equal(translateText("Activity", "en"), "Activity");
});

test("Spanish translates a known interface string", () => {
  assert.equal(translateText("Activity", "es"), "Actividad");
  assert.equal(translateText("Cutoff unmet", "es"), "Por debajo del corte");
});

test("Spanish falls back to English for a string without a translation", () => {
  assert.equal(
    translateText("A string nobody translated yet", "es"),
    "A string nobody translated yet",
  );
});

test("every Spanish key is a non-empty string", () => {
  for (const [key, value] of Object.entries(SPANISH_STRINGS)) {
    assert.ok(key.length > 0, "empty key");
    assert.ok(value.trim().length > 0, `empty translation for ${key}`);
  }
});

test("tf interpolates translated templates", () => {
  assert.equal(
    interpolate("Added {name} to your library", { name: "X" }, "es"),
    "X añadido a tu biblioteca",
  );
  assert.equal(interpolate("Added {name}", {}, "en"), "Added {name}");
  assert.equal(interpolate("Queued {name}", {}, "es"), "Queued {name}");
  assert.equal(interpolate("Cost {amount}", { amount: "$&5" }, "en"), "Cost $&5");
  assert.equal(tf("Added {name}", { name: "X" }), "Added X");
});

test("tc resolves context keys and ignores the plain key", () => {
  assert.equal(translateText("Done", "es"), "Completada");
  assert.equal(translateIn("share", "Done", "es"), "Hecho");
  assert.equal(translateIn("share", "Done", "en"), "Done");
  // "Cancel" has a plain key, but not in the "share" context: it must not borrow it.
  assert.equal(translateText("Cancel", "es"), "Cancelar");
  assert.equal(translateIn("share", "Cancel", "es"), "Cancel");
  assert.equal(translateIn("nowhere", "Done", "es"), "Done");
});

test("server messages translate known text and pass unknown through", () => {
  assert.equal(translateServerMessage("Track not found", "es"), "Pista no encontrada");
  assert.equal(translateServerMessage("Some new backend text", "es"), "Some new backend text");
});
