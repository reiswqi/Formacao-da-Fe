// Outils de texte : échappement HTML, normalisation pour la recherche, durée de lecture.

export function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}

/** Minuscules, sans accents ni ligatures, apostrophes unifiées. */
export function normalize(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/gi, 'oe').replace(/æ/gi, 'ae')
    .replace(/[’‘`]/g, "'").toLowerCase();
}

export function wordCount(s: string): number {
  const m = s.replace(/<[^>]+>/g, ' ').match(/[\p{L}\p{N}’'-]+/gu);
  return m ? m.length : 0;
}

/** Durée de lecture en minutes (200 mots par minute, minimum 1). */
export function readingMinutes(words: number): number {
  return Math.max(1, Math.round(words / 200));
}

export function slugify(s: string): string {
  return normalize(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function stripTags(s: string): string {
  return s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}
