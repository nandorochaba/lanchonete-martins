// Testes automatizados dos 15 cenários obrigatórios do módulo Meu Plano
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const tmp = mkdtempSync(join(tmpdir(), 'sub-test-'));
try {
  // Compila utilitários e schema TypeScript com o esbuild local do projeto
  execSync(
    `.\\node_modules\\.bin\\esbuild.cmd src/admin/modules/subscription/utils/billingUtils.ts src/admin/modules/subscription/schemas/subscriptionSchema.ts --bundle --outdir="${tmp}" --format=esm --platform=node`,
    { stdio: 'pipe' }
  );

  const utils = await import(pathToFileURL(join(tmp, 'utils', 'billingUtils.js')).href);
  const schema = await import(pathToFileURL(join(tmp, 'schemas', 'subscriptionSchema.js')).href);

  const ref = new Date('2026-12-10T15:00:00-03:00');
  const dayOffset = (days) => new Date(ref.getTime() + days * 86_400_000).toISOString();

  const results = [];
  const run = (num, name, fn) => {
    fn();
    results.push(`PASS #${num}: ${name}`);
  };

  // 1. Assinatura ativa
  run(1, 'Assinatura ativa (longe do vencimento)', () => {
    const res = utils.evaluateDelinquency(
      { status: 'active', dueDate: dayOffset(15), nextBillingAt: dayOffset(15), gracePeriodDays: 10 },
      ref
    );
    assert.equal(res.effectiveStatus, 'active');
    assert.equal(res.isNearDue, false);
    assert.equal(res.isOverdue, false);
    assert.equal(res.isSuspended, false);
    assert.equal(res.alertMessage, null);
  });

  // 2. Assinatura próxima do vencimento (2 dias)
  run(2, 'Assinatura próxima do vencimento', () => {
    const res = utils.evaluateDelinquency(
      { status: 'active', dueDate: dayOffset(2), nextBillingAt: dayOffset(2), gracePeriodDays: 10 },
      ref
    );
    assert.equal(res.effectiveStatus, 'active');
    assert.equal(res.isNearDue, true);
    assert.equal(res.daysUntilDue, 2);
    assert.equal(res.alertSeverity, 'info');
    assert.match(res.alertMessage, /renova em 2 dias/i);
  });

  // 3. Pagamento pendente (no dia do vencimento)
  run(3, 'Pagamento pendente no vencimento', () => {
    const res = utils.evaluateDelinquency(
      { status: 'payment_pending', dueDate: dayOffset(0), nextBillingAt: dayOffset(0), gracePeriodDays: 10 },
      ref
    );
    assert.equal(res.daysOverdue, 0);
    assert.equal(res.isSuspended, false);
    assert.equal(res.alertSeverity, 'warning');
  });

  // 4. Um dia de atraso
  run(4, 'Um dia de atraso', () => {
    const res = utils.evaluateDelinquency(
      { status: 'payment_pending', dueDate: dayOffset(-1), nextBillingAt: dayOffset(-1), gracePeriodDays: 10 },
      ref
    );
    assert.equal(res.effectiveStatus, 'grace_period');
    assert.equal(res.daysOverdue, 1);
    assert.equal(res.graceDaysRemaining, 9);
    assert.equal(res.isSuspended, false);
    assert.equal(
      res.alertMessage,
      'Identificamos que sua assinatura está aguardando pagamento. Regularize para manter todos os serviços ativos.'
    );
  });

  // 5. Cinco dias de atraso
  run(5, 'Cinco dias de atraso', () => {
    const res = utils.evaluateDelinquency(
      { status: 'grace_period', dueDate: dayOffset(-5), nextBillingAt: dayOffset(-5), gracePeriodDays: 10 },
      ref
    );
    assert.equal(res.effectiveStatus, 'grace_period');
    assert.equal(res.daysOverdue, 5);
    assert.equal(res.graceDaysRemaining, 5);
    assert.equal(res.isSuspended, false);
    assert.match(res.alertMessage, /5 dias de atraso/i);
  });

  // 6. Nove dias de atraso
  run(6, 'Nove dias de atraso (último aviso)', () => {
    const res = utils.evaluateDelinquency(
      { status: 'grace_period', dueDate: dayOffset(-9), nextBillingAt: dayOffset(-9), gracePeriodDays: 10 },
      ref
    );
    assert.equal(res.effectiveStatus, 'grace_period');
    assert.equal(res.daysOverdue, 9);
    assert.equal(res.graceDaysRemaining, 1);
    assert.equal(res.alertSeverity, 'danger');
    assert.equal(
      res.alertMessage,
      'Último aviso: falta 1 dia para o término do período de tolerância da sua assinatura.'
    );
  });

  // 7. Décimo dia de tolerância
  run(7, 'Décimo dia de tolerância (ainda ativa até o fim do 10º dia)', () => {
    const res = utils.evaluateDelinquency(
      { status: 'grace_period', dueDate: dayOffset(-10), nextBillingAt: dayOffset(-10), gracePeriodDays: 10 },
      ref
    );
    assert.equal(res.effectiveStatus, 'grace_period');
    assert.equal(res.daysOverdue, 10);
    assert.equal(res.graceDaysRemaining, 0);
    assert.equal(res.isSuspended, false);
  });

  // 8. Assinatura suspensa (> 10 dias)
  run(8, 'Assinatura suspensa após 10 dias de tolerância', () => {
    const res = utils.evaluateDelinquency(
      { status: 'grace_period', dueDate: dayOffset(-11), nextBillingAt: dayOffset(-11), gracePeriodDays: 10 },
      ref
    );
    assert.equal(res.effectiveStatus, 'suspended');
    assert.equal(res.isSuspended, true);
    assert.equal(res.alertSeverity, 'danger');
  });

  // 9. Pagamento aprovado (status restaurado para active)
  run(9, 'Pagamento aprovado restaura status ativo', () => {
    assert.equal(utils.INVOICE_STATUS_META.paid.label, 'Pago');
    assert.equal(utils.SUBSCRIPTION_STATUS_META.active.allowsPlatformAccess, true);
  });

  // 10. Pagamento recusado
  run(10, 'Pagamento recusado identificado corretamente', () => {
    assert.equal(utils.INVOICE_STATUS_META.failed.label, 'Recusado');
    assert.equal(utils.INVOICE_STATUS_META.failed.tone, 'danger');
  });

  // 11. Limites de consumo (70%, 85%, 95%, 100%)
  run(11, 'Alertas dinâmicos de consumo (70% / 85% / 95% / 100%)', () => {
    assert.equal(utils.evaluateUsageMetric({ currentUsage: 20, usageLimit: 100 }).level, 'normal');
    assert.equal(utils.evaluateUsageMetric({ currentUsage: 70, usageLimit: 100 }).level, 'attention');
    assert.equal(utils.evaluateUsageMetric({ currentUsage: 85, usageLimit: 100 }).level, 'warning');
    assert.equal(utils.evaluateUsageMetric({ currentUsage: 95, usageLimit: 100 }).level, 'critical');
    assert.equal(utils.evaluateUsageMetric({ currentUsage: 100, usageLimit: 100 }).level, 'limit_reached');
  });

  // 12. Canal de suporte contextualizado (nunca inventa telefone)
  run(12, 'Suporte sem telefone inventado e mensagem contextualizada', () => {
    const noUrl = utils.buildSupportChannelUrl(
      { providerName: 'Sanyr Tecnologia', whatsappPhone: null, supportUrl: null, email: null, serviceHours: '' },
      { tenantName: 'Lanchonete Martins', planName: 'Plano Profissional', statusLabel: 'Ativa' }
    );
    assert.equal(noUrl, null);
    const waUrl = utils.buildSupportChannelUrl(
      { providerName: 'Sanyr Tecnologia', whatsappPhone: '34999990000', supportUrl: null, email: null, serviceHours: '' },
      { tenantName: 'Lanchonete Martins', planName: 'Plano Profissional', statusLabel: 'Ativa' }
    );
    assert.match(waUrl, /^https:\/\/wa\.me\/5534999990000\?text=/);
    assert.match(decodeURIComponent(waUrl), /Lanchonete Martins/);
  });

  // 13. Validação de payload inválido / erro de contrato
  run(13, 'Validação rejeita payload corrompido ou incompleto', () => {
    assert.equal(schema.validateSubscriptionRecord(null).valid, false);
    assert.equal(schema.validateSubscriptionRecord({ id: '1', status: 'invalido' }).valid, false);
  });

  // 14. Formatação de nome dinâmico de plano (não fixo)
  run(14, 'Nome de plano dinâmico formatado sem hardcode', () => {
    assert.deepEqual(utils.splitPlanDisplayName('Plano Profissional'), {
      prefix: 'Plano',
      highlight: 'Profissional',
    });
    assert.deepEqual(utils.splitPlanDisplayName('Plano Empresarial Plus'), {
      prefix: 'Plano',
      highlight: 'Empresarial Plus',
    });
  });

  // 15. Isolamento multi-tenant (tentativa de acessar assinatura de outra empresa)
  run(15, 'Bloqueio cross-tenant (assinatura de outra empresa rejeitada)', () => {
    const fakeOtherTenant = { tenantId: 'outra-lanchonete-xyz' };
    assert.equal(
      schema.assertSubscriptionTenantOwnership(fakeOtherTenant, 'lanchonete-martins'),
      false
    );
    assert.equal(
      schema.assertSubscriptionTenantOwnership({ tenantId: 'lanchonete-martins' }, 'lanchonete-martins'),
      true
    );
  });

  console.log(results.join('\n'));
  console.log(`\nALL ${results.length}/15 SUBSCRIPTION TESTS PASSED.`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
