-- ============================================================================
-- 11_seguranca_rls_todas_tabelas_e_views.sql
-- Habilita RLS, remove políticas legadas/permissivas, revoga acesso de anon,
-- aplica políticas RBAC nas 17 tabelas restantes de domínio e converte as
-- views para security_invoker = true.
-- ============================================================================

-- 1. Habilitar RLS, limpar políticas antigas e redefinir privilégios básicos
DO $$
DECLARE
    v_tabelas TEXT[] := ARRAY[
        'configuracoes_sistema',
        'cpfl_luminarias',
        'fechamentos_os',
        'historico_localizacao_plaquetas',
        'localizacao_plaquetas',
        'localizacao_pracas',
        'logs_protocolos',
        'materiais_contrato',
        'medicao_configuracoes_tr',
        'notificacoes',
        'notificacoes_leituras',
        'ordens_servico',
        'ordens_servico_pracas',
        'perimetros_bloqueados',
        'postes_base_aerea',
        'push_subscriptions',
        'solicitacoes_prorrogacao'
    ];
    v_tab TEXT;
    r     RECORD;
BEGIN
    FOREACH v_tab IN ARRAY v_tabelas
    LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_tab);

        FOR r IN
            SELECT policyname
            FROM pg_policies
            WHERE schemaname = 'public' AND tablename = v_tab
        LOOP
            EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', r.policyname, v_tab);
        END LOOP;

        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon', v_tab);

        IF v_tab = 'logs_protocolos' THEN
            EXECUTE format('GRANT SELECT, INSERT ON TABLE public.%I TO authenticated', v_tab);
            EXECUTE format('REVOKE UPDATE, DELETE ON TABLE public.%I FROM authenticated', v_tab);
        ELSIF v_tab = 'historico_localizacao_plaquetas' THEN
            EXECUTE format('GRANT SELECT, INSERT, DELETE ON TABLE public.%I TO authenticated', v_tab);
            EXECUTE format('REVOKE UPDATE ON TABLE public.%I FROM authenticated', v_tab);
        ELSE
            EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO authenticated', v_tab);
        END IF;

        EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', v_tab);
    END LOOP;
END $$;

-- Garantir uso de sequences do schema public apenas para authenticated e service_role
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN
        SELECT sequence_name
        FROM information_schema.sequences
        WHERE sequence_schema = 'public'
    LOOP
        EXECUTE format('REVOKE ALL ON SEQUENCE public.%I FROM PUBLIC, anon', r.sequence_name);
        EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE public.%I TO authenticated, service_role', r.sequence_name);
    END LOOP;
END $$;

-- ============================================================================
-- 2. Policies RBAC por tabela
-- ============================================================================

-- 2.1 ordens_servico
CREATE POLICY "ordens_servico_select_rbac"
    ON public.ordens_servico
    FOR SELECT
    TO authenticated
    USING (
        (SELECT public.fn_is_admin())
        OR (
            (SELECT public.fn_current_user_role()) = 'manutentor'
            AND LOWER(COALESCE(status, '')) NOT IN ('pendente', 'bloqueada')
        )
        OR (
            (SELECT public.fn_current_user_role()) = 'operador'
            AND LOWER(COALESCE(status, '')) NOT IN ('pendente', 'bloqueada', 'cancelada')
        )
        OR (
            (SELECT public.fn_has_role('ouvidoria', 'fiscal', 'cidadao'))
            AND user_id = (SELECT auth.uid())
        )
    );

CREATE POLICY "ordens_servico_insert_rbac"
    ON public.ordens_servico
    FOR INSERT
    TO authenticated
    WITH CHECK ((SELECT public.fn_is_active_user()));

