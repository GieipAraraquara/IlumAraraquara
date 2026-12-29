-- ============================================================================
-- 12_seguranca_triggers_colunas_e_transicoes.sql
-- Triggers BEFORE INSERT OR UPDATE para proteção de colunas sensíveis,
-- validação de transições de status e integridade de histórico/fechamentos.
-- ============================================================================

-- 1. Trigger de guarda para public.ordens_servico
CREATE OR REPLACE FUNCTION public.fn_guard_ordens_servico_rbac()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_role       TEXT;
    v_status_old TEXT;
    v_status_new TEXT;
BEGIN
    IF public.fn_is_admin() THEN
        RETURN NEW;
    END IF;

    v_role := public.fn_current_user_role();

    IF TG_OP = 'INSERT' THEN
        v_status_new := LOWER(TRIM(COALESCE(NULLIF(NEW.status, ''), 'aberta')));

        IF v_role IN ('ouvidoria', 'fiscal', 'cidadao') THEN
            IF v_status_new NOT IN ('aberta', 'aberto', 'pendente')
               OR COALESCE(NEW.travada_pagamento, FALSE) IS TRUE
               OR COALESCE(NEW.dias_prorrogados, 0) <> 0
               OR (NEW.glosas IS NOT NULL AND NEW.glosas <> '[]'::jsonb)
               OR NEW.data_fechamento IS NOT NULL
               OR NEW.data_conclusao_auditoria IS NOT NULL THEN
                RAISE EXCEPTION 'Acesso negado: dados iniciais inválidos para abertura de Ordem de Serviço.'
                    USING ERRCODE = '42501';
            END IF;

            NEW.user_id := auth.uid();
            NEW.status_auditoria := 'Pendente';
            RETURN NEW;

        ELSIF v_role IN ('operador', 'manutentor') THEN
            IF COALESCE(NEW.protocolo, '') !~ '^IP.+-.+$'
               OR UPPER(TRIM(COALESCE(NEW.municipe_nome, ''))) <> 'ATENDIMENTO DIRETO'
               OR COALESCE(NEW.travada_pagamento, FALSE) IS TRUE
               OR COALESCE(NEW.dias_prorrogados, 0) <> 0
               OR (NEW.glosas IS NOT NULL AND NEW.glosas <> '[]'::jsonb)
               OR NEW.data_conclusao_auditoria IS NOT NULL THEN
                RAISE EXCEPTION 'Acesso negado: apenas Atendimento Emergencial Direto válido pode ser inserido por operador/manutentor.'
                    USING ERRCODE = '42501';
            END IF;

            NEW.status := 'Concluída';
            NEW.status_auditoria := 'Pendente';
            RETURN NEW;

        ELSE
            RAISE EXCEPTION 'Acesso negado: perfil sem permissão para inserir Ordem de Serviço.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF v_role NOT IN ('operador', 'manutentor') THEN
            RAISE EXCEPTION 'Acesso negado: perfil sem permissão para alterar Ordem de Serviço.'
                USING ERRCODE = '42501';
        END IF;

        IF (NEW.id IS DISTINCT FROM OLD.id)
           OR (NEW.protocolo IS DISTINCT FROM OLD.protocolo)
           OR (NEW.data_abertura IS DISTINCT FROM OLD.data_abertura)
           OR (NEW.data_liberacao IS DISTINCT FROM OLD.data_liberacao)
           OR (NEW.cpf_solicitante IS DISTINCT FROM OLD.cpf_solicitante)
           OR (NEW.municipe_nome IS DISTINCT FROM OLD.municipe_nome)
           OR (NEW.telefone_fixo IS DISTINCT FROM OLD.telefone_fixo)
           OR (NEW.telefone_celular IS DISTINCT FROM OLD.telefone_celular)
           OR (NEW.user_id IS DISTINCT FROM OLD.user_id)
           OR (NEW.user_email IS DISTINCT FROM OLD.user_email)
           OR (NEW.origem_login IS DISTINCT FROM OLD.origem_login)
           OR (NEW.prioridade IS DISTINCT FROM OLD.prioridade)
           OR (NEW.quantidade IS DISTINCT FROM OLD.quantidade)
           OR (NEW.pontos_inicial IS DISTINCT FROM OLD.pontos_inicial)
           OR (NEW.motivo_aprovacao IS DISTINCT FROM OLD.motivo_aprovacao)
           OR (NEW.glosas IS DISTINCT FROM OLD.glosas)
           OR (NEW.travada_pagamento IS DISTINCT FROM OLD.travada_pagamento)
           OR (NEW.medicao_periodo_travado IS DISTINCT FROM OLD.medicao_periodo_travado)
           OR (NEW.travada_em IS DISTINCT FROM OLD.travada_em)
           OR (NEW.travada_por IS DISTINCT FROM OLD.travada_por)
           OR (NEW.dias_prorrogados IS DISTINCT FROM OLD.dias_prorrogados)
           OR (NEW.data_conclusao_auditoria IS DISTINCT FROM OLD.data_conclusao_auditoria)
           OR (NEW.fotos_reabertura IS DISTINCT FROM OLD.fotos_reabertura) THEN
            RAISE EXCEPTION 'Acesso negado: tentativa de alteração de coluna restrita na Ordem de Serviço.'
                USING ERRCODE = '42501';
        END IF;

        IF (NEW.status_auditoria IS DISTINCT FROM OLD.status_auditoria)
           AND LOWER(TRIM(COALESCE(NEW.status_auditoria, ''))) <> 'pendente' THEN
            RAISE EXCEPTION 'Acesso negado: apenas administradores podem concluir ou alterar status de auditoria.'
                USING ERRCODE = '42501';
        END IF;

        v_status_old := LOWER(TRIM(COALESCE(OLD.status, '')));
        v_status_new := LOWER(TRIM(COALESCE(NEW.status, '')));

        IF v_role = 'operador' THEN
            IF NEW.justificativa_status IS DISTINCT FROM OLD.justificativa_status THEN
                RAISE EXCEPTION 'Acesso negado: operadores não podem alterar justificativa_status.'
                    USING ERRCODE = '42501';
            END IF;

            IF v_status_old NOT IN ('aberta', 'aberto', 'em andamento', 'iniciado')
               OR v_status_new NOT IN ('aberta', 'aberto', 'em andamento', 'iniciado', 'concluída', 'concluida') THEN
                RAISE EXCEPTION 'Acesso negado: transição de status inválida para operador (% -> %).', OLD.status, NEW.status
                    USING ERRCODE = '42501';
            END IF;
        ELSIF v_role = 'manutentor' THEN
            IF NEW.status IS DISTINCT FROM OLD.status THEN
                IF v_status_old NOT IN ('aberta', 'aberto', 'em andamento', 'iniciado')
                   OR v_status_new NOT IN ('aberta', 'aberto', 'em andamento', 'iniciado', 'concluída', 'concluida', 'rejeitada') THEN
                    RAISE EXCEPTION 'Acesso negado: transição de status inválida para manutentor (% -> %).', OLD.status, NEW.status
                        USING ERRCODE = '42501';
                END IF;
            END IF;
        END IF;

        RETURN NEW;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_ordens_servico_rbac ON public.ordens_servico;
