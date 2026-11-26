<div align="center">

# 🍔 Lanchonete Martins

**Catálogo digital, gestão operacional e atendimento automatizado pelo WhatsApp.**

Uma solução desenvolvida pela **Sanyr Tecnologia** para conectar a experiência de compra do cliente à rotina de quem administra a lanchonete.

![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-6-646CFF?style=flat-square&logo=vite&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL-3ECF8E?style=flat-square&logo=supabase&logoColor=white)
![WhatsApp](https://img.shields.io/badge/WhatsApp-Atendimento-25D366?style=flat-square&logo=whatsapp&logoColor=white)

</div>

> **Projeto de portfólio da Sanyr Tecnologia.** Aplicação full-stack com catálogo mobile-first, painel administrativo e integração de atendimento via WhatsApp.

---

## Sobre o projeto

A Lanchonete Martins reúne em uma única plataforma a jornada do cliente e as ferramentas de operação do estabelecimento. O cliente consulta o cardápio, personaliza itens, monta o pedido e acompanha seu histórico. A equipe administra pedidos, cozinha, produtos, estoque e atendimento em um painel próprio.

## Sumário

1. [Arquitetura Geral](#arquitetura-geral)
2. [Stack Tecnológica e Segurança por Design](#stack-tecnológica-e-segurança-por-design)
3. [Catálogo Digital (Experiência do Cliente)](#catálogo-digital-experiência-do-cliente)
4. [Painel Administrativo (13 Módulos)](#painel-administrativo-13-módulos)
5. [Animações Interativas e Fluidez (UI/UX)](#animações-interativas-e-fluidez-uiux)
6. [Atendente Automático com IA no WhatsApp](#atendente-automático-com-ia-no-whatsapp)
7. [Galeria do Produto](#galeria-do-produto)
8. [Fluxo de pagamento Pix](#fluxo-de-pagamento-pix)
9. [Estrutura de Pastas](#estrutura-de-pastas)
10. [Como Executar Localmente](#como-executar-localmente)

---

## Arquitetura Geral

Toda a operação é conectada em tempo real: o catálogo público nunca calcula preços confiáveis apenas no navegador — o backend valida itens, adicionais, taxas e horários diretamente no PostgreSQL, gera o pedido com idempotência e integra o fluxo com o WhatsApp.

```mermaid
flowchart LR
    subgraph Client["Frontend SPA (React 19 + Vite + Tailwind v4)"]
        CAT["Catálogo Digital\n(Mobile-First)"]
        ADM["Painel Administrativo\n(13 Módulos + RBAC)"]
    end

    subgraph Supa["Supabase (Backend Serverless)"]
        AUTH["Supabase Auth\n(JWT + Perfis)"]
        DB[("PostgreSQL + RLS\nCatálogo, Pedidos, Financeiro, Logs")]
        EDGE["Edge Functions (Deno)\n• martins-api (pública)\n• martins-admin (JWT + RBAC)\n• martins-assistant (Webhook IA)"]
        STG["Storage\n(Imagens de Produtos)"]
    end

    subgraph WA["Mensageria & IA"]
        EVO["Evolution Go\n(Instâncias Atendimento + Cozinha)"]
        AI["OpenRouter\n(LLM Texto + Visão Multimodal)"]
    end

    CAT -->|GET /catalog · POST /orders| EDGE
    ADM -->|JWT Auth| AUTH
    ADM -->|REST Protegido + Realtime| EDGE
    ADM -->|Upload Seguro| STG
    EDGE <--> DB
    EVO <-->|Webhooks & Envio| EDGE
    EDGE <-->|Respostas & Leitura de Comprovante Pix| AI
```

---

## Stack Tecnológica e Segurança por Design

### Tecnologias Utilizadas

| Camada | Tecnologias | Papel no Projeto |
| --- | --- | --- |
| **Frontend** | React 19, TypeScript 5.8, Vite 6, React Router 7 | SPA performática com *code-splitting* por módulo e tipagem estrita |
| **Estilização** | Tailwind CSS v4, Lucide Icons | Tema dark premium (`#090909` + amarelo `#FFC400`), responsivo e acessível |
| **Backend & Banco** | Supabase (PostgreSQL, Auth, Storage, Edge Functions em Deno) | API serverless, persistência transacional, uploads e autenticação |
| **WhatsApp & IA** | Evolution Go (Docker + Cloudflare Tunnel), OpenRouter API | Atendimento automatizado, disparo de comandas e leitura de comprovantes |
| **Hospedagem** | Vercel (`vercel.json` com rewrite SPA) | Build automático, CDN global e HTTPS nativo |

### Boas Práticas de Segurança Aplicadas

- **Zero segredos no frontend:** chaves privadas (`service_role`, tokens de API da Evolution Go, OpenRouter e segredos de webhook) existem **exclusivamente** nas variáveis de ambiente do servidor (Supabase Edge Functions). O navegador recebe apenas URLs públicas e a chave `anon/publishable`.
- **Row Level Security (RLS) no PostgreSQL:** tabelas sensíveis (como configurações privadas, chave Pix e dados administrativos) são bloqueadas para acesso anônimo; somente rotas autenticadas e autorizadas leem ou alteram esses dados.
- **Controle de Acesso por Perfil (RBAC):** 4 níveis de permissão (`Proprietário`, `Gerente`, `Atendente` e `Cozinha`) verificados tanto na interface (`src/admin/utils/permissions.ts`) quanto no servidor (`martins-admin`).
- **Preços e totais calculados no servidor:** ao finalizar um pedido, o frontend envia apenas os IDs dos produtos, variações e adicionais; o backend consulta os preços reais no banco, impedindo adulteração de valores.
- **Idempotência de pedidos:** cada tentativa de checkout envia uma `idempotency_key` única, evitando pedidos duplicados por clique duplo ou oscilação de rede.
- **Auditoria segura:** ações críticas (alteração de status, preços, equipe ou chave Pix) gravam trilha de auditoria com dados sensíveis mascarados.

---

## Catálogo Digital (Experiência do Cliente)

Pensado primeiro para celular (**mobile-first**), com navegação rápida e sem fricção:

- **Home e Cardápio Inteligente:** banner principal com status em tempo real (`Aberta` / `Fechada`), barra de busca instantânea por nome, categoria ou ingrediente, grade de categorias e seção de produtos em destaque.
- **Modal de Personalização de Produto:** suporte a variações (ex.: tamanhos de copo de açaí ou porções), grupos de adicionais com limite configurável (ex.: até 3 adicionais), controle de quantidade e campo de observações.
- **Carrinho Persistente com Reconciliação:** salvo localmente (`localStorage` versionado) e sincronizado com a disponibilidade real da API — se um item ficar indisponível, o cliente é avisado automaticamente.
- **Regra Inteligente de Horário (Loja vs. Delivery):**
  - O estabelecimento pode configurar horários diferentes para **funcionamento da loja (balcão)** e para **início das entregas (delivery)**.
  - Se o cliente fizer um pedido enquanto a loja está aberta mas antes do horário de delivery, o carrinho e o checkout travam automaticamente em **Retirada no balcão**, informando o horário em que o delivery será liberado (regra também validada no servidor).
- **Checkout e Meus Pedidos:** formulário com validação de endereço, modalidade, forma de pagamento (Pix ou Dinheiro com troco), envio direto para o WhatsApp da loja e histórico local de pedidos com botão de reabertura dinâmica.

---

## Painel Administrativo (13 Módulos)

Acessível em `/admin`, com autenticação real (login, recuperação de senha e definição de nova senha) e carregamento sob demanda (*lazy loading*) de cada módulo:

| Módulo | Rota | Principais Funcionalidades |
| --- | --- | --- |
| **Visão Geral** | `/admin` | KPIs do dia (vendas, pedidos, ticket médio, produto mais vendido), gráfico de vendas (7/30/90 dias), status da loja sincronizado com o catálogo e atalhos rápidos |
| **Pedidos** | `/admin/pedidos` | Fila em tempo real, filtros por status/pagamento, alteração de estágio (confirmado → preparo → pronto → entrega → entregue), impressão e cancelamento |
| **Cozinha (KDS)** | `/admin/cozinha` | Painel de preparo otimizado para tela de cozinha com modo **Tela Cheia**, alertas visuais de novos pedidos e avanço rápido de etapa |
| **WhatsApp** | `/admin/whatsapp` | Gestão das instâncias (Atendimento e Cozinha) com pareamento via QR Code, status em tempo real e central de conversas com rolagem interna independente e envio manual |
| **Cardápio** | `/admin/cardapio` | CRUD completo de categorias, produtos, variações, adicionais, disponibilidade instantânea e upload de fotos para o Storage |
| **Estoque** | `/admin/estoque` | Controle de insumos, alertas de estoque baixo, registro de entradas/saídas e histórico de movimentações |
| **Financeiro** | `/admin/financeiro` | Fluxo de caixa, receitas por forma de pagamento (Pix/Dinheiro), despesas operacionais e balanço do período |
| **Clientes** | `/admin/clientes` | Base de clientes consolidada automaticamente a partir dos pedidos, com histórico, frequência e ticket médio |
| **Relatórios** | `/admin/relatorios` | Relatórios gerenciais de vendas, cancelamentos e histórico de pedidos com exportação em **CSV** |
| **Equipe** | `/admin/equipe` | Cadastro de colaboradores com definição de perfil (RBAC), senha inicial, redefinição de senha e ativação/desativação de acesso |
| **Minha Loja** | `/admin/minha-loja` | Dados da lanchonete, controle manual de abertura/fechamento, **horários independentes de Loja e Delivery** (com atalho para replicar nos dias abertos) e cadastro dedicado da **Chave Pix** |
| **Assistente IA** | `/admin/assistente-ia` | Configuração completa do atendente virtual: ativação/pausa, personalidade, estilo de resposta, regras de comportamento, perguntas frequentes (FAQ) e link do catálogo |
| **Configurações** | `/admin/configuracoes` | Configuração do **Telefone/WhatsApp do Catálogo** (com atalho de 1 clique para o número conectado e link de teste), auditoria e parâmetros gerais |

---

## Animações Interativas e Fluidez (UI/UX)

A interface foi refinada para transmitir resposta imediata e sensação de aplicativo nativo tanto no desktop quanto no celular:

- **Transição suave entre módulos e páginas (`pageIn`):** entrada com *fade* + deslocamento vertical sutil (`translateY(10px)`) usando curva `cubic-bezier(0.22, 1, 0.36, 1)` e `animation-fill-mode: backwards` (que remove o `transform` ao final para não afetar modais `position: fixed`).
- **Pré-carregamento inteligente de módulos (`src/admin/modulePreload.ts`):**
  - Após o login no painel, os 12 módulos secundários são pré-carregados silenciosamente em segundo plano via `requestIdleCallback`.
  - Ao passar o mouse, focar ou tocar em um item do menu lateral, o módulo correspondente é pré-carregado imediatamente, eliminando "piscadas" de telas de carregamento.
- **Menu lateral responsivo:** no desktop, alterna suavemente entre modo expandido e compacto (`transition-[width]`); no mobile, abre com *backdrop* em *fade* e gaveta deslizando da esquerda (`slideInLeft`), além de feedback tátil (`active:scale-[0.98]`) nos botões.
- **Microinterações no Catálogo:** animação de destaque no badge do carrinho (`badgePop`), abertura suave de gavetas (`slideInRight`) e modais (`scaleIn` / `slideUp`), *skeletons* com efeito `shimmer` durante carregamento inicial e agrupamento de rotas do cardápio para trocar categorias sem "pular" a tela.
- **Mobile-friendly de verdade:** campos de texto ajustados para `16px` em telas menores para impedir o zoom automático indesejado em iOS/Android, menus suspensos ancorados dentro da viewport e respeito total à preferência de acessibilidade `prefers-reduced-motion`.

---

## Atendente Automático com IA no WhatsApp

O atendente (`martins-assistant`) automatiza o atendimento de ponta a ponta sem perder o toque humano:

```mermaid
sequenceDiagram
    actor C as Cliente (WhatsApp)
    participant E as Evolution Go
    participant B as martins-assistant (IA)
    participant K as WhatsApp Cozinha

    C->>E: Envia mensagem ou #Pedido
    E->>B: Webhook recebido
    B->>B: Micro-debounce (2,2s) + consulta cardápio/horários reais
    B-->>C: Responde dúvida ou envia confirmação curta do #Pedido
    C->>E: Responde "SIM"
    E->>B: Confirmação do pedido
    B->>K: Dispara comanda formatada automaticamente
    B-->>C: Confirma envio à cozinha + envia Chave Pix
    C->>E: Envia comprovante Pix (imagem ou PDF)
    E->>B: Download da mídia + análise multimodal
    B->>B: Extrai dados apresentados e compara o valor com o pedido
    B-->>C: Informa que o comprovante foi recebido para conferência
    B-->>K: Sinaliza a necessidade de validação humana do pagamento
    Note over K: Proprietário confere o extrato/conta bancária e confirma o crédito
```

### Destaques do Atendente IA

- **Zero redundância:** micro-debounce de 2,2s para agrupar mensagens picadas do cliente e verificação pós-IA para evitar respostas duplicadas ou fora de ordem.
- **Consciência em tempo real:** conhece o horário atual, se a loja está aberta para delivery ou apenas retirada no balcão, todos os produtos disponíveis, preços, adicionais e FAQs cadastrados no painel.
- **Confirmação de pedido & Cozinha:** ao receber o `#número` do pedido e o `SIM` do cliente, valida os dados no banco, envia a comanda formatada para o WhatsApp da cozinha e entrega a Chave Pix ao cliente.
- **Leitura automática de comprovante Pix (Imagem e PDF):** baixa o arquivo enviado pelo cliente, identifica via IA multimodal se é um comprovante de pagamento, extrai o valor pago e compara com o total oficial do pedido:
  - **Valor compatível:** informa que recebeu o comprovante e que o pagamento aguarda conferência. A leitura do documento não é confirmação de crédito bancário.
  - **Valor divergente, suspeito ou ilegível:** informa que não conseguiu validar os dados apresentados e encaminha a conversa para atendimento humano.
  - **Validação final:** o proprietário confere a entrada efetiva do dinheiro na conta bancária e só então confirma o pagamento. A IA não declara o Pix como pago apenas com base na imagem ou PDF enviado pelo cliente.
- **Transbordo humano (*Handoff*):** se o cliente digitar `atendente` ou se um membro da equipe responder manualmente pelo WhatsApp ou pelo Painel, a IA pausa automaticamente até ser reativada.

---

## Galeria do Produto

As capturas abaixo representam telas reais fornecidas durante a documentação do projeto. A galeria completa de imagens e demonstrações será mantida em [docs/media](docs/media/README.md).

### Experiência do cliente

- Catálogo inicial e categorias
- Cardápio completo, busca e personalização de produtos
- Checkout, escolha de entrega/retirada e pagamento
- Histórico de pedidos e navegação mobile

### Painel administrativo

- Visão geral e indicadores
- Gestão de pedidos e painel da cozinha
- Gestão de produtos e categorias
- Conexões e conversas do WhatsApp
- Controle de estoque

## Fluxo de pagamento Pix

A leitura automatizada do comprovante é uma etapa de **interpretação de informações**, não uma integração bancária.

1. O cliente envia uma imagem ou PDF do comprovante.
2. A IA identifica os dados visíveis e extrai o valor informado.
3. O sistema compara o valor apresentado com o total do pedido.
4. O cliente é informado de que o comprovante foi recebido e está aguardando conferência.
5. O proprietário verifica a movimentação diretamente na conta bancária e confirma o pagamento.

**Regra essencial:** comprovante enviado pelo cliente não significa dinheiro recebido. A confirmação final depende da conferência do proprietário.

---

## Estrutura de Pastas

```text
src/
├── App.tsx                         # Roteamento principal (Catálogo + Admin lazy)
├── styles/index.css                # Tokens visuais, animações e ajustes mobile
├── pages/                          # HomePage, MenuPage, CheckoutPage, OrdersPage
├── components/                     # UI do catálogo (header, carrinho, checkout, modais)
├── contexts/                       # CatalogContext, CartContext, ToastContext
├── services/                       # Cliente HTTP (martinsApi), mapper e persistência local
├── utils/                          # Formatação monetária, busca, preços e links WhatsApp
└── admin/
    ├── AdminApp.tsx                # Rotas autenticadas e controle de permissão
    ├── modulePreload.ts            # Pré-carregamento inteligente dos módulos
    ├── components/                 # Layout, Sidebar, Header, KPIs, gráficos e estados
    ├── contexts/                   # AdminAuthContext e AdminStoreContext
    ├── services/                   # Integração com Supabase Auth, Storage e Edge Functions
    ├── utils/                      # RBAC (permissions.ts), exportação CSV e formatação
    └── modules/                    # Os 13 módulos do painel administrativo
        ├── dashboard/              ├── orders/                 ├── kitchen/
        ├── whatsapp/               ├── catalog/                ├── inventory/
        ├── finance/                ├── customers/              ├── reports/
        ├── team/                   ├── store/                  ├── assistant/
        └── settings/
```

---

## Como Executar Localmente

### Pré-requisitos
- **Node.js 20+** e **npm**
- Um projeto configurado no **Supabase** (para conectar às Edge Functions e ao banco PostgreSQL)

### Passo a passo

```bash
# 1. Clone o repositório
git clone https://github.com/nandorochaba/lanchonete-martins.git
cd lanchonete-martins

# 2. Instale as dependências
npm install

# 3. Configure as variáveis de ambiente (copie o modelo seguro)
cp .env.example .env.local
# Edite o .env.local com as URLs e a chave pública (anon/publishable) do seu projeto Supabase

# 4. Inicie o servidor de desenvolvimento
npm run dev
```

### Scripts Disponíveis

```bash
npm run dev        # Servidor local com HMR (Vite)
npm run typecheck  # Verificação de tipos TypeScript sem emitir arquivos
npm run build      # Verificação de tipos + build otimizado de produção (dist/)
npm run preview    # Pré-visualização local do build de produção
```

---

## Licença

Projeto desenvolvido para fins de operação comercial e portfólio técnico.