CREATE POLICY "ordens_servico_update_rbac"
    ON public.ordens_servico
    FOR UPDATE
    TO authenticated
    USING (
        (SELECT public.fn_is_admin())
        OR (
            (SELECT public.fn_current_user_role()) = 'manutentor'
            AND COALESCE(travada_pagamento, FALSE) = FALSE
            AND LOWER(COALESCE(status, '')) NOT IN ('pendente', 'bloqueada')
        )
        OR (
            (SELECT public.fn_current_user_role()) = 'operador'
            AND COALESCE(travada_pagamento, FALSE) = FALSE
            AND LOWER(COALESCE(status, '')) IN ('aberta', 'aberto', 'em andamento', 'iniciado')
        )
    )
    WITH CHECK (
        (SELECT public.fn_is_admin())
        OR (
            (SELECT public.fn_current_user_role()) = 'manutentor'
            AND COALESCE(travada_pagamento, FALSE) = FALSE
            AND LOWER(COALESCE(status, '')) NOT IN ('pendente', 'bloqueada')
        )
        OR (
            (SELECT public.fn_current_user_role()) = 'operador'
            AND COALESCE(travada_pagamento, FALSE) = FALSE
            AND LOWER(COALESCE(status, '')) IN ('aberta', 'aberto', 'em andamento', 'iniciado', 'concluída', 'concluida')
        )
    );

CREATE POLICY "ordens_servico_delete_admin"
    ON public.ordens_servico
    FOR DELETE
    TO authenticated
    USING ((SELECT public.fn_is_admin()));

-- 2.2 ordens_servico_pracas
CREATE POLICY "ordens_servico_pracas_select_rbac"
    ON public.ordens_servico_pracas
    FOR SELECT
    TO authenticated
    USING (
        (SELECT public.fn_is_admin())
        OR (
            (SELECT public.fn_current_user_role()) = 'manutentor'
            AND LOWER(COALESCE(status, '')) NOT IN ('pendente', 'bloqueada')
        )
        OR (
            (SELECT public.fn_current_user_role()) = 'operador'
            AND LOWER(COALESCE(status, '')) NOT IN ('pendente', 'bloqueada', 'cancelada')
        )
        OR (
            (SELECT public.fn_has_role('ouvidoria', 'fiscal', 'cidadao'))
            AND user_id = (SELECT auth.uid())
        )
    );

CREATE POLICY "ordens_servico_pracas_insert_rbac"
    ON public.ordens_servico_pracas
    FOR INSERT
    TO authenticated
    WITH CHECK ((SELECT public.fn_has_role('admin', 'ouvidoria', 'fiscal', 'cidadao')));

CREATE POLICY "ordens_servico_pracas_update_rbac"
    ON public.ordens_servico_pracas
    FOR UPDATE
    TO authenticated
    USING (
        (SELECT public.fn_is_admin())
        OR (
            (SELECT public.fn_current_user_role()) = 'manutentor'
            AND COALESCE(travada_pagamento, FALSE) = FALSE
            AND LOWER(COALESCE(status, '')) NOT IN ('pendente', 'bloqueada')
        )
        OR (
            (SELECT public.fn_current_user_role()) = 'operador'
            AND COALESCE(travada_pagamento, FALSE) = FALSE
            AND LOWER(COALESCE(status, '')) IN ('aberta', 'aberto', 'em andamento', 'iniciado')
        )
    )
    WITH CHECK (
        (SELECT public.fn_is_admin())
        OR (
            (SELECT public.fn_current_user_role()) = 'manutentor'
            AND COALESCE(travada_pagamento, FALSE) = FALSE
            AND LOWER(COALESCE(status, '')) NOT IN ('pendente', 'bloqueada')
        )
        OR (
            (SELECT public.fn_current_user_role()) = 'operador'
            AND COALESCE(travada_pagamento, FALSE) = FALSE
            AND LOWER(COALESCE(status, '')) IN ('aberta', 'aberto', 'em andamento', 'iniciado', 'concluída', 'concluida')
        )
    );

CREATE POLICY "ordens_servico_pracas_delete_admin"
    ON public.ordens_servico_pracas
    FOR DELETE
    TO authenticated
    USING ((SELECT public.fn_is_admin()));

