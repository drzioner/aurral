import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import { SPANISH_STRINGS } from "../../frontend/src/i18n/es.ts";
import { interpolate, tf, translateText } from "../../frontend/src/i18n/index.ts";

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
  assert.equal(interpolate("Added {name}", {}, "es"), "Added {name}");
  assert.equal(interpolate("Cost {amount}", { amount: "$&5" }, "en"), "Cost $&5");
  assert.equal(tf("Added {name}", { name: "X" }), "Added X");
});
