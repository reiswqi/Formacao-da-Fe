# Manual de edição do conteúdo

Todo o conteúdo do aluno está em `content/fr/` (em francês). Cada lição é um arquivo `.md` com um cabeçalho e um corpo.

## Cabeçalho (obrigatório)

```
---
id: main-m07                 # identificador único e estável (não mude depois de publicar)
zone: MAIN                   # MAIN, B01–B07, ECOLE, OB01–OB08
type: module                 # introduction, module, conclusion, bonus, rencontre, chapitre, outil, fiche, guide
slug: m07-ecouter-prier-orienter   # parte final do endereço
title: M07 · Écouter, prier et orienter
summary: Uma frase de resumo.
order: 107                   # ordem de exibição
etape: accompagner           # opcional: fondements, accueillir, accompagner, integrer, affermir, equipe
printableId: F07             # opcional: ficha associada
reviewStatus: a-relire       # a-relire, relu, valide
tags: ["orienter","prier"]
---
```

Use aspas no título se ele tiver dois-pontos.

## Corpo

- Seções: `## A. Une situation concrète {#situation}` (o `{#id}` cria a âncora; `.tag` adiciona um filtro, ex.: `{#prier .prier}`).
- Negrito `**...**`, itálico `*...*`, listas `- ` ou `1. `, tabelas com `|`.
- Referência em linha: `{ref:Jean 3:16}` vira “Jean 3, 16”.
- Link interno: `[[item:main-m03|module 3]]` ou `[[fiche:F03|fiche F03]]`.

## Blocos `:::`

| Bloco | Uso |
|---|---|
| `:::exemple Título` | exemplo fictício |
| `:::attention`, `:::astuce`, `:::eglise` | alertas, dicas, “à vérifier dans votre Église” |
| `:::bible Livre C:V` | passagem; se não verificada, mostra a paráfrase escrita dentro do bloco |
| `:::priere` | oração |
| `:::dialogue Título` | linhas `Nome : fala` |
| `:::question Título` | pergunta, depois `---`, depois a resposta comentada |
| `:::reponse Rótulo` | campo de resposta privada |
| `:::checklist Título` | linhas `- ` viram caixas de seleção salvas |
| `:::copier Título` | mensagem editável com botão “Copier le message” |
| `:::fiche F07` | botão para a ficha |
| `:::animateur` / `:::participant` | só na versão animador / visível nas duas |
| `:::chrono 10` | cronômetro de 10 min (École) |
| `::: outil nome` | ferramenta interativa (plan90, filtres, evenement, situation, faire-le-point, meditation, plan-personnel, jeunes, sommaire-zone) |

## Regras editoriais

- Francês da França, tratamento por “vous” (exceto diálogos), apóstrofo tipográfico ’.
- Nenhum nome real, nenhum depoimento inventado; exemplos sempre marcados como fictícios.
- Não citar versículos literalmente sem tradução verificada.
- Não assumir uma denominação: use os blocos “D’une Église à l’autre”.

## Verificação

`npm run content:validate` gera `SUIVI.md` e `docs/audit-catalogue.md` e aponta: blocos faltando, módulos curtos, parágrafos repetidos, links quebrados, fichas inexistentes, palavras estrangeiras.
