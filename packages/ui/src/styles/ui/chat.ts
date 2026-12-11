// packages/ui/src/styles/ui/chat.ts

// Classes propres au chat, construites uniquement avec les tokens sémantiques du design system
// (jamais de couleur en dur). Les états ne reposent pas sur la couleur seule : bordure
// pointillée, point creux, icône et libellé texte.
// Les tokens `chat-*` (bulles, séparateurs, survol) sont définis par l'application qui monte le
// chat (apps/chat/src/index.css).
import { cn } from '../../lib/utils'

const focus = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

// Sur écran à pointeur précis, les actions d'un message n'apparaissent qu'au survol ou au focus ;
// sur écran tactile elles restent visibles (pas de survol possible).
const hoverReveal = cn(
  '[@media(hover:hover)]:opacity-0',
  '[@media(hover:hover)]:group-hover:opacity-100',
  '[@media(hover:hover)]:group-focus-within:opacity-100',
)

// Bouton textuel compact : actions de message, bandeaux, liens d'état
const textButton = cn(
  'rounded-md px-2 py-1 text-foreground/70 transition-colors hover:bg-chat-row-hover hover:text-foreground disabled:opacity-50',
  focus,
)

// Bouton rond à icône seule (en-tête, actions de message). Zone tactile confortable.
const iconButton = cn(
  'inline-grid size-9 shrink-0 place-items-center rounded-full text-foreground/65 transition-colors',
  'hover:bg-chat-row-hover hover:text-foreground disabled:opacity-50',
  focus,
)

export const chat = {
  focus,
  textButton,
  iconButton,

  shell: 'flex h-full min-h-0 flex-col bg-chat-surface text-foreground',
  header: 'flex min-h-14 items-center gap-2 border-b border-chat-divider bg-chat-surface px-2 md:px-4',
  backLink: cn('inline-grid size-9 shrink-0 place-items-center rounded-full text-foreground/70 hover:bg-chat-row-hover md:hidden', focus),
  headerAvatar: 'grid size-10 shrink-0 place-items-center rounded-full bg-chat-row-active text-sm font-semibold text-foreground',
  dot: 'inline-block size-2 shrink-0 rounded-full border',
  banner: 'flex items-center gap-2 border-b border-chat-divider bg-chat-row-active px-4 py-2 text-foreground',

  listWrap: 'relative min-h-0 flex-1',
  // overflow-anchor: la position est restaurée à la main (Safari ne l'implémente pas) ;
  // laisser le navigateur ancrer aussi corrigerait deux fois.
  scroller: 'h-full overflow-y-auto overscroll-contain px-3 py-4 md:px-6 [overflow-anchor:none]',
  // Chaque jour est un groupe : l'étiquette ne colle en haut que pendant que son jour défile,
  // puis est poussée par la suivante (collées dans une même liste, elles s'empilaient).
  dayGroup: 'relative',
  day: 'pointer-events-none sticky top-1 z-10 my-4 flex justify-center',
  dayLabel: 'rounded-full bg-chat-surface-raised px-3 py-1 text-foreground/70 shadow-sm ring-1 ring-chat-divider',
  note: 'py-2 text-center text-foreground/60',
  jumpPill: cn(
    'absolute bottom-3 left-1/2 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-chat-surface-raised px-4 py-2 text-foreground shadow-lg ring-1 ring-chat-divider',
    focus,
  ),

  // Ligne d'un message : avatar (pairs) + corps. Le corps porte nom, bulle et actions.
  row: 'group flex gap-2',
  avatar: 'size-8 shrink-0 cursor-default select-none border border-border/40 bg-muted text-xs',
  avatarSpacer: 'size-8 shrink-0',
  body: 'flex min-w-0 max-w-[min(36rem,82%)] flex-col',
  author: 'mb-1 px-1 font-medium text-foreground/80',
  // Pas de bordure : la bulle se distingue par sa teinte. select-none + touch-callout : le maintien
  // copie le message au lieu d'ouvrir le menu de sélection du système.
  bubble: 'relative max-w-full break-words [@media(pointer:coarse)]:select-none rounded-2xl px-3.5 py-2 shadow-xs transition-shadow [-webkit-touch-callout:none]',
  bubbleOwn: 'rounded-tr-xs bg-primary text-primary-foreground',
  bubbleOther: 'rounded-tl-xs bg-muted/80 text-foreground dark:bg-muted',
  bubbleSending: 'opacity-70',
  bubbleFailed: 'border border-destructive/50 bg-destructive/10 text-foreground',
  highlight: 'ring-2 ring-foreground/50 opacity-90',
  quote: 'mb-2 flex w-full flex-col rounded-r-md border-l-2 px-2.5 py-1 text-left transition-opacity',
  quoteOwn: 'border-primary-foreground/50 bg-primary-foreground/10 text-primary-foreground',
  quoteOther: 'border-primary/50 bg-background/50 text-foreground',
  quoteTextOwn: 'text-primary-foreground/90',
  quoteTextOther: 'text-muted-foreground',
  // Pied de bulle : heure et état, à l'intérieur comme dans une messagerie
  footer: 'mt-1 flex items-center justify-end gap-1.5 text-[0.65rem] leading-none',
  footerOwn: 'text-primary-foreground/70',
  footerOther: 'text-muted-foreground',
  statusButton: cn('inline-grid size-5 place-items-center rounded-full', focus),
  meta: 'mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 px-1 text-foreground/55',
  actions: cn('flex items-center gap-0.5', hoverReveal),
  editor: cn(
    'min-h-[2.5rem] w-full min-w-[16rem] resize-none rounded-[var(--radius)] border border-border bg-input-surface px-3 py-2 text-foreground focus-visible:border-input-focus',
    focus,
  ),

  composer: 'border-t border-chat-divider bg-chat-surface px-3 py-2 md:px-6 md:py-3',
  // Champ + bouton d'envoi dans une même capsule : un seul bloc visuel, comme les messageries modernes
  composerBox: 'flex items-end gap-1 rounded-3xl bg-chat-surface-raised py-1.5 pl-4 pr-1.5 ring-1 ring-chat-divider focus-within:ring-2 focus-within:ring-ring',
  field: 'max-h-40 min-h-[2.5rem] w-full resize-none bg-transparent py-2 text-foreground outline-none placeholder:text-foreground/50',
  sendButton: cn(
    'inline-grid size-10 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition-all',
    'hover:shadow-[0_0_0_3px_var(--color-fill-subtle)] disabled:bg-transparent disabled:text-foreground/30 disabled:shadow-none',
    focus,
  ),
  // Bandeau de citation : icône, auteur, extrait sur une ligne, croix (même schéma que chat-test)
  replyBar: 'mb-2 flex items-center gap-2 rounded-xl bg-chat-row-hover py-1.5 pl-3 pr-1.5',

  // Squelette : bloc pulsé pendant le chargement, à la place d'un texte « Chargement… »
  skeleton: 'animate-pulse rounded-2xl bg-chat-row-hover motion-reduce:animate-none',
} as const