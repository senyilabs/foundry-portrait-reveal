import { pickArt, titleFor, audience } from "./reveal.js";

const MODULE_ID = "portrait-reveal";
const { DialogV2 } = foundry.applications.api;
const { ImagePopout } = foundry.applications.apps;

const t = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));
const setting = (key) => game.settings.get(MODULE_ID, key);
const escape = (text) => foundry.utils.escapeHTML(text);
const isTile = (target) => target?.document?.documentName === "Tile";

// What a token or tile can show, and whose permissions decide if players see the name.
function artOf(target, which) {
  if (isTile(target)) return { src: target.document.texture.src || null, name: "", uuid: null };
  const token = target.document;
  const src = pickArt({ portrait: target.actor?.img, token: token.texture.src }, which);
  return { src, name: token.name, uuid: target.actor?.uuid ?? null };
}

// The hovered token or tile, else the one token you have selected.
function targetNow() {
  const hover = canvas.tokens?.hover ?? canvas.tiles?.hover;
  if (hover) return hover;
  const controlled = canvas.tokens?.controlled ?? [];
  return controlled.length === 1 ? controlled[0] : null;
}

/* -------------------------------------------- */
/*  Revealing                                   */
/* -------------------------------------------- */

// Shows the picture on the chosen players' screens (everyone online by default) and on yours.
function reveal(target, { which = "portrait", users, name = setting("name") } = {}) {
  if (!game.user.isGM || !target) return;
  const art = artOf(target, which);
  if (!art.src) return ui.notifications.warn(t("PREVEAL.Error.NoArt"));
  const to = audience(game.users.contents, { chosen: users, self: game.user.id });
  if (!to.length) return ui.notifications.warn(t("PREVEAL.Error.NoPlayers"));
  const { title, showTitle } = isTile(target) ? { title: "", showTitle: false } : titleFor(name, art.name);

  game.socket.emit("shareImage", { image: art.src, title, uuid: art.uuid, showTitle, users: users ? to.map((u) => u.id) : undefined });
  new ImagePopout({ src: art.src, uuid: art.uuid, showTitle: true, window: { title: art.name || t("PREVEAL.Title") } }).render({ force: true });
  ui.notifications.info(t("PREVEAL.Revealed", { names: to.map((u) => u.name).join(", ") }));
}

// A player looks at a token's picture on their own screen only.
function look(target) {
  if (!target || !(game.user.isGM || setting("players"))) return;
  if (!game.user.isGM && (!target.visible || target.document.hidden)) return;
  const art = artOf(target, "portrait");
  if (!art.src) return ui.notifications.warn(t("PREVEAL.Error.NoArt"));
  const { title, showTitle } = isTile(target) || game.user.isGM ? { title: art.name, showTitle: !!art.name } : titleFor(setting("name"), art.name);
  new ImagePopout({ src: art.src, uuid: art.uuid, showTitle, window: { title: title || t("PREVEAL.Title") } }).render({ force: true });
}

