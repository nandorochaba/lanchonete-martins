# Lanchonete Martins

Sistema de delivery da Lanchonete Martins, desenvolvido pela Sanyr Tecnologia: catálogo digital para o cliente, painel de gestão para a equipe e atendimento automatizado no WhatsApp.

O cliente monta o pedido pelo catálogo, o pedido cai no painel em tempo real, a cozinha recebe a comanda e o atendimento no WhatsApp responde dúvidas, confirma o pedido e recebe o comprovante Pix.

## Catálogo (cliente)

- Cardápio com busca, categorias e produtos em destaque, com status de loja aberta/fechada em tempo real
- Personalização de itens: variações (tamanhos), grupos de adicionais com limite e observações
- Carrinho salvo no aparelho e reconciliado com a disponibilidade real da API
- Horários separados para balcão e delivery: se a loja está aberta mas o delivery ainda não começou, o pedido trava em retirada no balcão (regra validada também no servidor)
- Checkout com entrega ou retirada, Pix ou dinheiro com troco, e histórico de pedidos

## Painel administrativo

Acesso em `/admin`, com login e 4 perfis de permissão (proprietário, gerente, atendente e cozinha). São 13 módulos:

| Módulo | O que faz |
| --- | --- |
| Visão geral | Vendas e pedidos do dia, ticket médio, gráfico de 7/30/90 dias |
| Pedidos | Fila em tempo real, mudança de estágio, impressão e cancelamento |
| Cozinha (KDS) | Tela de preparo em tela cheia, com alerta de pedido novo |
| WhatsApp | Instâncias de atendimento e cozinha (QR Code) e central de conversas |
| Cardápio | Categorias, produtos, variações, adicionais e fotos |
| Estoque | Insumos, alerta de estoque baixo e movimentações |
| Financeiro | Caixa, receitas por forma de pagamento e despesas |
| Clientes | Base montada a partir dos pedidos, com histórico e frequência |
| Relatórios | Vendas e cancelamentos, com exportação em CSV |
| Equipe | Usuários do painel e perfil de cada um |
| Minha loja | Dados da lanchonete, horários de balcão/delivery e chave Pix |
| Assistente IA | Configuração do atendente do WhatsApp: regras, FAQ e link do catálogo |
| Configurações | Telefone do catálogo, auditoria e parâmetros gerais |

## Atendimento no WhatsApp

O atendente automático (`martins-assistant`) responde com base no cardápio, nos preços e nos horários reais cadastrados no painel. Quando o cliente confirma o pedido, ele envia a comanda formatada para o WhatsApp da cozinha e a chave Pix para o cliente.

Sobre o comprovante Pix: a IA lê a imagem ou PDF enviado, extrai o valor e compara com o total do pedido. Isso não confirma pagamento — quem confirma é o proprietário, conferindo a entrada na conta bancária. Se o valor não bater ou o comprovante estiver ilegível, a conversa vai para atendimento humano. O mesmo acontece se o cliente digitar "atendente" ou se alguém da equipe responder manualmente: a IA pausa até ser reativada.

## Arquitetura

```mermaid
flowchart LR
    CAT["Catálogo digital"] --> EDGE["Supabase Edge Functions"]
    ADM["Painel administrativo"] --> EDGE
    EDGE <--> DB[("PostgreSQL + RLS")]
    EDGE <--> EVO["Evolution Go (WhatsApp)"]
    EDGE <--> AI["OpenRouter (texto e visão)"]
```

- **Frontend:** React 19, TypeScript, Vite, React Router e Tailwind CSS v4, hospedado na Vercel
- **Backend:** Supabase — PostgreSQL, Auth, Storage e Edge Functions em Deno (`martins-api`, `martins-admin` e `martins-assistant`)
- **WhatsApp e IA:** Evolution Go e OpenRouter

## Segurança

- Nenhuma chave privada no frontend: `service_role` e tokens ficam só nas variáveis de ambiente das Edge Functions
- RLS no PostgreSQL: dados sensíveis (chave Pix, configurações) não são acessíveis sem autenticação
- Preço calculado no servidor: o frontend manda só os IDs dos itens, o backend busca os preços no banco
- Idempotência no checkout, para clique duplo ou queda de rede não duplicar pedido
- Auditoria das ações críticas, com dados sensíveis mascarados

## Como rodar

Pré-requisitos: Node.js 20+ e um projeto no Supabase.

```bash
git clone https://github.com/nandorochaba/lanchonete-martins.git
cd lanchonete-martins
npm install
cp .env.example .env.local   # preencha com a URL e a chave pública do seu Supabase
npm run dev
```

Scripts: `npm run dev`, `npm run typecheck`, `npm run build` e `npm run preview`.

## Estrutura

```text
src/
├── pages/        # home, cardápio, checkout e meus pedidos
├── components/   # catálogo: header, carrinho, checkout, modais
├── contexts/     # catálogo, carrinho e toasts
├── services/     # cliente da API e persistência local
├── utils/        # formatação, busca e links de WhatsApp
└── admin/        # painel: rotas, permissões e os 13 módulos
```

---

Projeto da [Sanyr Tecnologia](https://sanyr.com.br) para a Lanchonete Martins.
