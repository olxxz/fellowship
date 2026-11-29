export type ThemeChoice = "dark" | "light" | "system";
export const THEME_KEY = "fellowship:tema";

// Mesma cor do cabeçalho do conteúdo (bg-content) em cada tema; é a cor da barra do navegador/status.
const COLORS = { dark: "#1c1d22", light: "#ffffff" } as const;

/**
 * Roda antes da pintura (no <head>) para não piscar o tema errado. Com tema escolhido à mão, também fixa a cor da
 * barra do navegador (as metas theme-color seguem o sistema; o Safari do iPhone ficava com a barra da cor errada).
 */
export const themeScript = `try{var t=localStorage.getItem("${THEME_KEY}");if(t==="dark"||t==="light"){document.documentElement.dataset.theme=t;var f=function(){document.querySelectorAll('meta[name="theme-color"]').forEach(function(m){m.removeAttribute("media");m.setAttribute("content",t==="dark"?"${COLORS.dark}":"${COLORS.light}")})};f();document.addEventListener("DOMContentLoaded",f)}}catch(e){}`;

export function applyTheme(choice: ThemeChoice) {
  if (choice === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = choice;
  syncThemeColor(choice);
}

/** Atualiza a cor da barra do navegador para o tema que está valendo agora. */
export function syncThemeColor(choice: ThemeChoice) {
  const dark = choice === "dark" || (choice === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => {
    m.removeAttribute("media");
    m.content = dark ? COLORS.dark : COLORS.light;
  });
}
