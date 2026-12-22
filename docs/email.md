# Envio de e-mail (links de login)

O app envia um único tipo de e-mail: o **link de login** (válido por 20 minutos, uso único). Sem envio real, ninguém consegue entrar em modo de produção. Por isso, em produção, o servidor **se recusa a iniciar** se `MAIL_TRANSPORT` não for `smtp`.

## Como funciona

- `MAIL_TRANSPORT=outbox` (padrão, demonstração): os e-mails são gravados em `OUTBOX_DIR` e lidos em `/demo/courriels`. Nada sai do servidor.
- `MAIL_TRANSPORT=smtp`: os e-mails saem pelo servidor SMTP configurado (`server/smtp.ts`, sem dependências externas).
  - Porta 465: TLS desde a conexão (`SMTP_SECURITY=tls`, escolhido automaticamente para a porta 465).
  - Porta 587: STARTTLS (`SMTP_SECURITY=starttls`, padrão).
  - **Envio sem criptografia é recusado** para qualquer servidor que não seja `localhost`, e a senha nunca é enviada sem TLS.
  - Autenticação PLAIN ou LOGIN, conforme o que o servidor oferece.
- Se o envio falhar, a pessoa vê « Le lien n’a pas pu être envoyé pour le moment… » e pode pedir um novo link na hora. O erro técnico vai para o log do servidor, **sem o endereço de e-mail nem o link**.

## Variáveis

| Variável | Exemplo | Observação |
|---|---|---|
| `MAIL_TRANSPORT` | `smtp` | `outbox` em demonstração |
| `MAIL_FROM` | `Formation pour affermir la foi <contact@seu-dominio.fr>` | Precisa ser um endereço do seu domínio, autorizado no provedor |
| `SMTP_HOST` | `smtp.provedor.com` | Fornecido pelo provedor |
| `SMTP_PORT` | `587` ou `465` | |
| `SMTP_SECURITY` | `starttls` ou `tls` | Opcional: deduzido da porta |
| `SMTP_USER` | (do provedor) | |
| `SMTP_PASS` | (segredo) | **Só no painel do Railway.** Nunca no repositório, nunca no chat |
| `SUPPORT_EMAIL` | `aide@seu-dominio.fr` | Aparece no e-mail e na mensagem de erro |

## Escolher um provedor

Qualquer provedor que ofereça SMTP autenticado funciona: um serviço de e-mail transacional (recomendado: melhor entrega e estatísticas) ou a caixa de e-mail do seu domínio. Antes de escolher, verifique:

1. **Domínio próprio** para o remetente (não use Gmail ou Hotmail como remetente de um serviço).
2. **SPF e DKIM** configurados no DNS do domínio, conforme as instruções do provedor. Sem isso, os links caem no spam.
3. **Hospedagem dos dados**: o e-mail do comprador passa pelo provedor. Prefira um provedor com servidores na União Europeia e um contrato de tratamento de dados (RGPD), já que o público é europeu.
4. **Limite de envio** compatível com o seu volume (cada login = 1 e-mail).

## Ativar no Railway

1. No Railway, abra o projeto `formacao-da-fe`, serviço `app`, aba **Variables**.
2. Adicione `MAIL_TRANSPORT`, `MAIL_FROM`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` e `SUPPORT_EMAIL`.
3. O Railway refaz o deploy sozinho. Se faltar algo, o log mostra « Configuration : … » (sem nenhum segredo).
4. Teste o envio para o **seu próprio endereço**, no terminal do serviço (Railway → serviço → **Shell**, se disponível) ou numa máquina com as mesmas variáveis:

   ```bash
   npm run mail:test -- seu-endereco@seu-dominio.fr
   ```

5. Depois, peça um link em `/connexion` com o seu e-mail e confira que ele chega e funciona.

Enquanto `APP_MODE=demo`, o SMTP já pode ser testado; a caixa de demonstração `/demo/courriels` deixa de receber os e-mails.

## Testes automatizados

`tests/unit/smtp.test.ts` e `tests/integration/email.test.ts` usam um servidor SMTP falso local: nenhum e-mail real é enviado. Eles cobrem STARTTLS, TLS implícito, AUTH PLAIN/LOGIN, recusa do envio sem criptografia, bloqueio de injeção de cabeçalhos, erro 5xx e a mensagem exibida quando o envio falha.
