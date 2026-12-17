-- ============================================================================
-- 01_trava_irreversivel_os_medicao.sql
-- Trava 100% Irreversível de Ordens de Serviço Concluídas após Pagamento
-- ============================================================================

-- 1. Adicionar colunas de travamento nas tabelas de OS
ALTER TABLE public.ordens_servico
    ADD COLUMN IF NOT EXISTS travada_pagamento BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS medicao_periodo_travado TEXT,
    ADD COLUMN IF NOT EXISTS travada_em TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS travada_por TEXT;

ALTER TABLE public.ordens_servico_pracas
    ADD COLUMN IF NOT EXISTS travada_pagamento BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS medicao_periodo_travado TEXT,
    ADD COLUMN IF NOT EXISTS travada_em TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS travada_por TEXT;

DO $$
BEGIN
    IF to_regclass('public.chamados') IS NOT NULL THEN
        EXECUTE 'ALTER TABLE public.chamados
            ADD COLUMN IF NOT EXISTS travada_pagamento BOOLEAN NOT NULL DEFAULT false,
            ADD COLUMN IF NOT EXISTS medicao_periodo_travado TEXT,
            ADD COLUMN IF NOT EXISTS travada_em TIMESTAMPTZ,
            ADD COLUMN IF NOT EXISTS travada_por TEXT';
    END IF;
END $$;

-- Índices para checagem rápida nas triggers e filtros de medição
CREATE INDEX IF NOT EXISTS idx_ordens_servico_travada_prot
    ON public.ordens_servico (protocolo) WHERE travada_pagamento = true;

CREATE INDEX IF NOT EXISTS idx_ordens_servico_pracas_travada_prot
    ON public.ordens_servico_pracas (protocolo) WHERE travada_pagamento = true;

-- 2. Colunas opcionais na tabela de configurações de medição (medicao_configuracoes_tr)
ALTER TABLE public.medicao_configuracoes_tr
    ADD COLUMN IF NOT EXISTS medicao_travada BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS travada_em TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS travada_por TEXT;

-- 3. Atualizar a view vw_todas_ordens_servico expondo os campos de trava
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
    os.travada_por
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
    p.travada_por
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

-- 4. Função de Trigger 100% Irreversível para OSs (ordens_servico, ordens_servico_pracas, chamados)
CREATE OR REPLACE FUNCTION public.fn_bloquear_alteracao_os_travada()
RETURNS TRIGGER AS $$
BEGIN
    IF OLD.travada_pagamento IS TRUE THEN
        RAISE EXCEPTION 'BLOQUEIO_IRREVERSIVEL: A OS % foi travada permanentemente após pagamento da medição (%) em % e não pode mais ser alterada ou excluída.',
            COALESCE(OLD.protocolo, OLD.id::text),
            COALESCE(OLD.medicao_periodo_travado, 'N/A'),
            COALESCE(to_char(OLD.travada_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI'), 'data não registrada')
            USING ERRCODE = 'P0001';
    END IF;

    -- Garante que só seja possível travar uma OS se ela estiver efetivamente Concluída, Cancelada ou Rejeitada
    IF TG_OP = 'UPDATE' AND (OLD.travada_pagamento IS NOT TRUE) AND (NEW.travada_pagamento IS TRUE) THEN
        IF lower(COALESCE(NEW.status, '')) NOT LIKE '%conclu%'
           AND lower(COALESCE(NEW.status, '')) NOT LIKE '%cancel%'
           AND lower(COALESCE(NEW.status, '')) NOT LIKE '%rejeit%' THEN
            RAISE EXCEPTION 'TRAVA_NEGADA: Apenas OSs com status Concluída, Cancelada ou Rejeitada podem ser travadas para pagamento (OS %, status atual: %).',
                COALESCE(NEW.protocolo, NEW.id::text), COALESCE(NEW.status, 'N/A')
                USING ERRCODE = 'P0001';
        END IF;
        NEW.travada_em := COALESCE(NEW.travada_em, NOW());
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_bloquear_alteracao_os_travada ON public.ordens_servico;
CREATE TRIGGER trg_bloquear_alteracao_os_travada
    BEFORE UPDATE OR DELETE ON public.ordens_servico
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_bloquear_alteracao_os_travada();

DROP TRIGGER IF EXISTS trg_bloquear_alteracao_os_pracas_travada ON public.ordens_servico_pracas;
CREATE TRIGGER trg_bloquear_alteracao_os_pracas_travada
    BEFORE UPDATE OR DELETE ON public.ordens_servico_pracas
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_bloquear_alteracao_os_travada();

DO $$
BEGIN
    IF to_regclass('public.chamados') IS NOT NULL THEN
        EXECUTE 'DROP TRIGGER IF EXISTS trg_bloquear_alteracao_chamados_travada ON public.chamados';
        EXECUTE 'CREATE TRIGGER trg_bloquear_alteracao_chamados_travada
            BEFORE UPDATE OR DELETE ON public.chamados
            FOR EACH ROW
            EXECUTE FUNCTION public.fn_bloquear_alteracao_os_travada()';
    END IF;
END $$;

-- 5. Função de Trigger 100% Irreversível para fechamentos_os
CREATE OR REPLACE FUNCTION public.fn_bloquear_alteracao_fechamento_travado()
RETURNS TRIGGER AS $$
DECLARE
    v_protocolo TEXT;
    v_travada BOOLEAN := false;
BEGIN
    v_protocolo := COALESCE(NEW.protocolo, OLD.protocolo);

    IF v_protocolo IS NOT NULL THEN
        SELECT EXISTS (
            SELECT 1 FROM public.ordens_servico
            WHERE protocolo = v_protocolo AND travada_pagamento IS TRUE
            UNION ALL
            SELECT 1 FROM public.ordens_servico_pracas
            WHERE protocolo = v_protocolo AND travada_pagamento IS TRUE
        ) INTO v_travada;

        IF NOT v_travada AND to_regclass('public.chamados') IS NOT NULL THEN
            EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.chamados WHERE protocolo = $1 AND travada_pagamento IS TRUE)'
                INTO v_travada USING v_protocolo;
        END IF;

        IF v_travada THEN
            RAISE EXCEPTION 'BLOQUEIO_IRREVERSIVEL: A OS % está travada permanentemente após pagamento da medição e não aceita novos fechamentos ou alterações de materiais.',
                v_protocolo
                USING ERRCODE = 'P0001';
        END IF;
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_bloquear_alteracao_fechamento_travado ON public.fechamentos_os;
CREATE TRIGGER trg_bloquear_alteracao_fechamento_travado
    BEFORE INSERT OR UPDATE OR DELETE ON public.fechamentos_os
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_bloquear_alteracao_fechamento_travado();
