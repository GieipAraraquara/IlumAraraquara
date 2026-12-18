-- ============================================================================
-- 02_prorrogacoes_prazo.sql
-- Módulo de Solicitação de Prorrogação de Prazo e Justificativa de Atraso
-- ============================================================================

-- 1. Adicionar coluna dias_prorrogados nas tabelas de OS
ALTER TABLE public.ordens_servico
    ADD COLUMN IF NOT EXISTS dias_prorrogados INTEGER NOT NULL DEFAULT 0;

ALTER TABLE public.ordens_servico_pracas
    ADD COLUMN IF NOT EXISTS dias_prorrogados INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
    IF to_regclass('public.chamados') IS NOT NULL THEN
        EXECUTE 'ALTER TABLE public.chamados
            ADD COLUMN IF NOT EXISTS dias_prorrogados INTEGER NOT NULL DEFAULT 0';
    END IF;
END $$;

-- 2. Atualizar a view vw_todas_ordens_servico expondo dias_prorrogados
CREATE OR REPLACE VIEW public.vw_todas_ordens_servico AS
 SELECT os.id,
    os.protocolo,
    os.status,
    os.prioridade,
    os.telefone_fixo,
    os.telefone_celular,
    os.quantidade,
    os.descricao,
    f.materiais,
    os.data_abertura,
    COALESCE(os.data_fechamento, f.data_fechamento) AS data_fechamento,
    os.cpf_solicitante,
    os.municipe_nome,
    os.user_id,
    os.user_email,
    os.origem_login,
    os.operador,
    os.status_auditoria,
    os.data_conclusao_auditoria,
    os.pontos_inicial,
    f.fotos AS pontos_final,
    os.motivo_aprovacao,
    f.operador AS operador_finalizacao,
    f.texto_auditoria_ocr,
    os.glosas,
    NULL::text AS praca_nome,
    NULL::jsonb AS problemas,
    NULL::text AS endereco,
    NULL::text AS coordenada,
    NULL::text AS plaqueta_inicial,
    NULL::text AS plaqueta_final,
    NULL::text AS coordenada_reparo,
    NULL::integer AS qtd_eletricistas,
    NULL::jsonb AS historico_sessoes,
    NULL::integer AS tempo_total_minutos,
    NULL::text AS foto_entrada,
    os.justificativa_status AS observacao_final,
    'iluminacao'::text AS tipo_os,
    COALESCE(f.anexo_plaqueta_divergente, false) AS anexo_plaqueta_divergente,
    os.justificativa_status,
    COALESCE(os.travada_pagamento, false) AS travada_pagamento,
    os.medicao_periodo_travado,
    os.travada_em,
    os.travada_por,
    COALESCE(os.dias_prorrogados, 0) AS dias_prorrogados
   FROM ordens_servico os
     LEFT JOIN LATERAL ( SELECT fe.materiais,
            fe.data_fechamento,
            fe.fotos,
            fe.operador,
            fe.texto_auditoria_ocr,
            fe.anexo_plaqueta_divergente
           FROM fechamentos_os fe
          WHERE fe.protocolo = os.protocolo AND COALESCE(fe.desconsiderado, false) = false
          ORDER BY fe.numero_fechamento DESC, fe.data_fechamento DESC
         LIMIT 1) f ON true
