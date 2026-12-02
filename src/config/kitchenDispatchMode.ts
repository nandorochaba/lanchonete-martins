// ============================================================================
// CONTROLE DE VERSÃO — ENVIO DE PEDIDOS PARA A COZINHA
// ----------------------------------------------------------------------------
// Alterna o comportamento do projeto na hora de subir (build/deploy):
//
//   'group'         -> 1 instância WhatsApp (Atendimento) envia os pedidos
//                      confirmados direto para um Grupo da Cozinha no WhatsApp.
//   'dual_whatsapp' -> 2 instâncias WhatsApp separadas (Atendimento + Cozinha),
//                      cada uma com seu próprio QR Code.
//
// Como alternar na hora de subir:
//   1. Sem editar código (recomendado na Vercel / .env.local):
//        VITE_KITCHEN_DISPATCH_MODE=group
//      ou
//        VITE_KITCHEN_DISPATCH_MODE=dual_whatsapp
//
//   2. Ou trocando o padrão diretamente aqui em DEFAULT_KITCHEN_DISPATCH_MODE.
// ============================================================================

export type KitchenDispatchMode = 'group' | 'dual_whatsapp';

export const DEFAULT_KITCHEN_DISPATCH_MODE: KitchenDispatchMode = 'group';

// Padrões pré-definidos ao clicar em "Criar Grupo de Pedidos"
export const DEFAULT_KITCHEN_GROUP_NAME = 'Pedido dos clientes';
export const DEFAULT_KITCHEN_GROUP_PARTICIPANT_PHONE = '5511978212759'; // Sanyr (11) 97821-2759

export function parseKitchenDispatchMode(raw?: string | null): KitchenDispatchMode | null {
  const normalized = String(raw ?? '')
    .trim()
    .toLowerCase();
  if (normalized === 'group' || normalized === 'grupo') return 'group';
  if (normalized === 'dual_whatsapp' || normalized === 'whatsapp' || normalized === 'dual') {
    return 'dual_whatsapp';
  }
  return null;
}

export function getKitchenDispatchMode(): KitchenDispatchMode {
  const envValue = (import.meta.env.VITE_KITCHEN_DISPATCH_MODE as string | undefined) ?? '';
  return parseKitchenDispatchMode(envValue) ?? DEFAULT_KITCHEN_DISPATCH_MODE;
}

export const KITCHEN_DISPATCH_MODE: KitchenDispatchMode = getKitchenDispatchMode();
export const IS_KITCHEN_GROUP_MODE = KITCHEN_DISPATCH_MODE === 'group';