-- 2.3 fechamentos_os
CREATE POLICY "fechamentos_os_select_rbac"
    ON public.fechamentos_os
    FOR SELECT
    TO authenticated
    USING ((SELECT public.fn_has_role('admin', 'manutentor', 'operador')));

CREATE POLICY "fechamentos_os_insert_rbac"
    ON public.fechamentos_os
    FOR INSERT
    TO authenticated
    WITH CHECK ((SELECT public.fn_has_role('admin', 'manutentor', 'operador')));

CREATE POLICY "fechamentos_os_update_rbac"
    ON public.fechamentos_os
    FOR UPDATE
    TO authenticated
    USING ((SELECT public.fn_has_role('admin', 'manutentor')))
    WITH CHECK ((SELECT public.fn_has_role('admin', 'manutentor')));

CREATE POLICY "fechamentos_os_delete_admin"
    ON public.fechamentos_os
    FOR DELETE
    TO authenticated
    USING ((SELECT public.fn_is_admin()));

-- 2.4 solicitacoes_prorrogacao
CREATE POLICY "solicitacoes_prorrogacao_select_rbac"
    ON public.solicitacoes_prorrogacao
    FOR SELECT
    TO authenticated
    USING ((SELECT public.fn_has_role('admin', 'manutentor')));

CREATE POLICY "solicitacoes_prorrogacao_insert_rbac"
    ON public.solicitacoes_prorrogacao
    FOR INSERT
    TO authenticated
    WITH CHECK ((SELECT public.fn_has_role('admin', 'manutentor')));

CREATE POLICY "solicitacoes_prorrogacao_update_admin"
    ON public.solicitacoes_prorrogacao
    FOR UPDATE
    TO authenticated
    USING ((SELECT public.fn_is_admin()))
    WITH CHECK ((SELECT public.fn_is_admin()));

CREATE POLICY "solicitacoes_prorrogacao_delete_admin"
    ON public.solicitacoes_prorrogacao
    FOR DELETE
    TO authenticated
    USING ((SELECT public.fn_is_admin()));

-- 2.5 logs_protocolos (append-only: sem UPDATE/DELETE)
CREATE POLICY "logs_protocolos_select_rbac"
    ON public.logs_protocolos
    FOR SELECT
    TO authenticated
    USING ((SELECT public.fn_has_role('admin', 'manutentor')));

CREATE POLICY "logs_protocolos_insert_rbac"
    ON public.logs_protocolos
    FOR INSERT
    TO authenticated
    WITH CHECK ((SELECT public.fn_has_role('admin', 'manutentor', 'operador', 'ouvidoria', 'fiscal', 'cidadao')));

-- 2.6 configuracoes_sistema
CREATE POLICY "configuracoes_sistema_select_ativos"
    ON public.configuracoes_sistema
    FOR SELECT
    TO authenticated
    USING ((SELECT public.fn_is_active_user()));

CREATE POLICY "configuracoes_sistema_insert_admin"
    ON public.configuracoes_sistema
    FOR INSERT
    TO authenticated
    WITH CHECK ((SELECT public.fn_is_admin()));

CREATE POLICY "configuracoes_sistema_update_admin"
    ON public.configuracoes_sistema
    FOR UPDATE
    TO authenticated
    USING ((SELECT public.fn_is_admin()))
    WITH CHECK ((SELECT public.fn_is_admin()));

CREATE POLICY "configuracoes_sistema_delete_admin"
    ON public.configuracoes_sistema
    FOR DELETE
    TO authenticated
    USING ((SELECT public.fn_is_admin()));

-- 2.7 perimetros_bloqueados
CREATE POLICY "perimetros_bloqueados_select_ativos"
    ON public.perimetros_bloqueados
    FOR SELECT
    TO authenticated
    USING ((SELECT public.fn_is_active_user()));

CREATE POLICY "perimetros_bloqueados_insert_admin"
    ON public.perimetros_bloqueados
    FOR INSERT
    TO authenticated
    WITH CHECK ((SELECT public.fn_is_admin()));

