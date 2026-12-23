-- ============================================================================
-- 07_solicitacoes_reavaliacao.sql
-- Remodela solicitacoes_prorrogacao para comportar também solicitações de
-- reavaliação (fechamentos desconsiderados, sessões desconsideradas e glosas),
-- mantendo 100% de compatibilidade com os pedidos de prorrogação existentes.
-- ============================================================================

-- 1. Adicionar coluna referencia_alvo JSONB para identificar o item contestado
ALTER TABLE public.solicitacoes_prorrogacao
    ADD COLUMN IF NOT EXISTS referencia_alvo JSONB;

-- 2. Ampliar CHECK de tipo para aceitar 'reavaliacao'
DO $$
DECLARE
    con_name TEXT;
BEGIN
    SELECT c.conname INTO con_name
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'solicitacoes_prorrogacao'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%justificativa_atraso%';

    IF con_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE public.solicitacoes_prorrogacao DROP CONSTRAINT %I', con_name);
    END IF;
END $$;

ALTER TABLE public.solicitacoes_prorrogacao
    DROP CONSTRAINT IF EXISTS solicitacoes_prorrogacao_tipo_check;

ALTER TABLE public.solicitacoes_prorrogacao
    ADD CONSTRAINT solicitacoes_prorrogacao_tipo_check
    CHECK (tipo IN ('prorrogacao', 'justificativa_atraso', 'reavaliacao'));

-- 3. Ajustar CHECK de dias_solicitados para permitir 0 em reavaliações (e 1..30 nas prorrogações)
DO $$
DECLARE
    con_name TEXT;
BEGIN
    SELECT c.conname INTO con_name
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'solicitacoes_prorrogacao'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%dias_solicitados%';

    IF con_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE public.solicitacoes_prorrogacao DROP CONSTRAINT %I', con_name);
    END IF;
END $$;

ALTER TABLE public.solicitacoes_prorrogacao
    DROP CONSTRAINT IF EXISTS solicitacoes_prorrogacao_dias_solicitados_check;

ALTER TABLE public.solicitacoes_prorrogacao
    ADD CONSTRAINT solicitacoes_prorrogacao_dias_solicitados_check
    CHECK (
        (tipo = 'reavaliacao' AND dias_solicitados >= 0 AND dias_solicitados <= 30)
        OR
        (tipo <> 'reavaliacao' AND dias_solicitados >= 1 AND dias_solicitados <= 30)
    );

-- 4. Índice parcial para listagem rápida de reavaliações pendentes na tela de Auditoria
CREATE INDEX IF NOT EXISTS idx_solicitacoes_reavaliacao_pendentes
    ON public.solicitacoes_prorrogacao (criado_em DESC)
    WHERE status = 'pendente' AND tipo = 'reavaliacao';