UNION ALL
 SELECT p.id,
    p.protocolo,
    p.status,
    p.prioridade,
    p.telefone_fixo,
    p.telefone_celular,
    NULL::integer AS quantidade,
    p.descricao,
    f.materiais,
    p.data_abertura,
    COALESCE(p.data_fechamento, f.data_fechamento) AS data_fechamento,
    p.cpf_solicitante,
    p.municipe_nome,
    p.user_id,
    p.user_email,
    p.origem_login,
    p.operador,
    p.status_auditoria,
    p.data_conclusao_auditoria,
    NULL::jsonb AS pontos_inicial,
    NULL::jsonb AS pontos_final,
    p.motivo_aprovacao,
    f.operador AS operador_finalizacao,
    f.texto_auditoria_ocr,
    p.glosas,
    p.praca_nome,
    p.problemas,
    p.endereco,
    p.coordenada,
    p.plaqueta_inicial,
    NULL::text AS plaqueta_final,
    NULL::text AS coordenada_reparo,
    p.qtd_eletricistas,
    p.historico_sessoes,
    p.tempo_total_minutos,
    p.foto_entrada,
    COALESCE(p.justificativa_status, f.observacoes) AS observacao_final,
    'praca'::text AS tipo_os,
    COALESCE(f.anexo_plaqueta_divergente, false) AS anexo_plaqueta_divergente,
    p.justificativa_status,
    COALESCE(p.travada_pagamento, false) AS travada_pagamento,
    p.medicao_periodo_travado,
    p.travada_em,
    p.travada_por,
    COALESCE(p.dias_prorrogados, 0) AS dias_prorrogados
   FROM ordens_servico_pracas p
     LEFT JOIN LATERAL ( SELECT fe.materiais,
            fe.data_fechamento,
            fe.operador,
            fe.texto_auditoria_ocr,
            fe.observacoes,
            fe.anexo_plaqueta_divergente
           FROM fechamentos_os fe
          WHERE fe.protocolo = p.protocolo AND COALESCE(fe.desconsiderado, false) = false
          ORDER BY fe.numero_fechamento DESC, fe.data_fechamento DESC
         LIMIT 1) f ON true;

-- 3. Criar tabela de solicitações de prorrogação / justificativa de atraso
CREATE TABLE IF NOT EXISTS public.solicitacoes_prorrogacao (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tipo TEXT NOT NULL CHECK (tipo IN ('prorrogacao', 'justificativa_atraso')),
    escopo TEXT NOT NULL CHECK (escopo IN ('individual', 'lote')),
    protocolos TEXT[] NOT NULL,
    motivo TEXT NOT NULL,
    justificativa TEXT NOT NULL,
    dias_solicitados INTEGER NOT NULL DEFAULT 1 CHECK (dias_solicitados >= 1 AND dias_solicitados <= 30),
    fotos JSONB NOT NULL DEFAULT '[]'::jsonb,
    status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'aprovada', 'rejeitada')),
    solicitante_nome TEXT,
    solicitante_email TEXT,
    aprovador_nome TEXT,
    aprovador_email TEXT,
    observacao_gestor TEXT,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    decidido_em TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_solicitacoes_prorrogacao_pendentes
    ON public.solicitacoes_prorrogacao (criado_em DESC)
    WHERE status = 'pendente';

CREATE INDEX IF NOT EXISTS idx_solicitacoes_prorrogacao_protocolos
    ON public.solicitacoes_prorrogacao USING GIN (protocolos);

-- 4. RLS básico para usuários autenticados
ALTER TABLE public.solicitacoes_prorrogacao ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Permitir leitura autenticada em solicitacoes_prorrogacao" ON public.solicitacoes_prorrogacao;
CREATE POLICY "Permitir leitura autenticada em solicitacoes_prorrogacao"
    ON public.solicitacoes_prorrogacao
    FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS "Permitir insercao autenticada em solicitacoes_prorrogacao" ON public.solicitacoes_prorrogacao;
CREATE POLICY "Permitir insercao autenticada em solicitacoes_prorrogacao"
    ON public.solicitacoes_prorrogacao
    FOR INSERT
    TO authenticated
    WITH CHECK (true);

DROP POLICY IF EXISTS "Permitir atualizacao autenticada em solicitacoes_prorrogacao" ON public.solicitacoes_prorrogacao;
CREATE POLICY "Permitir atualizacao autenticada em solicitacoes_prorrogacao"
    ON public.solicitacoes_prorrogacao
    FOR UPDATE
    TO authenticated
    USING (true)
    WITH CHECK (true);