CREATE POLICY "perimetros_bloqueados_update_admin"
    ON public.perimetros_bloqueados
    FOR UPDATE
    TO authenticated
    USING ((SELECT public.fn_is_admin()))
    WITH CHECK ((SELECT public.fn_is_admin()));

CREATE POLICY "perimetros_bloqueados_delete_admin"
    ON public.perimetros_bloqueados
    FOR DELETE
    TO authenticated
    USING ((SELECT public.fn_is_admin()));

-- 2.8 localizacao_pracas
CREATE POLICY "localizacao_pracas_select_ativos"
    ON public.localizacao_pracas
    FOR SELECT
    TO authenticated
    USING ((SELECT public.fn_is_active_user()));

CREATE POLICY "localizacao_pracas_insert_admin"
    ON public.localizacao_pracas
    FOR INSERT
    TO authenticated
    WITH CHECK ((SELECT public.fn_is_admin()));

CREATE POLICY "localizacao_pracas_update_admin"
    ON public.localizacao_pracas
    FOR UPDATE
    TO authenticated
    USING ((SELECT public.fn_is_admin()))
    WITH CHECK ((SELECT public.fn_is_admin()));

CREATE POLICY "localizacao_pracas_delete_admin"
    ON public.localizacao_pracas
    FOR DELETE
    TO authenticated
    USING ((SELECT public.fn_is_admin()));

-- 2.9 localizacao_plaquetas
CREATE POLICY "localizacao_plaquetas_select_ativos"
    ON public.localizacao_plaquetas
    FOR SELECT
    TO authenticated
    USING ((SELECT public.fn_is_active_user()));

CREATE POLICY "localizacao_plaquetas_insert_admin"
    ON public.localizacao_plaquetas
    FOR INSERT
    TO authenticated
    WITH CHECK ((SELECT public.fn_is_admin()));

CREATE POLICY "localizacao_plaquetas_update_admin"
    ON public.localizacao_plaquetas
    FOR UPDATE
    TO authenticated
    USING ((SELECT public.fn_is_admin()))
    WITH CHECK ((SELECT public.fn_is_admin()));

CREATE POLICY "localizacao_plaquetas_delete_admin"
    ON public.localizacao_plaquetas
    FOR DELETE
    TO authenticated
    USING ((SELECT public.fn_is_admin()));

-- 2.10 materiais_contrato
CREATE POLICY "materiais_contrato_select_rbac"
    ON public.materiais_contrato
    FOR SELECT
    TO authenticated
    USING ((SELECT public.fn_has_role('admin', 'manutentor', 'operador')));

CREATE POLICY "materiais_contrato_insert_admin"
    ON public.materiais_contrato
    FOR INSERT
    TO authenticated
    WITH CHECK ((SELECT public.fn_is_admin()));

CREATE POLICY "materiais_contrato_update_admin"
    ON public.materiais_contrato
    FOR UPDATE
    TO authenticated
    USING ((SELECT public.fn_is_admin()))
    WITH CHECK ((SELECT public.fn_is_admin()));

CREATE POLICY "materiais_contrato_delete_admin"
    ON public.materiais_contrato
    FOR DELETE
    TO authenticated
    USING ((SELECT public.fn_is_admin()));

-- 2.11 postes_base_aerea
CREATE POLICY "postes_base_aerea_select_rbac"
    ON public.postes_base_aerea
    FOR SELECT
    TO authenticated
    USING ((SELECT public.fn_has_role('admin', 'manutentor', 'operador')));

CREATE POLICY "postes_base_aerea_insert_admin"
    ON public.postes_base_aerea
    FOR INSERT
    TO authenticated
    WITH CHECK ((SELECT public.fn_is_admin()));

CREATE POLICY "postes_base_aerea_update_admin"
    ON public.postes_base_aerea
    FOR UPDATE
    TO authenticated
    USING ((SELECT public.fn_is_admin()))
    WITH CHECK ((SELECT public.fn_is_admin()));