// Pick the picture, the players and whether the name shows before revealing.
async function openReveal(target) {
  if (!game.user.isGM || !target) return;
  const players = audience(game.users.contents, { self: game.user.id });
  if (!players.length) return ui.notifications.warn(t("PREVEAL.Error.NoPlayers"));
  const tile = isTile(target);
  const name = setting("name");
  const option = (value, label, chosen) => `<option value="${value}"${value === chosen ? " selected" : ""}>${t(label)}</option>`;
  const content = `
    ${tile ? "" : `<div class="form-group"><label>${t("PREVEAL.Dialog.Art")}</label><div class="form-fields"><select name="which">
      ${option("portrait", "PREVEAL.Dialog.Portrait", "portrait")}${option("token", "PREVEAL.Dialog.Token", "portrait")}
    </select></div></div>
    <div class="form-group"><label>${t("PREVEAL.Dialog.Name")}</label><div class="form-fields"><select name="name">
      ${option("sheet", "PREVEAL.Name.Sheet", name)}${option("always", "PREVEAL.Name.Always", name)}${option("never", "PREVEAL.Name.Never", name)}
    </select></div></div>`}
    <fieldset><legend>${t("PREVEAL.Dialog.Players")}</legend>
      ${players.map((u) => `<div class="form-group"><label class="checkbox"><input type="checkbox" name="user" value="${u.id}" checked> ${escape(u.name)}</label></div>`).join("")}
    </fieldset>`;
  const result = await DialogV2.prompt({
    window: { title: t("PREVEAL.Dialog.Title", { name: artOf(target, "portrait").name || t("PREVEAL.Title") }), icon: "fa-solid fa-eye" },
    position: { width: 500 },
    content,
    ok: {
      label: "PREVEAL.Dialog.Confirm",
      icon: "fa-solid fa-eye",
      callback: (event, button) => {
        const els = button.form.elements;
        const users = [...button.form.querySelectorAll("input[name=user]:checked")].map((i) => i.value);
        return { which: els.which?.value ?? "portrait", name: els.name?.value ?? name, users };
      },
    },
  });
  if (!result) return;
  if (!result.users.length) return ui.notifications.warn(t("PREVEAL.Error.NoPlayers"));
  reveal(target, result);
}

/* -------------------------------------------- */
/*  Hooks                                       */
/* -------------------------------------------- */

Hooks.once("init", () => {
  game.settings.register(MODULE_ID, "name", {
    name: "PREVEAL.Settings.Name.Name", hint: "PREVEAL.Settings.Name.Hint",
    scope: "world", config: true, type: String, default: "sheet",
    choices: { sheet: "PREVEAL.Name.Sheet", always: "PREVEAL.Name.Always", never: "PREVEAL.Name.Never" },
  });
  game.settings.register(MODULE_ID, "players", {
    name: "PREVEAL.Settings.Players.Name", hint: "PREVEAL.Settings.Players.Hint",
    scope: "world", config: true, type: Boolean, default: true,
  });
  const shift = foundry.helpers.interaction.KeyboardManager.MODIFIER_KEYS.SHIFT;
  const alt = foundry.helpers.interaction.KeyboardManager.MODIFIER_KEYS.ALT;
  game.keybindings.register(MODULE_ID, "reveal", {
    name: "PREVEAL.Keys.Reveal", editable: [{ key: "KeyZ", modifiers: [shift] }], restricted: true,
    onDown: () => { reveal(targetNow()); return true; },
  });
  game.keybindings.register(MODULE_ID, "revealTo", {
    name: "PREVEAL.Keys.RevealTo", editable: [{ key: "KeyX", modifiers: [shift] }], restricted: true,
    onDown: () => { openReveal(targetNow()); return true; },
  });
  game.keybindings.register(MODULE_ID, "look", {
    name: "PREVEAL.Keys.Look", editable: [{ key: "KeyZ", modifiers: [alt] }],
    onDown: () => { look(targetNow()); return true; },
  });
});

Hooks.once("ready", () => {
  game.modules.get(MODULE_ID).api = { reveal, look, openReveal };
});

// A button on the token and tile HUD: click to show everyone, right-click to choose.
function addButton(hud, html) {
  if (!game.user.isGM || html.querySelector(".portrait-reveal")) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "control-icon portrait-reveal";
  button.dataset.tooltip = "PREVEAL.Hud";
  button.setAttribute("aria-label", t("PREVEAL.Hud"));
  button.innerHTML = `<i class="fa-solid fa-eye" inert></i>`;
  button.addEventListener("click", () => reveal(hud.object));
  button.addEventListener("contextmenu", (event) => { event.preventDefault(); openReveal(hud.object); });
  html.querySelector(".col.left")?.append(button);
}
Hooks.on("renderTokenHUD", addButton);
Hooks.on("renderTileHUD", addButton);
