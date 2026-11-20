// End-to-end check in the victory-test world: the GM "Tester" reveals, "Player A" and "Player B" watch.
// Run from this folder with Foundry up: node dev/reveal-check.mjs
import { chromium } from "playwright-core";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
setTimeout(() => { console.log("FAIL  watchdog: stuck for 4 minutes"); process.exit(1); }, 240000);
const b = await chromium.launch();
const errs = [];
async function login(name) {
  const p = await (await b.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  p.on("pageerror", (e) => errs.push(`${name} pageerror: ${e.message}`));
  p.on("console", (m) => { if (m.type() === "error" && !/404/.test(m.text())) errs.push(`${name} console: ${m.text().slice(0, 400)}`); });
  let id;
  for (let tries = 0; !id && tries < 20; tries++) {
    if (tries) await sleep(3000);
    await p.goto("http://localhost:30000/join", { waitUntil: "networkidle" });
    id = await p.evaluate((n) => [...document.querySelectorAll("select[name=userId] option")].find((o) => o.textContent.trim() === n)?.value, name);
  }
  await p.selectOption("select[name=userId]", id);
  await p.click("button[name=join]");
  await p.waitForFunction(() => globalThis.game?.ready === true, null, { timeout: 60000 });
  return p;
}
const check = (label, ok, detail = "") => console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? "  " + JSON.stringify(detail) : ""}`);

let gm = await login("Tester");
await gm.evaluate(async () => {
  const config = game.settings.get("core", "moduleConfiguration");
  if (!config["portrait-reveal"]) await game.settings.set("core", "moduleConfiguration", { ...config, "portrait-reveal": true });
  if (!game.users.getName("Player B")) await User.create({ name: "Player B", role: CONST.USER_ROLES.PLAYER });
});
await gm.evaluate(() => game.socket.emit("reload"));
await sleep(1500);
await gm.close();
gm = await login("Tester");
await sleep(2000);
check("module active", await gm.evaluate(() => game.modules.get("portrait-reveal")?.active));

const ids = await gm.evaluate(async () => {
  await game.settings.set("portrait-reveal", "name", "sheet");
  await game.settings.set("portrait-reveal", "players", true);
  for (const s of game.scenes.filter((s) => s.getFlag("world", "prTest"))) await s.delete();
  for (const a of game.actors.filter((a) => a.getFlag("world", "prTest"))) await a.delete();
  const a = game.users.getName("Player A");
  const lich = await Actor.create({ name: "Lich", type: "npc", img: "icons/svg/skull.svg", ownership: { default: 0, [a.id]: 1 },
    flags: { world: { prTest: true } }, prototypeToken: { name: "Hooded Figure", texture: { src: "icons/svg/cowled.svg" } } });
  const scene = await Scene.create({ name: "Reveal test", flags: { world: { prTest: true } }, width: 1000, height: 1000, grid: { size: 100 }, tokenVision: false });
  const [token] = await scene.createEmbeddedDocuments("Token", [{ ...(await lich.getTokenDocument({ x: 300, y: 300 })).toObject() }]);
  const [tile] = await scene.createEmbeddedDocuments("Tile", [{ x: 600, y: 600, width: 200, height: 200, texture: { src: "icons/svg/book.svg" } }]);
  await scene.activate();
  return { token: token.id, tile: tile.id };
});
const pa = await login("Player A");
const pb = await login("Player B");
await sleep(3000);

// Each page's open picture windows: their picture and their title.
const popouts = (p) => p.evaluate(() => [...document.querySelectorAll(".image-popout")].map((e) => ({
  src: e.querySelector("img, video")?.getAttribute("src"), title: e.querySelector(".window-title")?.textContent.trim() ?? "",
})));
const closeAll = async () => { for (const p of [gm, pa, pb]) await p.evaluate(() => Promise.all([...foundry.applications.instances.values()].filter((a) => a.constructor.name === "ImagePopout").map((a) => a.close()))); await sleep(500); };
const run = async (code, arg) => { await gm.evaluate(code, arg); await sleep(1500); return { gm: await popouts(gm), a: await popouts(pa), b: await popouts(pb) }; };

let r = await run(({ token }) => game.modules.get("portrait-reveal").api.reveal(canvas.tokens.get(token)), ids);
check("everyone sees the portrait", r.a[0]?.src === "icons/svg/skull.svg" && r.b[0]?.src === "icons/svg/skull.svg" && r.gm[0]?.src === "icons/svg/skull.svg", r);
check("name only for the player who may see the sheet", r.a[0]?.title === "Hooded Figure" && r.b[0]?.title === "", r);
check("the GM's own copy shows the name", r.gm[0]?.title === "Hooded Figure", r.gm);
await closeAll();

r = await run(({ token }) => game.modules.get("portrait-reveal").api.reveal(canvas.tokens.get(token), { users: [game.users.getName("Player B").id], name: "always", which: "token" }), ids);
check("only the chosen player gets it", r.a.length === 0 && r.b.length === 1, r);
check("token image and name when asked", r.b[0]?.src === "icons/svg/cowled.svg" && r.b[0]?.title === "Hooded Figure", r.b);
await closeAll();

r = await run(({ token }) => game.modules.get("portrait-reveal").api.reveal(canvas.tokens.get(token), { name: "never" }), ids);
check("no name when hidden", r.a[0]?.title === "" && r.b[0]?.title === "", r);
await closeAll();

r = await run(({ tile }) => game.modules.get("portrait-reveal").api.reveal(canvas.tiles.get(tile)), ids);
check("tiles work", r.a[0]?.src === "icons/svg/book.svg" && r.b[0]?.src === "icons/svg/book.svg", r);
await closeAll();

await pb.evaluate(({ token }) => game.modules.get("portrait-reveal").api.look(canvas.tokens.get(token)), ids);
await sleep(1200);
r = { gm: await popouts(gm), a: await popouts(pa), b: await popouts(pb) };
check("a player can look for themselves only", r.b.length === 1 && r.a.length === 0 && r.gm.length === 0 && r.b[0].title === "", r);
await closeAll();
await gm.evaluate(() => game.settings.set("portrait-reveal", "players", false));
await sleep(800);
await pb.evaluate(({ token }) => game.modules.get("portrait-reveal").api.look(canvas.tokens.get(token)), ids);
await sleep(800);
check("players can't look when the GM turns it off", (await popouts(pb)).length === 0);
await gm.evaluate(() => game.settings.set("portrait-reveal", "players", true));

// The HUD button: click shows everyone, right-click opens the chooser.
await gm.evaluate(({ token }) => { const t = canvas.tokens.get(token); t.control({ releaseOthers: true }); canvas.hud.token.bind(t); }, ids);
await sleep(1000);
check("HUD has the button", await gm.evaluate(() => !!document.querySelector("#token-hud .portrait-reveal")));
await gm.evaluate(() => document.querySelector("#token-hud .portrait-reveal").click());
await sleep(1500);
check("HUD click shows everyone", (await popouts(pa)).length === 1 && (await popouts(pb)).length === 1);
await closeAll();
await gm.evaluate(() => document.querySelector("#token-hud .portrait-reveal").dispatchEvent(new MouseEvent("contextmenu", { bubbles: true })));
await sleep(1000);
const dialog = await gm.evaluate(() => {
  const d = [...document.querySelectorAll("dialog.application")].at(-1);
  return d && { players: [...d.querySelectorAll("input[name=user]")].map((i) => i.parentElement.textContent.trim()), art: [...d.querySelectorAll("select[name=which] option")].map((o) => o.value) };
});
check("chooser lists the online players and both pictures", dialog?.players.join() === "Player A,Player B" && dialog.art.join() === "portrait,token", dialog);
await gm.screenshot({ path: "dev/dialog.png" });
await gm.evaluate(() => {
  const d = [...document.querySelectorAll("dialog.application")].at(-1);
  d.querySelector("input[name=user]").checked = false; // untick Player A
  d.querySelector("button[data-action=ok]").click();
});
await sleep(1500);
check("chooser reveals to the ticked players only", (await popouts(pa)).length === 0 && (await popouts(pb)).length === 1);
await pb.screenshot({ path: "dev/player.png" });
await closeAll();

check("keys registered", await gm.evaluate(() => ["reveal", "revealTo", "look"].every((k) => game.keybindings.get("portrait-reveal", k)?.length)));
check("no errors in the browser", errs.length === 0, errs.slice(0, 5));
await b.close();
process.exit(0);
