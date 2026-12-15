# Lanchonete Martins

Catálogo digital, gestão operacional e atendimento automatizado pelo WhatsApp desenvolvidos pela Sanyr Tecnologia com React, TypeScript e Supabase.

## Visão geral

A aplicação integra três frentes de operação da lanchonete:

- **Catálogo digital (cliente):** consulta ao cardápio em tempo real, personalização de itens (variações e adicionais), carrinho persistido no dispositivo e envio de pedidos.
- **Painel administrativo (`/admin`):** gestão de pedidos, tela de preparo da cozinha (KDS), cardápio, estoque, financeiro, clientes, equipe, atendimento no WhatsApp e configurações do assistente.
- **Atendimento no WhatsApp:** integração com Edge Functions no Supabase, Evolution Go e OpenRouter para responder dúvidas sobre o cardápio real, confirmar pedidos, enviar a comanda à cozinha e encaminhar casos que exigem conferência humana.

## Capturas de tela

Todas as imagens abaixo são capturas reais da interface executada localmente em ambiente isolado com dados demonstrativos fictícios (sem exposição de dados reais do estabelecimento ou de clientes).

| Catálogo digital (mobile) | Painel administrativo — Visão geral |
| --- | --- |
| <img src="docs/screenshots/01-catalogo-mobile.png" alt="Catálogo digital em dispositivo móvel" width="240" /> | ![Painel administrativo — Visão geral](docs/screenshots/02-painel-dashboard.png) |
| Busca, categorias, foto real do produto e adição ao carrinho | Indicadores diários, curva de vendas (7/30/90 dias) e status da loja |

| Gestão de pedidos | Cozinha (KDS) |
| --- | --- |
| ![Gestão e acompanhamento de pedidos](docs/screenshots/03-gestao-pedidos.png) | ![Tela da cozinha (KDS)](docs/screenshots/04-cozinha-kds.png) |
| Fila de pedidos com filtros por status, pagamento e canal | Quadro de preparo em 4 estágios com alertas de atraso e tela cheia |

| Dashboard financeiro | Central de atendimento no WhatsApp |
| --- | --- |
| ![Dashboard financeiro](docs/screenshots/05-dashboard-financeiro.png) | ![Central de atendimento no WhatsApp](docs/screenshots/06-atendimento-whatsapp.png) |
| Faturamento, recebimentos por Pix/dinheiro e despesas por categoria | Conversas do assistente, pedido vinculado e transferência para humano |

## Principais funcionalidades

### Catálogo do cliente

- Cardápio com busca, filtro por categoria, produtos em destaque e status de loja aberta/fechada carregados da API (`src/pages/HomePage.tsx`, `src/pages/MenuPage.tsx`).
- Personalização de produtos com variações (tamanhos), grupos de adicionais com regras de seleção e observações por item (`src/components/products/ProductDetailsModal.tsx`, `src/components/products/AcaiBuilder.tsx`).
- Carrinho salvo no navegador e reconciliado com a disponibilidade atual da API (`src/contexts/CartContext.tsx`, `src/services/cartStorage.ts`).
- Regras independentes de horário para balcão e delivery: quando o balcão está aberto fora do horário de entrega, o checkout restringe o pedido para retirada (`src/pages/CheckoutPage.tsx`).
- Checkout com entrega ou retirada, pagamento em Pix ou dinheiro e histórico local de pedidos (`src/pages/OrdersPage.tsx`).

### Painel administrativo (`/admin`)

Protegido por Supabase Auth com expiração de sessão por inatividade (`src/admin/utils/sessionTimeout.ts`) e matriz de permissões por perfil (`owner`, `manager`, `attendant`, `kitchen` em `src/admin/utils/permissions.ts`). Módulos implementados em `src/admin/AdminApp.tsx`:

| Módulo | Rota | Escopo implementado |
| --- | --- | --- |
| Visão geral | `/admin` | Vendas, pedidos do dia, ticket médio, ranking de produtos e gráfico de 7/30/90 dias |
| Pedidos | `/admin/pedidos` | Fila operacional, filtros por período/pagamento/canal, criação manual e transição controlada de status |
| Cozinha (KDS) | `/admin/cozinha` | Quadro por estágio (Aguardando, Em Preparação, Prontos, Finalizados), cronômetro e alerta de atraso |
| WhatsApp | `/admin/whatsapp` | Conexões das instâncias, fila de conversas, histórico e transferência entre bot e atendente humano |
| Cardápio | `/admin/cardapio` | Gestão de categorias, produtos, variações, adicionais e upload validado de imagens |
| Estoque | `/admin/estoque` | Cadastro de insumos, alertas de estoque mínimo e registro de movimentações |
| Financeiro | `/admin/financeiro` | Faturamento bruto/líquido, recebimentos (Pix/dinheiro), despesas por categoria e fechamento diário |
| Clientes | `/admin/clientes` | Histórico de pedidos e recorrência derivados da base de pedidos |
| Relatórios | `/admin/relatorios` | Consolidado de vendas e cancelamentos com exportação CSV protegida contra formula injection |
| Equipe | `/admin/equipe` | Usuários do painel e controle de perfis de acesso |
| Minha loja | `/admin/minha-loja` | Dados do estabelecimento, horários de balcão/delivery e configuração mascarada de chave Pix |
| Assistente IA | `/admin/assistente-ia` | Regras de atendimento, FAQ, palavras-chave de transferência humana e pausa automática |
| Configurações | `/admin/configuracoes` | Parâmetros gerais, saúde dos serviços e trilha de auditoria |
| Meu plano | `/admin/meu-plano` | Acompanhamento de plano, consumo, faturas e regras de tolerância de assinatura |

## Tecnologias utilizadas

- **Frontend:** React 19, TypeScript 5.8, Vite 6, React Router 7, Tailwind CSS v4, Lucide React
- **Backend e persistência:** Supabase (PostgreSQL com RLS, Auth, Storage, Realtime e Edge Functions em Deno)
- **Mensageria e IA:** Evolution Go (WhatsApp) e OpenRouter
- **Hospedagem:** Vercel (com cabeçalhos de segurança e CSP em `vercel.json`)

## Arquitetura geral

```mermaid
flowchart LR
    CAT["Catálogo digital (React SPA)"] --> API["Edge Function: martins-api"]
    ADM["Painel /admin (React SPA)"] --> ADMIN_API["Edge Function: martins-admin"]
    API <--> DB[("PostgreSQL + RLS")]
    ADMIN_API <--> DB
    ASST["Edge Function: martins-assistant"] <--> DB
    ASST <--> EVO["Evolution Go (WhatsApp)"]
    ASST <--> AI["OpenRouter (texto e visão)"]
```

Este repositório contém a aplicação frontend (`src/`), os scripts de verificação (`scripts/`) e os snapshots/migrations SQL de segurança (`docs/sql/`). O código das Edge Functions em Deno (`martins-api`, `martins-admin`, `martins-assistant` e `martins-billing`) é implantado no projeto Supabase privado e não está versionado neste repositório público.

### Estrutura de diretórios

```text
├── docs/
│   ├── screenshots/  # capturas reais da interface com dados fictícios
│   └── sql/          # políticas RLS, hardening de segurança, OTP e billing
├── public/images/    # imagens otimizadas da marca, categorias e produtos
├── scripts/          # testes de regras de negócio, controles de segurança e assinatura
├── src/
│   ├── pages/        # home, cardápio, checkout e meus pedidos
│   ├── components/   # carrinho, checkout, layout, navegação e modais de produto
│   ├── contexts/     # catálogo, carrinho e notificações
│   ├── services/     # cliente HTTP (martinsApi), mapeamento e storage local
│   ├── utils/        # preços, validação de URLs, formatação e payload de pedido
│   └── admin/        # autenticação, permissões RBAC, clientes de API e módulos do painel
└── vercel.json       # CSP, cabeçalhos HTTP de segurança e rewrites da SPA
```

## Decisões que tomei

### 1. Preço calculado no servidor

O frontend calcula totais apenas para exibição imediata no carrinho, mas nunca envia preços unitários ou valor total como fonte de verdade ao registrar o pedido. Em `src/types/index.ts` (`CreateOrderPayload` e `CreateOrderItemPayload`) e `src/utils/whatsapp.ts` (`buildCreateOrderPayload`), o corpo enviado para `POST /orders` contém apenas `product_id`, `variant_id`, `addon_id` e quantidades — comportamento coberto por asserção explícita em `scripts/test-business-rules.mjs` (`'price' in payload.items[0] === false` e `'total' in payload === false`).

