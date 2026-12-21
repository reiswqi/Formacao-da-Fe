# Dados e privacidade

## O que é armazenado

| Tabela | Conteúdo | Observação |
|---|---|---|
| `users` | e-mail, papel, preferências | nenhum nome, nenhum telefone |
| `sessions`, `login_tokens` | sessões e links de login (hash sha256) | link válido 20 min, uso único |
| `purchases`, `processed_events`, `review_queue` | direitos por origem de compra | e-mail mascarado no log |
| `audit_log` | ações administrativas | sem notas de aluno |
| `progress`, `bookmarks`, `personal_notes`, `item_fields`, `worksheet_answers` | progresso, favoritos, notas privadas, respostas | visíveis só pelo próprio usuário |
| `plans`, `tasks` | plano de 90 dias com **pseudônimo** | nenhum dado da pessoa acompanhada |

As notas e respostas nunca vão para logs, marketing, notificações nem serviços de IA. Não há importação de contatos. A ferramenta “Faire le point” (OB06) guarda as respostas só no `sessionStorage` do navegador.

O aluno pode exportar tudo (`/compte` → exportar, JSON) e apagar a conta.

## Equivalente PostgreSQL

O esquema em `migrations/001_initial.sql` é SQL padrão; para PostgreSQL basta trocar `TEXT` de datas por `timestamptz`, `INTEGER PRIMARY KEY AUTOINCREMENT` por `bigserial` e manter as mesmas chaves únicas (`purchases(purchase_ref, product_id)`, `processed_events(event_id)`), que garantem a idempotência.

## Retenção (a decidir pelo proprietário)

Sugestão a validar juridicamente: tokens de login apagados após 24 h; sessões após 30 dias de inatividade; contas inativas há 3 anos notificadas e depois apagadas; log de auditoria 1 ano. Nada disso está automatizado ainda.
