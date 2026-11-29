"use client";

import { Menu } from "@fellowship/ui";
import { usePref } from "@/lib/prefs";
import { applyTheme, type ThemeChoice } from "@/lib/theme";

/** Escolha de tema (escuro, claro, sistema), salva no navegador e aplicada recarregando o app. Usada nos menus dos painéis. */
export function ThemeMenuGroup() {
  const [theme, setTheme] = usePref<ThemeChoice>("tema", "system");
  return (
    <Menu.Group label="Aparência">
      <Menu.RadioGroup
        value={theme}
        onValueChange={(value: ThemeChoice) => {
          setTheme(value);
          applyTheme(value);
          // Recarrega o app inteiro (barras laterais e a barra do navegador/Safari incluídas): sem isso, o iPhone
          // continuava com a barra de cima na cor do tema antigo até reabrir.
          setTimeout(() => window.location.reload(), 120);
        }}
      >
        <Menu.RadioItem value="dark" icon="moon">
          Escuro
        </Menu.RadioItem>
        <Menu.RadioItem value="light" icon="sun">
          Claro
        </Menu.RadioItem>
        <Menu.RadioItem value="system" icon="screen">
          Seguir o sistema
        </Menu.RadioItem>
      </Menu.RadioGroup>
    </Menu.Group>
  );
}
