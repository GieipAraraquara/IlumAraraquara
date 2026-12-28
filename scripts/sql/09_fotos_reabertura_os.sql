-- ============================================================================
-- 09_fotos_reabertura_os.sql
-- Adiciona suporte a imagens de prova na reabertura de OS (JSONB array de URLs)
-- em ordens_servico, ordens_servico_pracas (e chamados se existir) e expõe
-- fotos_reabertura na view unificada vw_todas_ordens_servico.
-- ============================================================================

-- 1. Adicionar coluna fotos_reabertura nas tabelas de OS
ALTER TABLE public.ordens_servico
    ADD COLUMN IF NOT EXISTS fotos_reabertura JSONB DEFAULT '[]'::jsonb;

ALTER TABLE public.ordens_servico_pracas
    ADD COLUMN IF NOT EXISTS fotos_reabertura JSONB DEFAULT '[]'::jsonb;

DO $$
BEGIN
    IF to_regclass('public.chamados') IS NOT NULL THEN
        EXECUTE 'ALTER TABLE public.chamados
            ADD COLUMN IF NOT EXISTS fotos_reabertura JSONB DEFAULT ''[]''::jsonb';
    END IF;
END $$;

-- 2. Atualizar view vw_todas_ordens_servico mantendo todas as colunas de 06_data_liberacao_os.sql
--    e anexando fotos_reabertura como última coluna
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
    CASE
        WHEN lower(COALESCE(os.status, ''::text)) ~~ '%conclu%'::text
          OR lower(COALESCE(os.status, ''::text)) ~~ '%resolv%'::text
          OR lower(COALESCE(os.status, ''::text)) ~~ '%fechad%'::text
        THEN COALESCE(os.data_fechamento, f.data_fechamento)
        ELSE os.data_fechamento
    END AS data_fechamento,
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
    COALESCE(os.dias_prorrogados, 0) AS dias_prorrogados,
    CASE
        WHEN lower(COALESCE(os.status, ''::text)) IN ('pendente', 'bloqueada') THEN os.data_liberacao
        ELSE COALESCE(os.data_liberacao, os.data_abertura)
    END AS data_liberacao,
    COALESCE(os.fotos_reabertura, '[]'::jsonb) AS fotos_reabertura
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
    CASE
        WHEN lower(COALESCE(p.status, ''::text)) ~~ '%conclu%'::text
          OR lower(COALESCE(p.status, ''::text)) ~~ '%resolv%'::text
          OR lower(COALESCE(p.status, ''::text)) ~~ '%fechad%'::text
        THEN COALESCE(p.data_fechamento, f.data_fechamento)
        ELSE p.data_fechamento
    END AS data_fechamento,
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
    COALESCE(p.dias_prorrogados, 0) AS dias_prorrogados,
    CASE
        WHEN lower(COALESCE(p.status, ''::text)) IN ('pendente', 'bloqueada') THEN p.data_liberacao
        ELSE COALESCE(p.data_liberacao, p.data_abertura)
    END AS data_liberacao,
    COALESCE(p.fotos_reabertura, '[]'::jsonb) AS fotos_reabertura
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

-- 3. Recarregar schema cache do PostgREST
NOTIFY pgrst, 'reload schema';
