// Mini-langage éditorial (sous-ensemble de Markdown + blocs « ::: »).
// Tout le texte est échappé : le contenu éditorial ne peut pas injecter de HTML.
// Documentation complète : docs/manuel-edition.md

import { esc, normalize, wordCount } from './text.ts';

export interface Frontmatter { [k: string]: unknown }

export interface SectionInfo { id: string; title: string; level: number; classes: string[] }

export interface RenderContext {
  /** Texte biblique vérifié par référence normalisée, ou undefined */
  verse: (ref: string) => { text: string; translation: string } | undefined;
  /** Résout un lien interne [[type:cible|texte]] en URL, ou null si inaccessible */
  link: (kind: string, target: string) => string | null;
  /** Nom de la variante : élève, animateur (affiche les blocs ::: animateur) */
  variant: 'eleve' | 'animateur';
  /** Préfixe des identifiants de champs enregistrés (réponses privées, cases à cocher) */
  itemId: string;
  /** Outils interactifs fournis par le serveur (::: outil nom) */
  tool?: (name: string, args: string, inner: string) => string;
}

export interface RenderResult {
  html: string;
  sections: SectionInfo[];
  words: number;
  references: string[];
  questions: number;
  plain: string;          // texte brut pour la recherche
  paragraphs: number;
  fields: string[];       // identifiants de champs interactifs
  pendingVerses: string[];// références sans texte vérifié
}

export function parseFrontmatter(src: string): { meta: Frontmatter; body: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(src);
  if (!m) return { meta: {}, body: src };
  const meta: Frontmatter = {};
  for (const line of m[1].split(/\r?\n/)) {
    const mm = /^([A-Za-z0-9_]+)\s*:\s*(.*)$/.exec(line);
    if (!mm) continue;
    const raw = mm[2].trim();
    let v: unknown = raw;
    if (/^[[{]/.test(raw) || /^-?\d+(\.\d+)?$/.test(raw) || raw === 'true' || raw === 'false') {
      try { v = JSON.parse(raw); } catch { v = raw; }
    } else if (/^".*"$/.test(raw)) v = raw.slice(1, -1);
    meta[mm[1]] = v;
  }
  return { meta, body: src.slice(m[0].length) };
}

/** « 1 Jean 5:13 » → « 1 Jean 5, 13 » (usage français). */
export function formatRef(ref: string): string {
  return ref.replace(/(\d+):(\d+)/g, '$1, $2').replace(/-/g, '–');
}

/** Typographie française : espaces insécables avant : ; ! ? » et après «. */
export function typo(s: string): string {
  return s.replace(/ ([;!?])/g, '\u202F$1').replace(/ ([:»])/g, '\u00A0$1').replace(/« /g, '«\u00A0').replace(/(\d) (%|€)/g, '$1\u00A0$2');
}

export function inline(s: string, ctx: RenderContext): string {
  let out = typo(esc(s));
  // liens internes [[type:cible|texte]]
  out = out.replace(/\[\[([a-z]+):([^|\]]+)\|([^\]]+)\]\]/g, (_m, kind: string, target: string, label: string) => {
    const url = ctx.link(kind, target);
    return url ? `<a href="${esc(url)}">${label}</a>` : `<span class="lien-indispo">${label}</span>`;
  });
  // liens externes [texte](https://…) — uniquement https
  out = out.replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, (_m, label: string, url: string) => `<a href="${url}" rel="noopener" target="_blank">${label}</a>`);
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  // références bibliques en ligne : {Actes 14:21-22}
  out = out.replace(/\{ref:([^}]+)\}/g, (_m, r: string) => `<span class="ref">${esc(formatRef(r))}</span>`);
  return out;
}

interface Block { type: string; args: string; lines: string[] }

function parseHeading(text: string): { title: string; id: string | null; classes: string[] } {
  const m = /^(.*?)\s*\{([^}]*)\}\s*$/.exec(text);
  if (!m) return { title: text, id: null, classes: [] };
  const parts = m[2].split(/\s+/).filter(Boolean);
  const id = parts.find((p) => p.startsWith('#'))?.slice(1) ?? null;
  const classes = parts.filter((p) => p.startsWith('.')).map((p) => p.slice(1));
  return { title: m[1], id, classes };
}

