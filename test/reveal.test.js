import { test } from "node:test";
import assert from "node:assert/strict";
import { pickArt, titleFor, audience } from "../scripts/reveal.js";

test("the portrait is shown, or the token image when there is no portrait", () => {
  assert.equal(pickArt({ portrait: "a.webp", token: "t.webp" }), "a.webp");
  assert.equal(pickArt({ portrait: "icons/svg/mystery-man.svg", token: "t.webp" }), "t.webp");
  assert.equal(pickArt({ portrait: "a.webp", token: "t.webp" }, "token"), "t.webp");
  assert.equal(pickArt({ portrait: "a.webp", token: "" }, "token"), "a.webp");
  assert.equal(pickArt({ portrait: "icons/svg/mystery-man.svg", token: "icons/svg/mystery-man.svg" }), null);
});

test("the name shows always, never, or by Foundry's sheet rule", () => {
  assert.deepEqual(titleFor("always", "Lich"), { title: "Lich", showTitle: true });
  assert.deepEqual(titleFor("never", "Lich"), { title: "", showTitle: false });
  assert.deepEqual(titleFor("sheet", "Lich"), { title: "Lich", showTitle: undefined });
});

test("only online players other than you, narrowed to the chosen ones", () => {
  const users = [{ id: "gm", active: true }, { id: "a", active: true }, { id: "b", active: false }, { id: "c", active: true }];
  assert.deepEqual(audience(users, { self: "gm" }).map((u) => u.id), ["a", "c"]);
  assert.deepEqual(audience(users, { self: "gm", chosen: ["c", "b"] }).map((u) => u.id), ["c"]);
});
