# Homologação do pagamento (Hotmart) — o que falta para liberar acesso real

> Estado atual: **não homologado**. O endpoint `/api/webhooks/plateforme` responde **503** e não grava nada enquanto `HOTMART_ADAPTER_VERIFIED` não valer `oui`. Nenhum acesso real é concedido por pagamento hoje. No modo demonstração, as compras são simuladas em `/demo/achat`.

## Por que está bloqueado

O prompt pediu para não inventar nomes de eventos, campos, assinatura nem credenciais. A documentação oficial vigente da Hotmart não foi consultada nesta sessão (sem acesso autorizado e sem credenciais do vendedor). Por isso o adaptador `server/hotmart.ts` está **vazio de propósito**: `normalizePlatformPayload()` devolve `null`.

O núcleo de direitos de acesso (`lib/entitlements.ts`, `server/purchases.ts`) já está pronto e testado de forma independente da plataforma: idempotência, eventos fora de ordem, reembolso só da origem, revisão manual de ofertas desconhecidas.

## Passos para homologar (na ordem)

1. **Ler a documentação oficial atual** da Hotmart sobre webhooks/postback (versão em vigor no dia).
2. **Confirmar com a conta do vendedor**: mecanismo de autenticação de origem (por exemplo um token compartilhado — confirme o nome exato do cabeçalho/campo), nomes exatos dos eventos e status, caminhos dos campos (id do evento, transação, oferta/produto, e-mail do comprador, data), comportamento de reenvio.
3. **Coletar payloads reais anonimizados** de ambiente de teste (sandbox), sem dados pessoais reais, e salvá-los como fixtures em `tests/fixtures/`.
4. **Escrever `normalizePlatformPayload()`** a partir dessas fixtures e cobrir cada caso com testes.
5. **Preencher `config/offers.json`**: `sellerAccount`, `offerKey` validada, `validated: true` — somente após conferência do proprietário. As chaves observadas (`observedKey`) servem apenas para conferência e **nunca** concedem acesso.
6. Definir `HOTMART_HOTTOK` (ou o segredo equivalente confirmado) **só no servidor**, nunca no repositório.
7. Rodar a matriz abaixo em sandbox, sem transações reais.
8. Só então definir `HOTMART_ADAPTER_VERIFIED=oui` em produção.

## Matriz de homologação

| # | Cenário | Resultado esperado | Teste automático do núcleo | Validado com a plataforma |
|---|---|---|---|---|
| 1 | Compra aprovada da formação principal | MAIN + bônus + École liberados | sim (`tests/unit/entitlements.test.ts`) | pendente |
| 2 | Compra aprovada de um complemento isolado | só aquele complemento | sim | pendente |
| 3 | Mesmo evento recebido duas vezes | uma única concessão | sim | pendente |
| 4 | Reembolso de um complemento | só aquele complemento revogado; MAIN intacto | sim | pendente |
| 5 | Reembolso chega antes da aprovação (fora de ordem) | aprovação posterior não reativa | sim | pendente |
| 6 | Chargeback / cancelamento | revoga só a origem | sim (mesmo caminho de reembolso) | pendente |
| 7 | Oferta desconhecida | fila de revisão, nenhum acesso | sim | pendente |
| 8 | E-mail diferente para a mesma transação | fila de revisão, sem transferência | sim | pendente |
| 9 | Compra antes de criar a conta | acesso aparece no primeiro login com o mesmo e-mail | sim | pendente |
| 10 | Segredo de origem inválido | 401, nada gravado | parcial (`verifyOrigin`) | pendente |
| 11 | Webhook com adaptador não homologado | 503, nada gravado | sim (`tests/integration/http.test.ts`) | — |

## O que não fazer

- Não disparar transações reais para testar.
- Não usar preço, URL, campo editável, e-mail digitado sem confirmação ou localStorage para autorizar.
- Não converter automaticamente US$ 3,90 em euros.
- Não copiar parâmetros de campanha dos links observados.