CREATE TRIGGER trg_guard_ordens_servico_rbac
    BEFORE INSERT OR UPDATE ON public.ordens_servico
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_guard_ordens_servico_rbac();

-- 2. Trigger de guarda para public.ordens_servico_pracas
CREATE OR REPLACE FUNCTION public.fn_guard_ordens_servico_pracas_rbac()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_role        TEXT;
    v_status_old  TEXT;
    v_status_new  TEXT;
    v_old_idx     INT;
    v_old_elem    JSONB;
    v_old_descons BOOLEAN;
    v_new_elem    JSONB;
    v_new_descons BOOLEAN;
BEGIN
    IF public.fn_is_admin() THEN
        RETURN NEW;
    END IF;

    v_role := public.fn_current_user_role();

    IF TG_OP = 'INSERT' THEN
        IF v_role NOT IN ('ouvidoria', 'fiscal', 'cidadao') THEN
            RAISE EXCEPTION 'Acesso negado: perfil sem permissão para inserir OS de praça.'
                USING ERRCODE = '42501';
        END IF;

        v_status_new := LOWER(TRIM(COALESCE(NULLIF(NEW.status, ''), 'aberta')));
        IF v_status_new NOT IN ('aberta', 'aberto', 'pendente')
           OR COALESCE(NEW.travada_pagamento, FALSE) IS TRUE
           OR COALESCE(NEW.dias_prorrogados, 0) <> 0
           OR (NEW.glosas IS NOT NULL AND NEW.glosas <> '[]'::jsonb)
           OR NEW.data_fechamento IS NOT NULL
           OR NEW.data_conclusao_auditoria IS NOT NULL THEN
            RAISE EXCEPTION 'Acesso negado: dados iniciais inválidos para abertura de OS de praça.'
                USING ERRCODE = '42501';
        END IF;

        NEW.user_id := auth.uid();
        NEW.status_auditoria := 'Pendente';
        RETURN NEW;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF v_role NOT IN ('operador', 'manutentor') THEN
            RAISE EXCEPTION 'Acesso negado: perfil sem permissão para alterar OS de praça.'
                USING ERRCODE = '42501';
        END IF;

        IF (NEW.id IS DISTINCT FROM OLD.id)
           OR (NEW.protocolo IS DISTINCT FROM OLD.protocolo)
           OR (NEW.data_abertura IS DISTINCT FROM OLD.data_abertura)
           OR (NEW.data_liberacao IS DISTINCT FROM OLD.data_liberacao)
           OR (NEW.cpf_solicitante IS DISTINCT FROM OLD.cpf_solicitante)
           OR (NEW.municipe_nome IS DISTINCT FROM OLD.municipe_nome)
           OR (NEW.telefone_fixo IS DISTINCT FROM OLD.telefone_fixo)
           OR (NEW.telefone_celular IS DISTINCT FROM OLD.telefone_celular)
           OR (NEW.user_id IS DISTINCT FROM OLD.user_id)
           OR (NEW.user_email IS DISTINCT FROM OLD.user_email)
           OR (NEW.origem_login IS DISTINCT FROM OLD.origem_login)
           OR (NEW.prioridade IS DISTINCT FROM OLD.prioridade)
           OR (NEW.praca_nome IS DISTINCT FROM OLD.praca_nome)
           OR (NEW.praca_id IS DISTINCT FROM OLD.praca_id)
           OR (NEW.problemas IS DISTINCT FROM OLD.problemas)
           OR (NEW.endereco IS DISTINCT FROM OLD.endereco)
           OR (NEW.coordenada IS DISTINCT FROM OLD.coordenada)
           OR (NEW.descricao IS DISTINCT FROM OLD.descricao)
           OR (NEW.plaqueta_inicial IS DISTINCT FROM OLD.plaqueta_inicial)
           OR (NEW.motivo_aprovacao IS DISTINCT FROM OLD.motivo_aprovacao)
           OR (NEW.glosas IS DISTINCT FROM OLD.glosas)
           OR (NEW.travada_pagamento IS DISTINCT FROM OLD.travada_pagamento)
           OR (NEW.medicao_periodo_travado IS DISTINCT FROM OLD.medicao_periodo_travado)
           OR (NEW.travada_em IS DISTINCT FROM OLD.travada_em)
           OR (NEW.travada_por IS DISTINCT FROM OLD.travada_por)
           OR (NEW.dias_prorrogados IS DISTINCT FROM OLD.dias_prorrogados)
           OR (NEW.data_conclusao_auditoria IS DISTINCT FROM OLD.data_conclusao_auditoria)
           OR (NEW.fotos_reabertura IS DISTINCT FROM OLD.fotos_reabertura) THEN
            RAISE EXCEPTION 'Acesso negado: tentativa de alteração de coluna restrita na OS de praça.'
                USING ERRCODE = '42501';
        END IF;

        IF (NEW.status_auditoria IS DISTINCT FROM OLD.status_auditoria)
           AND LOWER(TRIM(COALESCE(NEW.status_auditoria, ''))) <> 'pendente' THEN
            RAISE EXCEPTION 'Acesso negado: apenas administradores podem concluir ou alterar status de auditoria.'
                USING ERRCODE = '42501';
        END IF;

        v_status_old := LOWER(TRIM(COALESCE(OLD.status, '')));
        v_status_new := LOWER(TRIM(COALESCE(NEW.status, '')));

        IF v_role = 'operador' THEN
            IF NEW.justificativa_status IS DISTINCT FROM OLD.justificativa_status THEN
                RAISE EXCEPTION 'Acesso negado: operadores não podem alterar justificativa_status.'
                    USING ERRCODE = '42501';
            END IF;

            IF v_status_old NOT IN ('aberta', 'aberto', 'em andamento', 'iniciado')
               OR v_status_new NOT IN ('aberta', 'aberto', 'em andamento', 'iniciado', 'concluída', 'concluida') THEN
                RAISE EXCEPTION 'Acesso negado: transição de status inválida para operador em praça (% -> %).', OLD.status, NEW.status
                    USING ERRCODE = '42501';
            END IF;
        ELSIF v_role = 'manutentor' THEN
            IF NEW.status IS DISTINCT FROM OLD.status THEN
                IF v_status_old NOT IN ('aberta', 'aberto', 'em andamento', 'iniciado')
                   OR v_status_new NOT IN ('aberta', 'aberto', 'em andamento', 'iniciado', 'concluída', 'concluida', 'rejeitada') THEN
                    RAISE EXCEPTION 'Acesso negado: transição de status inválida para manutentor em praça (% -> %).', OLD.status, NEW.status
                        USING ERRCODE = '42501';
                END IF;
            END IF;
        END IF;

        -- Guarda contra remoção/reconsideração de sessões desconsideradas
        IF OLD.historico_sessoes IS NOT NULL
           AND jsonb_typeof(OLD.historico_sessoes) = 'array'
           AND (NEW.historico_sessoes IS DISTINCT FROM OLD.historico_sessoes) THEN

            IF NEW.historico_sessoes IS NULL OR jsonb_typeof(NEW.historico_sessoes) <> 'array' THEN
                IF EXISTS (
                    SELECT 1
                    FROM jsonb_array_elements(OLD.historico_sessoes) AS oe(val)
                    WHERE LOWER(COALESCE(oe.val->>'desconsiderada', oe.val->>'desconsiderado', 'false')) = 'true'
                ) THEN
                    RAISE EXCEPTION 'Acesso negado: apenas administradores podem alterar ou reconsiderar sessões desconsideradas.'
                        USING ERRCODE = '42501';
                END IF;
            ELSE
                FOR v_old_idx, v_old_elem IN
                    SELECT ord::int, val
                    FROM jsonb_array_elements(OLD.historico_sessoes) WITH ORDINALITY AS t(val, ord)
                LOOP
                    v_old_descons := (
                        LOWER(COALESCE(v_old_elem->>'desconsiderada', v_old_elem->>'desconsiderado', 'false')) = 'true'
                    );

                    IF v_old_descons THEN
                        SELECT ne.val
                        INTO v_new_elem
                        FROM jsonb_array_elements(NEW.historico_sessoes) WITH ORDINALITY AS ne(val, ord)
                        WHERE (
                            (NULLIF(v_old_elem->>'id', '') IS NOT NULL AND ne.val->>'id' = v_old_elem->>'id')
                            OR (NULLIF(v_old_elem->>'numero', '') IS NOT NULL AND ne.val->>'numero' = v_old_elem->>'numero')
                            OR (NULLIF(v_old_elem->>'inicio', '') IS NOT NULL AND ne.val->>'inicio' = v_old_elem->>'inicio')
                            OR (NULLIF(v_old_elem->>'data_inicio', '') IS NOT NULL AND ne.val->>'data_inicio' = v_old_elem->>'data_inicio')
                            OR (
                                NULLIF(v_old_elem->>'id', '') IS NULL
                                AND NULLIF(v_old_elem->>'numero', '') IS NULL
                                AND NULLIF(v_old_elem->>'inicio', '') IS NULL
                                AND NULLIF(v_old_elem->>'data_inicio', '') IS NULL
                                AND ne.ord::int = v_old_idx
                            )
                        )
                        LIMIT 1;

                        v_new_descons := (
                            v_new_elem IS NOT NULL
                            AND LOWER(COALESCE(v_new_elem->>'desconsiderada', v_new_elem->>'desconsiderado', 'false')) = 'true'
                        );

                        IF NOT v_new_descons THEN
                            RAISE EXCEPTION 'Acesso negado: apenas administradores podem reconsiderar sessões desconsideradas.'
                                USING ERRCODE = '42501';
                        END IF;
                    END IF;
                END LOOP;
            END IF;

            IF v_status_old IN ('concluída', 'concluida') THEN
                NEW.status_auditoria := 'Pendente';
            END IF;
        END IF;

        RETURN NEW;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_ordens_servico_pracas_rbac ON public.ordens_servico_pracas;
