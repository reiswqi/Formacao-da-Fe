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

1. **Volume** : modules approfondis en deux passes (3 200 à 4 500 mots chacun, 44 000 au total ; cible 5 000–7 500) ; École ≈ 9 600 mots ; tous les bonus approfondis (B03 ≈ 6 100 mots, B04 ≈ 3 800, B02 ≈ 2 900). PDF formation ≈ 163 p. pour ≈ 315 annoncées ; bonus + École ≈ 141 p. pour ≈ 270. L’écart restant ne se comble pas sans doubler encore le texte : décider avec le propriétaire s’il faut réviser l’annonce du nombre de pages ou poursuivre la rédaction (cas commentés supplémentaires par module, fiches d’exercices).
2. **Versets** : seuls 1 Th 2, 8 et 2 Tm 2, 2 sont cités (Segond 1910). Vérifier les autres références dans une traduction choisie, puis les ajouter à `content/bible/verses.json` avec `verified: true`.
3. **Relecture** pastorale, doctrinale et protection (tous les contenus sont `a-relire`).
4. **Paiement** : homologation Hotmart (`docs/homologation-paiement.md`), puis `config/offers.json`.
5. **E-mail SMTP** : implémenter le transport dans `server/mail.ts` après choix du fournisseur.