CREATE POLICY "postes_base_aerea_delete_admin"
    ON public.postes_base_aerea
    FOR DELETE
    TO authenticated
    USING ((SELECT public.fn_is_admin()));

-- 2.12 medicao_configuracoes_tr
CREATE POLICY "medicao_configuracoes_tr_select_rbac"
    ON public.medicao_configuracoes_tr
    FOR SELECT
    TO authenticated
    USING ((SELECT public.fn_has_role('admin', 'manutentor')));

CREATE POLICY "medicao_configuracoes_tr_insert_admin"
    ON public.medicao_configuracoes_tr
    FOR INSERT
    TO authenticated
    WITH CHECK ((SELECT public.fn_is_admin()));

CREATE POLICY "medicao_configuracoes_tr_update_admin"
    ON public.medicao_configuracoes_tr
    FOR UPDATE
    TO authenticated
    USING ((SELECT public.fn_is_admin()))
    WITH CHECK ((SELECT public.fn_is_admin()));

CREATE POLICY "medicao_configuracoes_tr_delete_admin"
    ON public.medicao_configuracoes_tr
    FOR DELETE
    TO authenticated
    USING ((SELECT public.fn_is_admin()));

-- 2.13 cpfl_luminarias
CREATE POLICY "cpfl_luminarias_select_rbac"
    ON public.cpfl_luminarias
    FOR SELECT
    TO authenticated
    USING ((SELECT public.fn_has_role('admin', 'manutentor')));

CREATE POLICY "cpfl_luminarias_insert_admin"
    ON public.cpfl_luminarias
    FOR INSERT
    TO authenticated
    WITH CHECK ((SELECT public.fn_is_admin()));

CREATE POLICY "cpfl_luminarias_update_admin"
    ON public.cpfl_luminarias
    FOR UPDATE
    TO authenticated
    USING ((SELECT public.fn_is_admin()))
    WITH CHECK ((SELECT public.fn_is_admin()));

CREATE POLICY "cpfl_luminarias_delete_admin"
    ON public.cpfl_luminarias
    FOR DELETE
    TO authenticated
    USING ((SELECT public.fn_is_admin()));

-- 2.14 historico_localizacao_plaquetas (sem UPDATE)
CREATE POLICY "historico_localizacao_plaquetas_select_rbac"
    ON public.historico_localizacao_plaquetas
    FOR SELECT
    TO authenticated
    USING ((SELECT public.fn_has_role('admin', 'manutentor')));

CREATE POLICY "historico_localizacao_plaquetas_insert_admin"
    ON public.historico_localizacao_plaquetas
    FOR INSERT
    TO authenticated
    WITH CHECK ((SELECT public.fn_is_admin()));

CREATE POLICY "historico_localizacao_plaquetas_delete_admin"
    ON public.historico_localizacao_plaquetas
    FOR DELETE
    TO authenticated
    USING ((SELECT public.fn_is_admin()));

-- 2.15 notificacoes
CREATE POLICY "notificacoes_select_rbac"
    ON public.notificacoes
    FOR SELECT
    TO authenticated
    USING (
        (SELECT public.fn_is_active_user())
        AND (
            destinatario_user_id = (SELECT auth.uid())
            OR LOWER(COALESCE(destinatario_role, '')) = 'todos'
            OR LOWER(COALESCE(destinatario_role, '')) = (SELECT public.fn_current_user_role())
            OR (
                (SELECT public.fn_is_admin())
                AND LOWER(COALESCE(destinatario_role, '')) IN ('admin', 'gestor')
            )
        )
    );

CREATE POLICY "notificacoes_insert_rbac"
    ON public.notificacoes
    FOR INSERT
    TO authenticated
    WITH CHECK (
        (SELECT public.fn_is_admin())
        OR (
            (SELECT public.fn_is_active_user())
            AND LOWER(COALESCE(destinatario_role, '')) = 'admin'
            AND destinatario_user_id IS NULL
            AND (autor_user_id IS NULL OR autor_user_id = (SELECT auth.uid()))
        )
    );