CREATE TRIGGER trg_guard_ordens_servico_pracas_rbac
    BEFORE INSERT OR UPDATE ON public.ordens_servico_pracas
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_guard_ordens_servico_pracas_rbac();

-- 3. Trigger de guarda para public.fechamentos_os
CREATE OR REPLACE FUNCTION public.fn_guard_fechamentos_os_rbac()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_role TEXT;
BEGIN
    IF public.fn_is_admin() THEN
        RETURN NEW;
    END IF;

    v_role := public.fn_current_user_role();

    IF TG_OP = 'INSERT' THEN
        IF v_role NOT IN ('operador', 'manutentor') THEN
            RAISE EXCEPTION 'Acesso negado: apenas administradores, manutentores ou operadores podem registrar fechamentos.'
                USING ERRCODE = '42501';
        END IF;

        IF COALESCE(NEW.desconsiderado, FALSE) IS TRUE THEN
            RAISE EXCEPTION 'Acesso negado: novo fechamento não pode ser inserido já desconsiderado.'
                USING ERRCODE = '42501';
        END IF;

        NEW.desconsiderado := FALSE;
        NEW.desconsiderado_em := NULL;
        NEW.desconsiderado_por := NULL;
        NEW.motivo_desconsideracao := NULL;
        RETURN NEW;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF v_role <> 'manutentor' THEN
            RAISE EXCEPTION 'Acesso negado: apenas administradores ou manutentores podem editar fechamentos.'
                USING ERRCODE = '42501';
        END IF;

        IF (NEW.id IS DISTINCT FROM OLD.id)
           OR (NEW.protocolo IS DISTINCT FROM OLD.protocolo)
           OR (NEW.os_id IS DISTINCT FROM OLD.os_id)
           OR (NEW.numero_fechamento IS DISTINCT FROM OLD.numero_fechamento)
           OR (NEW.data_fechamento IS DISTINCT FROM OLD.data_fechamento)
           OR (NEW.created_at IS DISTINCT FROM OLD.created_at) THEN
            RAISE EXCEPTION 'Acesso negado: colunas estruturais do fechamento não podem ser alteradas.'
                USING ERRCODE = '42501';
        END IF;

        IF COALESCE(OLD.desconsiderado, FALSE) IS TRUE
           AND COALESCE(NEW.desconsiderado, FALSE) IS NOT TRUE THEN
            RAISE EXCEPTION 'Acesso negado: apenas administradores podem reconsiderar um fechamento desconsiderado.'
                USING ERRCODE = '42501';
        END IF;

        RETURN NEW;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_fechamentos_os_rbac ON public.fechamentos_os;
