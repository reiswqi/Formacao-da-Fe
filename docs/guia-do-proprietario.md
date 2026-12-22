# Guia do proprietário — onde mudar cada coisa

Este guia explica, sem precisar programar, onde ficam os elementos que você pode querer ajustar. Depois de qualquer mudança de conteúdo, rode `npm run content:validate`; depois de mudanças em PDFs, `npm run pdf`.

## Marca, nome e textos fixos

| O quê | Onde |
|---|---|
| Nome da formação, títulos dos 8 complementos, resumos | `lib/catalog.ts` (lista `PRODUCTS`) |
| Logotipo / ícone | `public/img/icone.svg` (e os PNG `icone-180/192/512.png`, gerados a partir dele) |
| Cores, tipografia, tamanhos | `public/app.css` (variáveis no início do arquivo) |
| Fontes DM Serif Display e DM Sans (locais) | `public/fonts/` (licença OFL incluída) |
| Capas tipográficas (SVG) | `views/covers.ts` (motivos por produto em `PRODUCT_MOTIF`) |
| Capas e menções dos PDFs | `scripts/generate-pdfs.ts` (`MOTIF`, `MENTIONS`) e `views/print.ts` |
| Faixa “Mode démonstration” | `views/layout.ts` (aparece só em `APP_MODE=demo`) |

## Suporte, domínio e e-mail

| O quê | Onde |
|---|---|
| E-mail de suporte mostrado aos alunos | variável `SUPPORT_EMAIL` no `.env` |
| Domínio público (usado nos links de login) | `PUBLIC_URL` no `.env` |
| Envio real de e-mails | Variáveis `MAIL_TRANSPORT=smtp`, `MAIL_FROM`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` no painel do Railway — passo a passo em `docs/email.md`; teste com `npm run mail:test -- seu-endereco` |
| Fuso horário padrão | `DEFAULT_TIMEZONE` (padrão `Europe/Paris`) |
| Página de ajuda | `views/account.ts` (`aidePage`) |

## Ofertas, preços e links de compra

Tudo fica em `config/offers.json`, **separado da área do aluno**:

- `displayPricesToStudents: false` — preços escondidos por padrão.
- Para cada produto: `checkoutUrl`, `currency`, `price`, `validated`. Uma oferta só aparece em “À découvrir” quando os quatro estão preenchidos e `validated: true`.
- Os complementos custam US$ 3,90 na referência observada; **não converta para euro** sem decisão sua.
- As chaves observadas (`observedKey`) são só para conferência.

## Permissões (quem vê o quê)

| Regra | Onde |
|---|---|
| Quais zonas pertencem a cada produto | `lib/catalog.ts` (`zones`) |
| Cálculo de acesso (união de compras ativas, reembolso por origem) | `lib/entitlements.ts` |
| Concessão manual (suporte) | página `/admin` (papel admin) |
| Dar papel admin/editor a alguém | `npm run admin:grant -- pessoa@exemplo.fr admin` |

Conteúdo pago nunca é enviado a quem não tem acesso: a checagem é feita no servidor (`server/site.ts`, `canRead`), inclusive para PDFs (`/telecharger/...`) e busca.

## Conteúdo e referências bíblicas

| O quê | Onde |
|---|---|
| Módulos, bônus, École, complementos | `content/fr/<zona>/*.md` (ver `docs/manual-de-edicao.md`) |
| Fichas para preencher | `content/fr/fiches/*.fiche.json` |
| Plano de 90 dias (fonte única para F01, B06 e a aba Suivi) | `content/fr/b06/plan90.json` |
| Textos bíblicos citados literalmente | `content/bible/verses.json` |

Regra para os versículos: um texto só aparece entre aspas como citação quando está em `verses.json` com `"verified": true` e a tradução indicada. Todos os outros aparecem como **paráfrase**, com a menção “paraphrase, lisez le texte dans votre Bible”. Hoje apenas 1 Tessalonicenses 2,8 e 2 Timóteo 2,2 (Louis Segond 1910, do anexo enviado) estão verificados. Para citar uma tradução moderna (Segond 21, NBS, TOB, Bible du Semeur…), é preciso **licença do editor**; a Segond 1910 é de domínio público.

## O que você precisa aprovar antes de publicar

1. **Relecture pastoral, doutrinal e de proteção** de todo o conteúdo (todos os itens estão marcados `reviewStatus: a-relire`). Pontos sensíveis: módulo 7 (suicídio, violência, urgência), complemento OB03 (menores), OB06 (saúde).
2. **Números de urgência e de escuta** por país: o conteúdo só cita o 112 (União Europeia) e pede que cada Igreja verifique os números locais. Nenhum número foi inventado.
3. **Tradução bíblica** usada nas citações e, se moderna, a licença.
4. **Ofertas**: URLs, moeda, preço e validação de cada produto em `config/offers.json`.
5. **Homologação Hotmart** (ver `docs/homologation-paiement.md`).
6. **Provedor de e-mail** e domínio de envio (SPF/DKIM).
7. **Hospedagem** (domínio HTTPS, backups do banco SQLite, retenção de dados) e textos legais (política de privacidade, CGV, menções legais) — **nenhuma conformidade legal é afirmada por este projeto**; peça revisão a um profissional.
8. **Repositório**: o repositório GitHub atual é **público**. Publicar ali o conteúdo pago o torna acessível a qualquer pessoa. Recomenda-se um repositório privado antes de enviar o conteúdo.
9. **Número de páginas anunciado**: a promessa antiga (cerca de 315 + 270 páginas) foi abandonada. Anuncie apenas os números de `docs/annonce-volume.md`, gerado por `npm run pdf` a partir dos PDFs reais (hoje: mais de 160 páginas de formação e mais de 140 de bônus + École). Atualize a página de vendas (Hotmart) com esse texto antes de publicar.

## Hospedagem no Railway (homologação)

- Projeto Railway `formacao-da-fe`, serviço `app`, com deploy automático a cada envio para o `main` deste repositório (`Dockerfile` + `railway.json`).
- Endereço: https://app-production-b485ba77.up.railway.app — protegido por senha (variável `SITE_PASSWORD`; o navegador pede usuário e senha, e qualquer usuário serve).
- Variáveis: `APP_MODE=demo`, `PUBLIC_URL`, `DATABASE_PATH=/data/app.sqlite`, `OUTBOX_DIR=/data/outbox/` (o volume `/data` guarda os dados entre deploys).
- Para passar à produção: configurar o envio de e-mail (SMTP, `docs/email.md`), homologar a Hotmart (`docs/homologation-paiement.md`), validar as ofertas, trocar `APP_MODE` para `production`, criar o primeiro administrador com `npm run admin:grant` e só então retirar `SITE_PASSWORD`.
- Os PDFs ficam em `storage/pdf/`; depois de alterar o conteúdo, rode `npm run pdf` e faça o commit dos PDFs gerados.