CREATE POLICY "notificacoes_update_admin"
    ON public.notificacoes
    FOR UPDATE
    TO authenticated
    USING ((SELECT public.fn_is_admin()))
    WITH CHECK ((SELECT public.fn_is_admin()));

CREATE POLICY "notificacoes_delete_admin"
    ON public.notificacoes
    FOR DELETE
    TO authenticated
    USING ((SELECT public.fn_is_admin()));

-- 2.16 notificacoes_leituras
CREATE POLICY "notificacoes_leituras_select_propria"
    ON public.notificacoes_leituras
    FOR SELECT
    TO authenticated
    USING ((SELECT public.fn_is_active_user()) AND (SELECT auth.uid()) = user_id);

CREATE POLICY "notificacoes_leituras_insert_propria"
    ON public.notificacoes_leituras
    FOR INSERT
    TO authenticated
    WITH CHECK ((SELECT public.fn_is_active_user()) AND (SELECT auth.uid()) = user_id);

CREATE POLICY "notificacoes_leituras_update_propria"
    ON public.notificacoes_leituras
    FOR UPDATE
    TO authenticated
    USING ((SELECT public.fn_is_active_user()) AND (SELECT auth.uid()) = user_id)
    WITH CHECK ((SELECT public.fn_is_active_user()) AND (SELECT auth.uid()) = user_id);

CREATE POLICY "notificacoes_leituras_delete_propria"
    ON public.notificacoes_leituras
    FOR DELETE
    TO authenticated
    USING ((SELECT public.fn_is_active_user()) AND (SELECT auth.uid()) = user_id);

-- 2.17 push_subscriptions + trigger de guarda
CREATE POLICY "push_subscriptions_select_rbac"
    ON public.push_subscriptions
    FOR SELECT
    TO authenticated
    USING (
        (SELECT public.fn_is_admin())
        OR ((SELECT public.fn_is_active_user()) AND (SELECT auth.uid()) = user_id)
    );

CREATE POLICY "push_subscriptions_insert_propria"
    ON public.push_subscriptions
    FOR INSERT
    TO authenticated
    WITH CHECK ((SELECT public.fn_is_active_user()) AND (SELECT auth.uid()) = user_id);

CREATE POLICY "push_subscriptions_update_propria"
    ON public.push_subscriptions
    FOR UPDATE
    TO authenticated
    USING ((SELECT public.fn_is_active_user()) AND (SELECT auth.uid()) = user_id)
    WITH CHECK ((SELECT public.fn_is_active_user()) AND (SELECT auth.uid()) = user_id);

CREATE POLICY "push_subscriptions_delete_propria"
    ON public.push_subscriptions
    FOR DELETE
    TO authenticated
    USING ((SELECT public.fn_is_active_user()) AND (SELECT auth.uid()) = user_id);

CREATE OR REPLACE FUNCTION public.fn_guard_push_subscriptions_rbac()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF public.fn_is_admin() THEN
        RETURN NEW;
    END IF;

    NEW.user_id := auth.uid();
    NEW.role    := public.fn_current_user_role();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_push_subscriptions_rbac ON public.push_subscriptions;
CREATE TRIGGER trg_guard_push_subscriptions_rbac
    BEFORE INSERT OR UPDATE ON public.push_subscriptions
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_guard_push_subscriptions_rbac();

-- ============================================================================
-- 3. Views com security_invoker = true
-- ============================================================================

ALTER VIEW public.vw_todas_ordens_servico SET (security_invoker = true);
ALTER VIEW public.vw_auditoria_chamados SET (security_invoker = true);

REVOKE ALL ON public.vw_todas_ordens_servico, public.vw_auditoria_chamados FROM PUBLIC, anon;
GRANT SELECT ON public.vw_todas_ordens_servico, public.vw_auditoria_chamados TO authenticated;
GRANT SELECT ON public.vw_todas_ordens_servico, public.vw_auditoria_chamados TO service_role;

NOTIFY pgrst, 'reload schema';