CREATE TRIGGER trg_guard_fechamentos_os_rbac
    BEFORE INSERT OR UPDATE ON public.fechamentos_os
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_guard_fechamentos_os_rbac();

-- 4. Trigger de guarda para public.solicitacoes_prorrogacao
CREATE OR REPLACE FUNCTION public.fn_guard_solicitacoes_prorrogacao_rbac()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_role TEXT;
BEGIN
    IF public.fn_is_admin() THEN
        RETURN NEW;
    END IF;

    v_role := public.fn_current_user_role();

    IF TG_OP = 'INSERT' THEN
        IF v_role <> 'manutentor' THEN
            RAISE EXCEPTION 'Acesso negado: apenas manutentores ou administradores podem enviar solicitações.'
                USING ERRCODE = '42501';
        END IF;

        NEW.status := 'pendente';
        NEW.aprovador_nome := NULL;
        NEW.aprovador_email := NULL;
        NEW.decidido_em := NULL;
        NEW.dias_aprovados := NULL;
        NEW.observacao_gestor := NULL;
        RETURN NEW;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        RAISE EXCEPTION 'Acesso negado: apenas administradores podem decidir ou alterar solicitações.'
            USING ERRCODE = '42501';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_solicitacoes_prorrogacao_rbac ON public.solicitacoes_prorrogacao;
CREATE TRIGGER trg_guard_solicitacoes_prorrogacao_rbac
    BEFORE INSERT OR UPDATE ON public.solicitacoes_prorrogacao
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_guard_solicitacoes_prorrogacao_rbac();

NOTIFY pgrst, 'reload schema';
