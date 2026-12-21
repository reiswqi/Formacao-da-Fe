// Catalogue logique : un droit principal (MAIN) et huit compléments indépendants (OB01–OB08).
// B01–B07 et ECOLE appartiennent à MAIN : ils ne sont jamais vendus à part.

export type ProductId =
  | 'MAIN' | 'OB01' | 'OB02' | 'OB03' | 'OB04' | 'OB05' | 'OB06' | 'OB07' | 'OB08';

/** Zones de contenu. Chaque contenu appartient à une zone, chaque zone à un produit. */
export type ZoneId =
  | 'MAIN' | 'B01' | 'B02' | 'B03' | 'B04' | 'B05' | 'B06' | 'B07' | 'ECOLE'
  | 'OB01' | 'OB02' | 'OB03' | 'OB04' | 'OB05' | 'OB06' | 'OB07' | 'OB08';

export interface ProductDef {
  id: ProductId;
  title: string;
  shortTitle: string;
  slug: string;
  summary: string;
  zones: ZoneId[];
}

export const PRODUCTS: ProductDef[] = [
  { id: 'MAIN', title: 'Formation pour affermir la foi', shortTitle: 'La formation', slug: 'formation',
    summary: 'Douze modules, douze modèles, sept bonus et l’École des accompagnateurs.',
    zones: ['MAIN', 'B01', 'B02', 'B03', 'B04', 'B05', 'B06', 'B07', 'ECOLE'] },
  { id: 'OB01', title: '30 matins avec Dieu — Le carnet de l’accompagnateur', shortTitle: '30 matins avec Dieu', slug: '30-matins-avec-dieu',
    summary: 'Trente méditations courtes pour préparer votre cœur avant chaque contact.', zones: ['OB01'] },
  { id: 'OB02', title: 'Quand le contact se perd — 20 situations et les mots pour y répondre', shortTitle: 'Quand le contact se perd', slug: 'quand-le-contact-se-perd',
    summary: 'Vingt situations de silence ou d’éloignement, avec la conduite à tenir et les mots justes.', zones: ['OB02'] },
  { id: 'OB03', title: 'Accompagner les adolescents et les jeunes adultes de 13 à 22 ans', shortTitle: 'Adolescents et jeunes adultes', slug: 'adolescents-et-jeunes-adultes',
    summary: 'Trois parcours par tranche d’âge et douze cas commentés, avec des règles de protection.', zones: ['OB03'] },
  { id: 'OB04', title: 'Après le culte ou l’événement — Organiser les premières 48 heures', shortTitle: 'Après l’événement', slug: 'apres-l-evenement',
    summary: 'Le manuel opérationnel d’un événement, de J−14 au 90ᵉ jour, avec un outil de répartition.', zones: ['OB04'] },
  { id: 'OB05', title: '12 scènes bibliques pour apprendre à accompagner', shortTitle: '12 scènes bibliques', slug: '12-scenes-bibliques',
    summary: 'Douze études narratives : comment Jésus et les apôtres ont pris soin des personnes.', zones: ['OB05'] },
  { id: 'OB06', title: 'Prendre soin de ceux qui accompagnent — Limites, fatigue et repos', shortTitle: 'Prendre soin de ceux qui accompagnent', slug: 'prendre-soin-de-ceux-qui-accompagnent',
    summary: 'Douze signes d’usure à reconnaître et un plan de huit semaines pour retrouver un rythme juste.', zones: ['OB06'] },
  { id: 'OB07', title: 'Former un accompagnateur en 4 semaines', shortTitle: 'Former en 4 semaines', slug: 'former-en-4-semaines',
    summary: 'Un programme de mentorat en binôme avec grille d’observation et bilan final.', zones: ['OB07'] },
  { id: 'OB08', title: 'Cahier d’exercices — Formation pour affermir la foi', shortTitle: 'Cahier d’exercices', slug: 'cahier-d-exercices',
    summary: 'Douze unités d’exercices liées aux modules et votre plan personnel à exporter.', zones: ['OB08'] },
];

export const ADDON_IDS: ProductId[] = ['OB01', 'OB02', 'OB03', 'OB04', 'OB05', 'OB06', 'OB07', 'OB08'];

export function productOfZone(zone: ZoneId): ProductId {
  for (const p of PRODUCTS) if (p.zones.includes(zone)) return p.id;
  throw new Error(`Zone inconnue : ${zone}`);
}

export function productById(id: string): ProductDef | undefined {
  return PRODUCTS.find((p) => p.id === id);
}

export function productBySlug(slug: string): ProductDef | undefined {
  return PRODUCTS.find((p) => p.slug === slug);
}

export function isProductId(x: string): x is ProductId {
  return PRODUCTS.some((p) => p.id === x);
}
