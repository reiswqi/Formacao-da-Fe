# REPRISE — état du chantier et prochaine unité

Ce fichier permet de reprendre la construction sans casser ce qui fonctionne.

## Commande de continuation

```bash
cd Formacao-da-Fe && npm install && npm run typecheck && npm test && npm run content:validate
```

Puis demander à l’assistant : « Reprends la construction à partir de REPRISE.md, unité suivante. »

## État

Voir SUIVI.md (inventaire vérifiable) et docs/audit-catalogue.md (généré par `npm run content:validate`).

## Prochaine unité exacte

Le catalogue satisfait les 26 critères de l’audit, mais la livraison reste **partielle** :

1. **Volume** : décision du propriétaire (22/12/2026) : l’annonce s’aligne sur le volume réel au lieu de viser ≈ 315 + 270 pages. Le texte à utiliser sur la page de vente est régénéré par `npm run pdf` dans `docs/annonce-volume.md`. Reste à faire : mettre à jour la page de vente Hotmart (hors de ce dépôt).
2. **Versets** : seuls 1 Th 2, 8 et 2 Tm 2, 2 sont cités (Segond 1910). Vérifier les autres références dans une traduction choisie, puis les ajouter à `content/bible/verses.json` avec `verified: true`.
3. **Relecture** pastorale, doctrinale et protection (tous les contenus sont `a-relire`).
4. **Paiement** : homologation Hotmart (`docs/homologation-paiement.md`), puis `config/offers.json`.
5. **E-mail SMTP** : transport implémenté et testé contre un faux serveur (`server/smtp.ts`, `docs/email.md`). Reste à faire par le propriétaire : choisir le fournisseur, configurer SPF/DKIM, saisir les variables dans Railway, puis `npm run mail:test`.
