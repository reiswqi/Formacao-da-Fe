// Couvertures typographiques (HTML + SVG). Les titres sont du vrai texte, lisible et indexable.
import { esc } from '../lib/text.ts';

const MOTIFS: Record<string, string> = {
  livre: '<path d="M60 40c-12-8-28-10-44-7v70c16-3 32-1 44 7 12-8 28-10 44-7V33c-16-3-32-1-44 7zM60 40v70" />',
  graine: '<path d="M60 112V64"/><path d="M60 78c-16 0-26-10-26-26 16 0 26 10 26 26zM60 66c13 0 22-8 22-22-13 0-22 8-22 22z"/><path d="M36 112h48"/>',
  rameau: '<path d="M30 110C50 80 70 60 96 34"/><path d="M48 86c-10-4-14-12-12-22 10 4 14 12 12 22zM62 70c-2-11 3-19 13-23 2 11-3 19-13 23zM74 56c-10-4-14-12-12-22 10 4 14 12 12 22z"/>',
  lumiere: '<circle cx="60" cy="66" r="18"/><path d="M60 30v10M60 92v10M24 66h10M86 66h10M35 41l7 7M78 84l7 7M85 41l-7 7M42 84l-7 7"/>',
};

export function coverHtml(title: string, subtitle: string, motif: keyof typeof MOTIFS | string, variant: 'portrait' | 'paysage' = 'portrait'): string {
  const m = MOTIFS[motif] ?? MOTIFS.livre;
  const ratio = variant === 'portrait' ? '3 / 4' : '16 / 9';
  return `<figure class="couv" style="aspect-ratio:${ratio}">
<svg viewBox="0 0 120 140" aria-hidden="true" focusable="false" class="couv-motif"><g fill="none" stroke="#C9A962" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${m}</g></svg>
<figcaption><span class="couv-sur">${esc(subtitle)}</span><span class="couv-titre">${esc(title)}</span></figcaption></figure>`;
}

export const COVER_CSS = `.couv{margin:0;position:relative;width:100%;max-width:280px;border-radius:12px;overflow:hidden;background:radial-gradient(120% 80% at 50% 10%,#2b2414 0,#171719 55%,#0C0C0E 100%);border:1px solid #C9A96266;display:flex;flex-direction:column;justify-content:space-between;padding:8% 9%;color:#F7F3EA}
.couv-motif{width:46%;height:auto;align-self:center;margin-top:4%}
.couv figcaption{display:flex;flex-direction:column;gap:6px;text-align:center}
.couv-sur{font:600 .62rem/1.2 var(--ui);letter-spacing:.16em;text-transform:uppercase;color:#DFC07A}
.couv-titre{font-family:var(--titre);font-size:clamp(.95rem,1.1vw + .5rem,1.25rem);line-height:1.15;color:#F7F3EA}
.couv.mini{max-width:84px;padding:10%} .couv.mini .couv-titre{font-size:.55rem} .couv.mini .couv-sur{display:none}`;

export const PRODUCT_MOTIF: Record<string, string> = {
  MAIN: 'graine', OB01: 'lumiere', OB02: 'rameau', OB03: 'graine', OB04: 'lumiere', OB05: 'livre', OB06: 'rameau', OB07: 'graine', OB08: 'livre', ECOLE: 'livre',
};