function slugId(s: string): string {
  return normalize(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'section';
}

export function render(body: string, ctx: RenderContext): RenderResult {
  const lines = body.replace(/\r/g, '').split('\n');
  const out: string[] = [];
  const sections: SectionInfo[] = [];
  const references: string[] = [];
  const pendingVerses: string[] = [];
  const fields: string[] = [];
  const plainParts: string[] = [];
  let questions = 0;
  let para = 0;
  let fieldN = 0;
  let sectionOpen = false;
  const usedIds = new Set<string>();

  const uniq = (id: string) => { let k = id; let n = 2; while (usedIds.has(k)) k = `${id}-${n++}`; usedIds.add(k); return k; };
  const pid = () => `p${++para}`;

  function renderLines(ls: string[]): string {
    const html: string[] = [];
    let i = 0;
    while (i < ls.length) {
      const line = ls[i];
      if (!line.trim()) { i++; continue; }
      // bloc :::
      const bm = /^:::\s*([a-z-]+)\s*(.*)$/.exec(line);
      if (bm) {
        const blk: Block = { type: bm[1], args: bm[2].trim(), lines: [] };
        let depth = 1; i++;
        while (i < ls.length) {
          if (/^:::\s*[a-z-]+/.test(ls[i])) depth++;
          else if (/^:::\s*$/.test(ls[i])) { depth--; if (depth === 0) break; }
          blk.lines.push(ls[i]); i++;
        }
        i++;
        html.push(renderBlock(blk));
        continue;
      }
      const h = /^(#{2,4})\s+(.*)$/.exec(line);
      if (h) {
        const level = h[1].length;
        const ph = parseHeading(h[2]);
        const id = uniq(ph.id ?? slugId(ph.title));
        plainParts.push(ph.title);
        if (level === 2) {
          if (sectionOpen) html.push('</section>');
          sections.push({ id, title: ph.title, level, classes: ph.classes });
          html.push(`<section class="bloc ${ph.classes.map((c) => 'tag-' + esc(c)).join(' ')}" id="${esc(id)}" data-tags="${esc(ph.classes.join(' '))}"><h2>${inline(ph.title, ctx)}</h2>`);
          sectionOpen = true;
        } else {
          if (level === 3) sections.push({ id, title: ph.title, level, classes: ph.classes });
          html.push(`<h${level} id="${esc(id)}">${inline(ph.title, ctx)}</h${level}>`);
        }
        i++; continue;
      }
      if (/^\|/.test(line)) {
        const rows: string[][] = [];
        while (i < ls.length && /^\|/.test(ls[i])) {
          const cells = ls[i].trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
          if (!cells.every((c) => /^:?-{2,}:?$/.test(c))) rows.push(cells);
          i++;
        }
        const [head, ...rest] = rows;
        rows.forEach((r) => plainParts.push(r.join(' ')));
        html.push(`<div class="table-wrap"><table><thead><tr>${head.map((c) => `<th scope="col">${inline(c, ctx)}</th>`).join('')}</tr></thead><tbody>${rest.map((r) => `<tr>${r.map((c, k) => k === 0 ? `<th scope="row">${inline(c, ctx)}</th>` : `<td>${inline(c, ctx)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
        continue;
      }
      if (/^\s*([-*]|\d+\.)\s+/.test(line)) {
        const ordered = /^\s*\d+\./.test(line);
        const items: string[] = [];
        while (i < ls.length && /^\s*([-*]|\d+\.)\s+/.test(ls[i])) {
          let it = ls[i].replace(/^\s*([-*]|\d+\.)\s+/, '');
          i++;
          while (i < ls.length && /^\s{2,}\S/.test(ls[i]) && !/^\s*([-*]|\d+\.)\s+/.test(ls[i])) { it += ' ' + ls[i].trim(); i++; }
          items.push(it);
        }
        items.forEach((t) => plainParts.push(t));
        const tag = ordered ? 'ol' : 'ul';
        html.push(`<${tag} id="${pid()}">${items.map((t) => `<li>${inline(t, ctx)}</li>`).join('')}</${tag}>`);
        continue;
      }
      if (/^>\s?/.test(line)) {
        const q: string[] = [];
        while (i < ls.length && /^>\s?/.test(ls[i])) { q.push(ls[i].replace(/^>\s?/, '')); i++; }
        plainParts.push(q.join(' '));
        html.push(`<blockquote id="${pid()}">${q.filter(Boolean).map((t) => `<p>${inline(t, ctx)}</p>`).join('')}</blockquote>`);
        continue;
      }
      // paragraphe
      const p: string[] = [];
      while (i < ls.length && ls[i].trim() && !/^(:::|#{2,4}\s|>|\||\s*([-*]|\d+\.)\s+)/.test(ls[i])) { p.push(ls[i].trim()); i++; }
      if (p.length === 0) { p.push(line.trim()); i++; }
      const text = p.join(' ');
      plainParts.push(text);
      html.push(`<p id="${pid()}">${inline(text, ctx)}</p>`);
    }
    return html.join('\n');
  }

  function fieldId(kind: string): string {
    const id = `${ctx.itemId}:${kind}${++fieldN}`;
    fields.push(id);
    return id;
  }

  function renderBlock(b: Block): string {
    const inner = () => renderLines(b.lines);
    switch (b.type) {
      case 'exemple':
        return `<aside class="encadre exemple" id="${pid()}"><p class="encadre-titre">${esc(b.args || 'Exemple fictif')}</p>${inner()}</aside>`;
      case 'attention':
        return `<aside class="encadre attention" id="${pid()}"><p class="encadre-titre">${esc(b.args || 'Attention')}</p>${inner()}</aside>`;
      case 'astuce':
        return `<aside class="encadre astuce" id="${pid()}"><p class="encadre-titre">${esc(b.args || 'Repère')}</p>${inner()}</aside>`;
      case 'eglise':
        return `<aside class="encadre eglise" id="${pid()}"><p class="encadre-titre">${esc(b.args || 'À vérifier dans votre Église')}</p>${inner()}</aside>`;
      case 'bible': {
        const ref = b.args;
        references.push(ref);
        const v = ctx.verse(ref);
        const para = b.lines.join(' ').trim();
        plainParts.push(ref, v?.text ?? para);
        if (v) {
          return `<figure class="verset" id="${pid()}"><blockquote><p>« ${esc(v.text)} »</p></blockquote><figcaption>${esc(formatRef(ref))} · ${esc(v.translation)}</figcaption></figure>`;
        }
        pendingVerses.push(ref);
        return `<figure class="verset paraphrase" id="${pid()}"><blockquote><p>${inline(para || 'Lisez ce passage dans votre Bible.', ctx)}</p></blockquote><figcaption>${esc(formatRef(ref))} · <span class="mention">paraphrase, lisez le texte dans votre Bible</span></figcaption></figure>`;
      }
      case 'priere':
        return `<aside class="priere" id="${pid()}"><p class="encadre-titre">${esc(b.args || 'Prière')}</p>${inner()}</aside>`;
      case 'dialogue': {
        const rows = b.lines.filter((l) => l.trim()).map((l) => {
          const m = /^([^:]{1,40}?)\s*:\s+(.*)$/.exec(l.trim());
          if (!m) return `<p class="didascalie">${inline(l.trim(), ctx)}</p>`;
          plainParts.push(m[2]);
          return `<p><span class="locuteur">${esc(m[1])}</span> ${inline(m[2], ctx)}</p>`;
        });
        return `<div class="dialogue" id="${pid()}">${b.args ? `<p class="encadre-titre">${esc(b.args)}</p>` : ''}${rows.join('')}</div>`;
      }
      case 'question': {
        questions++;
        const sep = b.lines.findIndex((l) => /^---\s*$/.test(l));
        const q = sep >= 0 ? b.lines.slice(0, sep) : b.lines;
        const a = sep >= 0 ? b.lines.slice(sep + 1) : [];
        const fid = fieldId('q');
        return `<div class="question" id="${pid()}"><p class="encadre-titre">${esc(b.args || 'Question')}</p>${renderLines(q)}
<label class="champ"><span>Votre réponse (privée, facultative)</span><textarea data-field="${esc(fid)}" rows="2"></textarea></label>
<details class="reponse"><summary>Voir la réponse commentée</summary>${renderLines(a)}</details></div>`;
      }
      case 'reponse': {
        const fid = fieldId('r');
        return `<div class="exercice-reponse" id="${pid()}">${b.lines.length ? renderLines(b.lines) : ''}<label class="champ"><span>${esc(b.args || 'Votre réponse')}</span><textarea data-field="${esc(fid)}" rows="4"></textarea></label></div>`;
      }
      case 'checklist': {
        const items = b.lines.filter((l) => /^\s*-\s+/.test(l)).map((l) => l.replace(/^\s*-\s+(\[.\]\s*)?/, ''));
        items.forEach((t) => plainParts.push(t));
        return `<fieldset class="checklist" id="${pid()}"><legend>${esc(b.args || 'Liste de vérification')}</legend>${items.map((t) => { const fid = fieldId('c'); return `<label class="case"><input type="checkbox" data-field="${esc(fid)}"> <span>${inline(t, ctx)}</span></label>`; }).join('')}</fieldset>`;
      }
      case 'copier': {
        const text = b.lines.join('\n').trim();
        plainParts.push(text);
        const fid = fieldId('m');
        return `<div class="copier" id="${pid()}"><p class="encadre-titre">${esc(b.args || 'Message à adapter')}</p><label class="champ"><span>Modifiez le texte avant de le copier. Utilisez un prénom d’emprunt si vous l’enregistrez.</span><textarea data-field="${esc(fid)}" data-default="${esc(text)}" rows="${Math.min(8, Math.max(3, Math.ceil(text.length / 60)))}">${esc(text)}</textarea></label><div class="actions"><button type="button" class="btn btn-secondaire" data-copier>Copier le message</button><button type="button" class="btn btn-lien" data-reinitialiser>Rétablir le texte d’origine</button><span class="etat-copie" role="status" aria-live="polite"></span></div></div>`;
      }
      case 'fiche': {
        const url = ctx.link('fiche', b.args);
        const label = b.lines.join(' ').trim() || `Ouvrir la fiche ${b.args}`;
        return `<p class="lien-fiche" id="${pid()}">${url ? `<a class="btn btn-secondaire" href="${esc(url)}">${esc(label)}</a>` : `<span>${esc(label)} (non incluse dans vos accès)</span>`}</p>`;
      }
      case 'animateur':
        if (ctx.variant !== 'animateur') return '';
        return `<aside class="encadre animateur" id="${pid()}"><p class="encadre-titre">${esc(b.args || 'Pour l’animateur')}</p>${inner()}</aside>`;
      case 'participant':
        return `<div class="participant" id="${pid()}">${inner()}</div>`;
      case 'chrono': {
        const mins = parseInt(b.args, 10) || 5;
        const label = b.lines.join(' ').trim();
        return `<div class="chrono" data-minutes="${mins}" id="${pid()}"><p class="encadre-titre">${esc(label || 'Bloc')} · ${mins} min</p><p class="chrono-temps" aria-live="off">${String(mins).padStart(2, '0')}:00</p><div class="actions"><button type="button" class="btn btn-secondaire" data-chrono="start">Démarrer</button><button type="button" class="btn btn-secondaire" data-chrono="pause">Pause</button><button type="button" class="btn btn-lien" data-chrono="reset">Réinitialiser</button></div></div>`;
      }
      case 'outil': {
        const [name, ...rest] = b.args.split(/\s+/);
        const html = ctx.tool ? ctx.tool(name, rest.join(' '), b.lines.join('\n')) : '';
        return `<div class="outil" data-outil="${esc(name)}" id="${pid()}">${html}</div>`;
      }
      default:
        return `<div class="bloc-${esc(b.type)}" id="${pid()}">${inner()}</div>`;
    }
  }

  out.push(renderLines(lines));
  if (sectionOpen) out.push('</section>');
  const plain = plainParts.join('\n');
  return { html: out.join('\n'), sections, words: wordCount(plain), references, questions, plain, paragraphs: para, fields, pendingVerses };
}
