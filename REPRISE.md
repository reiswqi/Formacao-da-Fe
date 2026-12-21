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

1. **Volume** : les 12 modules ont été approfondis (pas à pas, dialogues commentés, cas pratiques, erreurs et questions supplémentaires) : de 3 000 à 4 300 mots chacun, 41 500 mots au total (cible éditoriale 5 000–7 500 par module). PDF formation ≈ 159 p. pour ≈ 315 annoncées ; bonus + École ≈ 103 p. pour ≈ 270. Prochaine unité : approfondir les bonus B03, B05 et B06 et les rencontres de l’École (`content/fr/ecole/`), puis une deuxième passe sur M08–M12, sans remplissage.
2. **Versets** : seuls 1 Th 2, 8 et 2 Tm 2, 2 sont cités (Segond 1910). Vérifier les autres références dans une traduction choisie, puis les ajouter à `content/bible/verses.json` avec `verified: true`.
3. **Relecture** pastorale, doctrinale et protection (tous les contenus sont `a-relire`).
4. **Paiement** : homologation Hotmart (`docs/homologation-paiement.md`), puis `config/offers.json`.
5. **E-mail SMTP** : implémenter le transport dans `server/mail.ts` après choix du fournisseur.
