// The rules for what gets shown and with which title, kept free of Foundry so the tests can run them.

// Foundry's stand-in pictures. A creature with one of these has no real portrait to show.
export const PLACEHOLDERS = ["icons/svg/mystery-man.svg", "icons/svg/mystery-man-black.svg"];
const real = (src) => !!src && !PLACEHOLDERS.includes(src);

// The portrait is the actor's picture, the token image the one on the map. Either falls back to
// the other when it is only a placeholder.
export function pickArt({ portrait, token }, which = "portrait") {
  const [first, second] = which === "token" ? [token, portrait] : [portrait, token];
  if (real(first)) return first;
  if (real(second)) return second;
  return null;
}

// How the name shows on the players' screens:
//  "always" - the token's name for everyone,
//  "never"  - no name at all,
//  "sheet"  - only for players who may already open the creature's sheet (Foundry's own rule).
export function titleFor(mode, name) {
  if (mode === "never") return { title: "", showTitle: false };
  if (mode === "always") return { title: name, showTitle: true };
  return { title: name, showTitle: undefined };
}

// Who gets the picture: the chosen players who are online, or everyone online but you.
export function audience(users, { chosen, self }) {
  const online = users.filter((u) => u.active && u.id !== self);
  return chosen ? online.filter((u) => chosen.includes(u.id)) : online;
}