Após a resposta da Edge Function `martins-api`, `submitOrderToApi` (`src/services/martinsApi.ts`) e `src/pages/CheckoutPage.tsx` substituem os cálculos locais pelos valores definitivos (`subtotal`, `deliveryFee` e `total`) retornados pelo servidor. Isso impede adulteração de preços via DevTools ou requisições forjadas.

### 2. Idempotência no checkout

Em conexões móveis instáveis, o cliente pode tocar mais de uma vez em confirmar ou repetir o envio após timeout. Para evitar pedidos duplicados, `src/pages/CheckoutPage.tsx` gera um UUID por revisão usando `generateIdempotencyKey()` (`src/utils/whatsapp.ts`) e mantém essa chave em `idempotencyKeyRef`, além da trava de submissão `isSubmitting`.

Se uma tentativa falhar na rede e o cliente tentar enviar novamente o mesmo pedido revisado, o frontend envia a mesma `idempotency_key` no payload de `POST /orders`. Uma nova chave só é gerada quando o usuário altera a revisão ou após a confirmação bem-sucedida do pedido. A deduplicação da chave no banco é processada pela Edge Function `martins-api`.

### 3. A IA não confirma Pix sozinha

A triagem no WhatsApp e a confirmação financeira são mantidas em camadas separadas para evitar risco de comprovantes falsos ou valores divergentes.

No código deste repositório, o painel administrativo modela explicitamente o controle humano sobre o atendimento e sobre o ciclo do pedido:
- Em `src/admin/modules/whatsapp/WhatsAppPage.tsx`, `src/admin/modules/assistant/AssistantPage.tsx` e `src/admin/contexts/AdminStoreContext.tsx`, conversas alternam entre `bot_active` e `human_active` (transferência manual via "Assumir conversa" ou pausa automática assim que um operador responde).
- As transições de status do pedido obedecem à máquina de estados `ALLOWED_ORDER_TRANSITIONS` (`src/admin/services/adminApiContracts.ts`), aplicadas por operadores autenticados em `src/admin/modules/orders/OrderDetailDrawer.tsx`.
- A chave Pix e configurações sensíveis ficam isoladas em `restaurant_private_settings` sob políticas RLS (`docs/sql/rls_and_security_policies.sql`), sem exposição pública.

Na camada de backend (Edge Function `martins-assistant`, fora deste repositório), a leitura de imagem/PDF do comprovante serve apenas para extração e conferência inicial do valor, encaminhando divergências para atendimento humano — a confirmação efetiva do recebimento do Pix na conta permanece sob responsabilidade do proprietário.

## Segurança

- Nenhuma chave privada (`service_role`, tokens de WhatsApp ou OpenRouter) é exposta no frontend; o cliente utiliza apenas `VITE_SUPABASE_ANON_KEY` com JWT autenticado.
- Políticas RLS, rate limiter distribuído (`private.api_rate_limits`), RPCs transacionais de estoque/configuração e trigger `guard_last_active_owner` documentados em `docs/sql/rls_and_security_policies.sql` e `docs/sql/security_hardening_migration.sql`.
- Sanitização de URLs externas, proteção contra CSV Formula Injection e cabeçalhos CSP/HSTS em `vercel.json`, verificados por `scripts/test-security-controls.mjs`.

## Como executar localmente

Pré-requisitos: Node.js 20+ e um projeto Supabase configurado com as Edge Functions correspondentes.

```bash
git clone https://github.com/nandorochaba/lanchonete-martins.git
cd lanchonete-martins
npm install
cp .env.example .env.local
```

Preencha `.env.local` com as variáveis públicas do seu ambiente (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` e URLs das Edge Functions) e inicie o servidor de desenvolvimento:

```bash
npm run dev
```

### Scripts disponíveis

```bash
npm run dev         # servidor de desenvolvimento Vite
npm run typecheck   # verificação de tipos TypeScript (tsc -b --noEmit)
npm run build       # compilação TypeScript + bundle de produção
npm run preview     # pré-visualização local do build
```

### Verificações automatizadas locais

```bash
node scripts/test-security-controls.mjs     # URLs, CSV injection, timeout de sessão e CSP
node scripts/test-subscription-module.mjs   # regras de ciclo, tolerância e isolamento multi-tenant
```

---

Projeto desenvolvido pela [Sanyr Tecnologia](https://sanyr.com.br) para a Lanchonete Martins.
