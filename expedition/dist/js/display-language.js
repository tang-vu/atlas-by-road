// A shared link can request a language independently of the device preference.
export function displayLanguage() {
  const requested = new URLSearchParams(globalThis.location?.search).get("lang");
  if (requested === "en" || requested === "vi") return requested;
  try {
    return localStorage.getItem("atlas-display-language-v1") === "vi" ? "vi" : "en";
  } catch {
    return "en";
  }
}
