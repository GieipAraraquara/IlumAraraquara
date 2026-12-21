-- ============================================================================
-- 04_prorrogacoes_dias_aprovados.sql
-- Adiciona coluna dias_aprovados em solicitacoes_prorrogacao para exibir
-- claramente aprovações parciais (Solicitado: Xd -> Aprovado: Yd).
-- ============================================================================

ALTER TABLE public.solicitacoes_prorrogacao
    ADD COLUMN IF NOT EXISTS dias_aprovados INTEGER;

-- Backfill dos registros já aprovados anteriormente
UPDATE public.solicitacoes_prorrogacao
SET dias_aprovados = dias_solicitados
WHERE status = 'aprovada' AND dias_aprovados IS NULL;

UPDATE public.solicitacoes_prorrogacao
SET dias_aprovados = 0
WHERE status = 'rejeitada' AND dias_aprovados IS NULL;
