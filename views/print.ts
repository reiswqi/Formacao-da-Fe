// Gabarit d’impression A4 pour la génération des PDF (texte sélectionnable, sommaire, pagination).
import { esc } from '../lib/text.ts';
import { pathToFileURL } from 'node:url';

const F = (n: string) => pathToFileURL(new URL(`../public/fonts/${n}`, import.meta.url).pathname).href;

export function printCss(lowInk: boolean): string {
  return `
@font-face{font-family:"DM Sans";src:url(${F('dm-sans-latin-400-normal.woff2')})}
@font-face{font-family:"DM Sans";font-style:italic;src:url(${F('dm-sans-latin-400-italic.woff2')})}
@font-face{font-family:"DM Sans";font-weight:600 700;src:url(${F('dm-sans-latin-700-normal.woff2')})}
@font-face{font-family:"DM Serif Display";src:url(${F('dm-serif-display-latin-400-normal.woff2')})}
@page{size:A4;margin:20mm 18mm 22mm}
*{box-sizing:border-box}
body{margin:0;font:10.5pt/1.55 "DM Sans",Arial,sans-serif;color:#172132;background:#fff}
h1,h2,h3{font-family:"DM Serif Display",Georgia,serif;font-weight:400;line-height:1.2;break-after:avoid;color:#172132}
h1{font-size:24pt;margin:0 0 8mm} h2{font-size:15pt;margin:9mm 0 3mm;padding-top:2mm;border-top:.6pt solid ${lowInk ? '#999' : '#C9A962'}} h3{font-size:12pt;margin:6mm 0 2mm} h4{font-size:10.5pt;margin:4mm 0 2mm}
p{margin:0 0 2.6mm;orphans:3;widows:3} ul,ol{margin:0 0 3mm;padding-left:6mm} li{margin-bottom:1mm;break-inside:avoid}
a{color:inherit;text-decoration:none}
.couverture{height:250mm;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;break-after:page;${lowInk ? 'border:1pt solid #999' : 'background:#0C0C0E;color:#F7F3EA'};margin:-20mm -18mm 0;padding:20mm}
.couverture h1{color:${lowInk ? '#172132' : '#F7F3EA'};font-size:30pt;max-width:150mm}
.couverture .sur{letter-spacing:.2em;text-transform:uppercase;font-size:9pt;color:${lowInk ? '#555' : '#DFC07A'};margin-bottom:6mm}
.couverture svg{width:42mm;height:auto;margin-bottom:10mm}
.couverture .mentions{margin-top:14mm;font-size:8.5pt;opacity:.8;max-width:130mm}
.sommaire{break-after:page} .sommaire ol{list-style:none;padding:0} .sommaire li{display:flex;gap:4mm;border-bottom:.4pt dotted #aaa;padding:1.4mm 0}
.chapitre{break-before:page}
.encadre,.priere,.dialogue,.question,.copier,.checklist,.verset,.chrono,.exercice-reponse,.outil{border:.6pt solid #c9c3b4;border-radius:3mm;padding:3mm 4mm;margin:0 0 4mm;break-inside:avoid}
.encadre-titre{font-size:7.5pt;letter-spacing:.12em;text-transform:uppercase;font-weight:700;color:${lowInk ? '#333' : '#6E5416'};margin-bottom:1.5mm}
.priere{border-left:2.5pt solid ${lowInk ? '#999' : '#C9A962'};font-style:italic}
.encadre.attention{border-left:2.5pt solid #9a4a12}
.locuteur{font-weight:700}.locuteur::after{content:" :"}
.didascalie{font-style:italic;color:#555}
.verset blockquote{margin:0 0 1.5mm;font-family:"DM Serif Display",Georgia,serif;font-size:11.5pt}
.verset.paraphrase blockquote{font-family:"DM Sans";font-style:italic;font-size:10.5pt}
.verset figcaption{font-size:8.5pt;color:#555}
blockquote{margin:0 0 3mm;padding-left:4mm;border-left:1.5pt solid #C9A962;font-style:italic}
table{border-collapse:collapse;width:100%;font-size:9pt;margin-bottom:4mm} th,td{border:.5pt solid #b9b3a4;padding:1.6mm 2mm;text-align:left;vertical-align:top} thead th{background:${lowInk ? '#fff' : '#F1ECE0'}} tr{break-inside:avoid}
thead{display:table-header-group}
details{display:block} details>summary{font-weight:700;list-style:none;margin:2mm 0 1mm}
details.reponse>summary::before{content:"Réponse commentée — "} details.reponse>summary{font-size:9pt}
textarea,input[type=text],input[type=date],input[type=time],input[type=number],select{display:block;width:100%;border:0;border-bottom:.6pt solid #888;background:none;font:inherit;min-height:9mm;resize:none;color:#172132}
textarea{min-height:16mm}
label.champ,.champ{display:block;margin-bottom:3mm} .champ>span{font-weight:700;display:block}
.aide-champ{font-size:8.5pt;color:#555;display:block}
label.case{display:flex;gap:3mm;align-items:flex-start;break-inside:avoid} label.case input{width:4mm;height:4mm;margin-top:1mm}
fieldset{border:.6pt solid #c9c3b4;border-radius:3mm;padding:3mm 4mm;margin:0 0 4mm} legend{font-weight:700;padding:0 2mm}
.actions,.no-print,button,.filtres,[data-filtres-etat]{display:none!important}
.sans-reponses details.reponse,.sans-reponses .encadre.animateur{display:none!important}
.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.note-version{font-size:8pt;color:#555;margin-top:8mm}
.ecrire{border-bottom:.5pt solid #999;height:8mm}
`;
}

export function volumeHtml(opts: { title: string; subtitle: string; lowInk: boolean; motif: string; chapters: { id: string; title: string; html: string }[]; mentions: string; bodyClass?: string }): string {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${esc(opts.title)}</title><style>${printCss(opts.lowInk)}</style></head>
<body class="${esc(opts.bodyClass ?? '')}">
<section class="couverture"><svg viewBox="0 0 120 140" aria-hidden="true"><g fill="none" stroke="${opts.lowInk ? '#555' : '#C9A962'}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${opts.motif}</g></svg>
<p class="sur">${esc(opts.subtitle)}</p><h1>${esc(opts.title)}</h1><p class="mentions">${esc(opts.mentions)}</p></section>
${opts.chapters.length > 1 ? `<nav class="sommaire"><h2 style="border:0">Sommaire</h2><ol>${opts.chapters.map((c) => `<li><a href="#${esc(c.id)}">${esc(c.title)}</a></li>`).join('')}</ol></nav>` : ''}
${opts.chapters.map((c, k) => `<article class="${k > 0 || opts.chapters.length > 1 ? 'chapitre' : ''}" id="${esc(c.id)}"><h1>${esc(c.title)}</h1>${c.html}</article>`).join('\n')}
</body></html>`;
}
