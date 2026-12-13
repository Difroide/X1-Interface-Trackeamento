# PWA e Notificações de Vendas (Web Push)

## Proposito
Permitir instalar o painel do MAP 2.0 como aplicativo no celular (Android e iOS) e receber notificações Web Push em tempo real para vendas aprovadas de todas as áreas (workspaces).

## Formato da Notificacao
- **Titulo:** `Venda aprovada - <Nome do Workspace>` (ou `Venda aprovada` quando sem workspace)
- **Corpo:** valor formatado na moeda da venda (ex.: `R$ 18,00`). Nenhum dado pessoal do comprador vai na notificação.
- **Clique:** abre diretamente `/sales` no painel instalado.

## Arquitetura
- **Frontend (PWA):**
  - `packages/frontend/public/manifest.webmanifest` (`display: standalone`, `start_url: /sales`)
  - `packages/frontend/public/icons/` (`icon-192.png`, `icon-512.png`, `icon-512-maskable.png`, `apple-touch-icon.png`)
  - `packages/frontend/public/sw.js` (recebe eventos `push` e `notificationclick`; sem cache de `/api` ou HTML)
  - `packages/frontend/src/lib/pushNotifications.ts` + `src/components/settings/NotificationsCard.tsx` (aba `Notificações` em `/settings`)
- **Backend (Web Push):**
  - `packages/backend/src/modules/push/` (`PushController`, `PushService`, `PushModule`)
  - Rotas autenticadas (`AuthGuard`): `GET /api/push/config`, `POST /api/push/subscribe`, `POST /api/push/unsubscribe`, `POST /api/push/test`
  - Gatilho: `SalesService.upsertFromWebhook()` chama `PushService.notifyApprovedSale()` em segundo plano apenas para vendas novas aprovadas (nunca em reentregas/duplicatas, nunca bloqueando o webhook nem a CAPI).
- **Banco de Dados:**
  - Migração idempotente: `supabase/migrations/20261213000000_push_subscriptions.sql` (tabela `public.push_subscriptions`).

## Variaveis de Ambiente (Producao)
- `VAPID_PUBLIC_KEY` (obrigatória para ativar)
- `VAPID_PRIVATE_KEY` (obrigatória para ativar; manter secreta)
- `VAPID_SUBJECT` (opcional, ex.: `mailto:contato@seudominio.com`)
- Para gerar um par de chaves: `npx web-push generate-vapid-keys`

## Observacoes de Uso no Celular
- **Android (Chrome):** instalar pelo menu do navegador e ativar em `Configurações → Notificações`.
- **iPhone (iOS 16.4+):** abrir no Safari → `Compartilhar` → `Adicionar à Tela de Início`, abrir pelo ícone instalado e então ativar em `Configurações → Notificações`.