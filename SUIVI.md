# SUIVI — inventaire vérifiable des livrables

Ce tableau est **régénéré** par `npm run content:validate` à partir du contenu réel (corps des textes, champs obligatoires),
et non à partir des titres. État éditorial : tous les textes sont des rédactions originales **à relire** (théologique, pastorale ;
relecture spécialisée pour OB03 et OB06). Aucun ne doit être publié sans validation du propriétaire.

| Id | Critère | Exigé | Prêt | Chemin | État éditorial | Test |
|---|---|---:|---:|---|---|---|
| MAIN | Modules complets (8 blocs, ≥ 1 500 mots) | 12 | 12 | content/fr/main/, content/fr/fiches/ | rédigé, à relire | tests/integration/http.test.ts, tests/e2e/parcours.test.ts |
| MAIN | Questions de fixation | 36 | 74 | content/fr/main/, content/fr/fiches/ | rédigé, à relire | tests/integration/http.test.ts, tests/e2e/parcours.test.ts |
| MAIN | Fiches F01–F12 | 12 | 12 | content/fr/main/, content/fr/fiches/ | rédigé, à relire | tests/integration/http.test.ts, tests/e2e/parcours.test.ts |
| MAIN | Introduction | 1 | 1 | content/fr/main/, content/fr/fiches/ | rédigé, à relire | tests/integration/http.test.ts, tests/e2e/parcours.test.ts |
| MAIN | Conclusion | 1 | 1 | content/fr/main/, content/fr/fiches/ | rédigé, à relire | tests/integration/http.test.ts, tests/e2e/parcours.test.ts |
| MAIN | Six cartes de leçon (F06) | 6 | 6 | content/fr/main/, content/fr/fiches/ | rédigé, à relire | tests/integration/http.test.ts, tests/e2e/parcours.test.ts |
| B01 | Documents du kit | 4 | 4 | content/fr/b01/ | rédigé, à relire | scripts/validate-content.ts |
| B02 | Références uniques | 60 | 60 | content/fr/b02/ | rédigé, à relire | scripts/validate-content.ts |
| B03 | Questions avec réponse | 50 | 50 | content/fr/b03/ | rédigé, à relire | scripts/validate-content.ts |
| B04 | Trames complètes | 12 | 12 | content/fr/b04/ | rédigé, à relire | scripts/validate-content.ts |
| B05 | Leçons à emporter | 6 | 6 | content/fr/b05/ | rédigé, à relire | scripts/validate-content.ts |
| B06 | Semaines couvrant 90 jours | 13 | 13 | content/fr/b06/plan90.json | rédigé, à relire | tests/unit/rules.test.ts (semaines 1–13, jour 91) |
| B07 | Indicateurs définis | 5 | 5 | content/fr/b07/ | rédigé, à relire | tests/unit/rules.test.ts (« Aucune donnée ») |
| ECOLE | Rencontres complètes | 12 | 12 | content/fr/ecole/ | rédigé, à relire | scripts/validate-content.ts |
| OB01 | Méditations (180–300 mots de réflexion) | 30 | 30 | content/fr/ob01/ | rédigé, à relire | tests/e2e/parcours.test.ts (jours 1 et 3 → 2/30) |
| OB02 | Situations complètes | 20 | 20 | content/fr/ob02/ | rédigé, à relire | scripts/validate-content.ts |
| OB03 | Cas commentés | 12 | 12 | content/fr/ob03/ | rédigé, à relire | scripts/validate-content.ts |
| OB03 | Parcours par tranche d’âge | 3 | 3 | content/fr/ob03/ | rédigé, à relire | scripts/validate-content.ts |
| OB04 | Phases du calendrier (J−14 à J+90) | 11 | 11 | content/fr/ob04/ | rédigé, à relire | tests/unit/rules.test.ts (36/5/6, 60 %) |
| OB05 | Études narratives | 12 | 12 | content/fr/ob05/ | rédigé, à relire | scripts/validate-content.ts |
| OB06 | Signes d’usure | 12 | 12 | content/fr/ob06/ | rédigé, à relire | scripts/validate-content.ts |
| OB06 | Semaines du plan | 8 | 8 | content/fr/ob06/ | rédigé, à relire | scripts/validate-content.ts |
| OB07 | Semaines de mentorat | 4 | 4 | content/fr/ob07/ | rédigé, à relire | scripts/validate-content.ts |
| OB07 | Grille d’évaluation | 1 | 1 | content/fr/ob07/ | rédigé, à relire | scripts/validate-content.ts |
| OB08 | Unités | 12 | 12 | content/fr/ob08/ | rédigé, à relire | scripts/validate-content.ts |
| OB08 | Exercices guidés | 36 | 36 | content/fr/ob08/ | rédigé, à relire | scripts/validate-content.ts |

## Fonctionnalités de la plateforme

| Id | Fonction | État | Test |
|---|---|---|---|
| P01 | Connexion par lien temporaire, réponse neutre, lien unique, renvoi après 60 s | fait | tests/integration/http.test.ts |
| P02 | Sessions, CSRF, en-têtes de sécurité, déconnexion | fait | tests/integration/http.test.ts |
| P03 | Accès par concessions (union, remboursement ciblé, idempotence, hors d’ordre) | fait | tests/unit/entitlements.test.ts |
| P04 | Isolement des données entre comptes (copies, export) | fait | tests/integration/http.test.ts |
| P05 | Lecteur : sommaire, favoris, notes, recherche dans la page, reprise, terminer/annuler | fait | tests/e2e/parcours.test.ts |
| P06 | Fiches : copies, enregistrement automatique, conflit de version, impression | fait | tests/integration/http.test.ts, tests/e2e/parcours.test.ts |
| P07 | Suivi 90 jours : plan anonyme, 48 h, fuseau, pause/refus/suppression/export | fait | tests/unit/rules.test.ts (pas de test navigateur) |
| P08 | Bibliothèque : recherche sans accents filtrée par droits, filtres | fait | tests/integration/http.test.ts |
| P09 | École : versions animateur/participant, chronomètre, mode présentation | fait | tests/e2e/parcours.test.ts |
| P10 | Compléments : « Mes ressources » / « À découvrir », verrou sans contenu | fait | tests/integration/http.test.ts |
| P11 | PDF réels + manifeste + version économie d’encre, téléchargement contrôlé | fait (pages en deçà de la promesse) | scripts/generate-pdfs.ts, docs/audit-pdf.md |
| P12 | Webhook plateforme de vente | **à homologuer** (503 tant que non vérifié) | tests/integration/http.test.ts |
| P13 | Envoi réel d’e-mails | SMTP implémenté (STARTTLS/TLS, AUTH), testé contre un faux serveur ; **à configurer** chez un fournisseur (docs/email.md) | tests/unit/smtp.test.ts, tests/integration/email.test.ts |

## Problèmes éditoriaux ouverts

Aucun.
