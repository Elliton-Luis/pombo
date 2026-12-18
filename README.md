# Chat da Família (Mãe & Filho)

Chat enxuto estilo WhatsApp para 2 dias, pronto para **Vercel + Upstash Redis** (sem dependências externas).

## Como colocar no ar na Vercel

1. Suba esta pasta para um repositório no GitHub e importe na **Vercel**.
2. No painel do projeto na Vercel, vá em **Storage → Browse Marketplace → Upstash → Upstash for Redis** e crie um banco gratuito conectado ao projeto (isso já cria `UPSTASH_REDIS_REST_URL` e `UPSTASH_REDIS_REST_TOKEN`).
3. Em **Settings → Environment Variables** (opcional, já tem padrão no código), você pode definir:
   - `PIN_MAE` = `1620ae`
   - `PIN_FILHO` = `0503jp`
4. Faça um **Redeploy** e mande o link + a senha de cada um.

## Como funciona
- **Histórico curto:** o Redis guarda no máximo as últimas **150 mensagens** e expira tudo automaticamente após **72 horas** sem uso.
- **Rápido:** o navegador salva tudo no `localStorage` e busca mensagens novas a cada 2,5s quando a aba está aberta.
