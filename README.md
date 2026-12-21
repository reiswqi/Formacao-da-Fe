# Formation pour affermir la foi — espace de formation

Aplicação web (Node 22, sem dependências de execução) que entrega a formação principal, os 7 bônus, a École em 12 encontros e os 8 complementos, com controle de acesso no servidor, leitor, fichas preenchíveis, plano de 90 dias, PDFs e modo demonstração.

## Abrir e testar (modo demonstração)

```bash
cd formation-affermir-la-foi
npm install
npm run seed:demo
npm run dev
```

Abra http://localhost:3000/demo : contas fictícias (marie.formation@exemple.test = formação principal; paul.complements@ = principal + OB01 + OB08; jeanne.jeunes@ = só OB03; tout.inclus@ = tudo; sans.acces@ = nada; admin.demo@ = admin). Os e-mails de login ficam em `/demo/courriels` (nenhum e-mail real é enviado). Compras simuladas em `/demo/achat`.

## Verificações

```bash
npm run typecheck
npm test                 # unitários + integração (inclui varredura de todo o catálogo)
npm run test:e2e         # navegador (Chromium) + capturas em storage/screenshots
npm run content:validate # gera SUIVI.md e docs/audit-catalogue.md
npm run pdf              # gera storage/pdf + docs/audit-pdf.md
```

## Documentação

- `docs/guia-do-proprietario.md` — onde mudar marca, capas, suporte, domínio, ofertas, preços, permissões, versículos; o que aprovar antes de publicar.
- `docs/homologation-paiement.md` — homologação Hotmart e matriz de testes.
- `docs/manual-de-edicao.md` — como editar o conteúdo.
- `docs/dados-e-privacidade.md` — dados armazenados, PostgreSQL, retenção.
- `SUIVI.md` / `REPRISE.md` — inventário verificável e retomada.
