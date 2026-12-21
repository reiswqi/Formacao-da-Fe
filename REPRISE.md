# REPRISE — état du chantier et prochaine unité

Ce fichier permet de reprendre la construction sans casser ce qui fonctionne.

## Commande de continuation

```bash
cd formation-affermir-la-foi && npm install && npm run typecheck && npm test && npm run content:validate
```

Puis demander à l’assistant : « Reprends la construction à partir de REPRISE.md, unité suivante. »

## État

Voir SUIVI.md (inventaire vérifiable) et docs/audit-catalogue.md (généré par `npm run content:validate`).

## Prochaine unité exacte

Le catalogue satisfait les 26 critères de l’audit, mais la livraison reste **partielle** :

1. **Volume** : modules de 1 500 à 2 300 mots (cible éditoriale 5 000–7 500) ; PDF formation ≈ 116 p. pour ≈ 315 annoncées, bonus + École ≈ 103 p. pour ≈ 270. Prochaine unité : approfondir le module 4 (`content/fr/main/m04.md`), puis M06, M08–M12, sans remplissage.
2. **Versets** : seuls 1 Th 2, 8 et 2 Tm 2, 2 sont cités (Segond 1910). Vérifier les autres références dans une traduction choisie, puis les ajouter à `content/bible/verses.json` avec `verified: true`.
3. **Relecture** pastorale, doctrinale et protection (tous les contenus sont `a-relire`).
4. **Paiement** : homologation Hotmart (`docs/homologation-paiement.md`), puis `config/offers.json`.
5. **E-mail SMTP** : implémenter le transport dans `server/mail.ts` après choix du fournisseur.
