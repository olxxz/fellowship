"use client";

import { cx, Icon, playerColorStyle, type AccentColor, type IconName } from "@fellowship/ui";
import { PendingIconLink } from "@/components/nav/PendingLink";
import { RailList } from "./RailList";
import styles from "./Rail.module.sass";
import { keepDrawerOpen, useShell } from "./ShellContext";

export interface RailSpace {
  id: string;
  name: string;
  short: string;
  color: AccentColor;
  href: string;
  iconUrl?: string | null;
  /** Símbolo no lugar das iniciais (sem imagem). */
  iconSymbol?: string | null;
  /** Há mensagens não lidas. */
  unread?: boolean;
  /** Menções a você ainda não lidas. */
  mentions?: number;
}

export interface RailProps {
  homeHref: string;
  spaces: RailSpace[];
  /** Cenário aberto agora. Sem ele, o Início fica ativo. */
  activeSpaceId?: string;
  /** Página de criar Cenário. Sem ela, o botão fica desabilitado. */
  createHref?: string;
  /** Aventuras (histórias prontas): a vitrine e as que a pessoa começou, depois dos Cenários. */
  adventuresHref?: string;
  adventures?: RailSpace[];
  /** Vitrine de aventuras aberta (o Início não fica ativo). */
  adventuresActive?: boolean;
  /** Grupos prontos das aventuras (as histórias de cada saga). */
  adventureGroups?: Record<string, { name: string; items: string[] }>;
  /** A Forja (criar mapas, peças, personagens e criaturas), logo abaixo do Início. */
  forjaHref?: string;
  forjaActive?: boolean;
}

/** Barra de Cenários: Início, um ícone por Cenário e o botão de criar. */
export function Rail({ homeHref, spaces, activeSpaceId, createHref, adventuresHref, adventures = [], adventuresActive, adventureGroups, forjaHref, forjaActive }: RailProps) {
  const homeActive = !activeSpaceId && !adventuresActive && !forjaActive;
  const { closeDrawer } = useShell();
  return (
    <div className={styles.rail}>
      <ul className={styles.list}>
        <li className={cx(styles.item, homeActive && styles.active)}>
          <PendingIconLink href={homeHref} className={cx(styles.icon, styles.home)} aria-label="Início" aria-current={homeActive ? "page" : undefined} title="Início" onClick={keepDrawerOpen}>
            <Icon name="home" size={22} />
          </PendingIconLink>
        </li>
        {forjaHref && (
          <li className={cx(styles.item, forjaActive && styles.active)}>
            <PendingIconLink href={forjaHref} className={cx(styles.icon, styles.home)} aria-label="Forja" aria-current={forjaActive ? "page" : undefined} title="Forja: criar mapas, peças, personagens e criaturas" onClick={closeDrawer}>
              <Icon name="anvil" size={22} />
            </PendingIconLink>
          </li>
        )}
      </ul>
      <span className={styles.separator} aria-hidden="true" />
      <RailList
        prefKey="barra:cenarios"
        label="Cenários"
        items={spaces}
        activeId={activeSpaceId}
        render={(space) => {
          const active = space.id === activeSpaceId;
          return (
            <div className={cx(styles.item, active && styles.active, !active && space.unread && styles.unread)}>
              <PendingIconLink
                href={space.href}
                className={styles.icon}
                draggable={false}
                style={playerColorStyle(space.color, space.iconUrl ? { backgroundImage: `url("${space.iconUrl}")`, backgroundSize: "cover", backgroundPosition: "center" } : undefined)}
                aria-label={`${space.name}${space.mentions ? `, ${space.mentions} ${space.mentions === 1 ? "menção" : "menções"}` : space.unread ? ", mensagens não lidas" : ""}`}
                aria-current={active ? "page" : undefined}
                title={space.name}
                onClick={keepDrawerOpen}
              >
                {!space.iconUrl && (space.iconSymbol ? <Icon name={space.iconSymbol as IconName} size={22} /> : space.short)}
                {!active && !!space.mentions && (
                  <span className={styles.badge} aria-hidden="true">
                    {space.mentions > 99 ? "99+" : space.mentions}
                  </span>
                )}
              </PendingIconLink>
            </div>
          );
        }}
      />
      {adventuresHref && (
        <>
          <span className={styles.separator} aria-hidden="true" />
          <ul className={styles.list} aria-label="Aventuras">
            <li className={cx(styles.item, adventuresActive && styles.active)}>
              <PendingIconLink
                href={adventuresHref}
                className={cx(styles.icon, styles.home)}
                aria-label="Aventuras"
                aria-current={adventuresActive ? "page" : undefined}
                title="Aventuras"
                onClick={keepDrawerOpen}
              >
                <Icon name="book" size={22} />
              </PendingIconLink>
            </li>
          </ul>
          <RailList
            prefKey="barra:aventuras"
            defaultGroups={adventureGroups}
            label="Aventuras começadas"
            items={adventures}
            activeId={activeSpaceId}
            render={(a) => {
              const active = a.id === activeSpaceId;
              return (
                <div className={cx(styles.item, active && styles.active)}>
                  <PendingIconLink
                    href={a.href}
                    className={styles.icon}
                    draggable={false}
                    style={playerColorStyle(a.color, a.iconUrl ? { backgroundImage: `url("${a.iconUrl}")`, backgroundSize: "cover", backgroundPosition: "center" } : undefined)}
                    aria-label={a.name}
                    aria-current={active ? "page" : undefined}
                    title={a.name}
                    onClick={keepDrawerOpen}
                  >
                    {!a.iconUrl && a.short}
                  </PendingIconLink>
                </div>
              );
            }}
          />
        </>
      )}
      {createHref ? (
        <PendingIconLink href={createHref} className={styles.add} aria-label="Criar Cenário" title="Criar Cenário" onClick={closeDrawer}>
          <Icon name="plus" size={22} />
        </PendingIconLink>
      ) : (
        <button type="button" className={styles.add} aria-label="Criar Cenário (só no app com login)" title="Criar Cenário (só no app com login)" disabled>
          <Icon name="plus" size={22} />
        </button>
      )}
    </div>
  );
}
