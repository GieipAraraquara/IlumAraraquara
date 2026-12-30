-- ============================================================================
-- 14_testes_auditoria_seguranca_rls.sql
-- Suíte automatizada de auditoria RBAC, RLS, triggers, views e RPCs.
-- Executa inteiramente em transação isolada (BEGIN ... ROLLBACK).
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION pg_temp.set_actor(
    p_role_guc TEXT,
    p_uid      UUID DEFAULT NULL,
    p_is_anon  BOOLEAN DEFAULT FALSE
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
BEGIN
    EXECUTE 'RESET ROLE';

    IF p_role_guc = 'anon' THEN
        PERFORM set_config('request.jwt.claims', '{}', true);
        PERFORM set_config('request.jwt.claim.role', 'anon', true);
        PERFORM set_config('request.jwt.claim.sub', '', true);
        EXECUTE 'SET LOCAL ROLE anon';
    ELSIF p_role_guc = 'authenticated' THEN
        PERFORM set_config(
            'request.jwt.claims',
            jsonb_build_object(
                'sub', COALESCE(p_uid::text, ''),
                'role', 'authenticated',
                'is_anonymous', p_is_anon
            )::text,
            true
        );
        PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
        PERFORM set_config('request.jwt.claim.sub', COALESCE(p_uid::text, ''), true);
        EXECUTE 'SET LOCAL ROLE authenticated';
    ELSE
        PERFORM set_config('request.jwt.claims', '', true);
        PERFORM set_config('request.jwt.claim.role', '', true);
        PERFORM set_config('request.jwt.claim.sub', '', true);
    END IF;
END;
$$;

DO $$
DECLARE
    v_uid_admin       UUID := '11111111-1111-1111-1111-111111111101';
    v_uid_manutentor  UUID := '11111111-1111-1111-1111-111111111102';
    v_uid_operador    UUID := '11111111-1111-1111-1111-111111111103';
    v_uid_ouvidoria   UUID := '11111111-1111-1111-1111-111111111104';
    v_uid_fiscal      UUID := '11111111-1111-1111-1111-111111111105';
    v_uid_cidadao     UUID := '11111111-1111-1111-1111-111111111106';
    v_uid_bloqueado   UUID := '11111111-1111-1111-1111-111111111107';
    v_uid_anon_cid    UUID := '11111111-1111-1111-1111-111111111108';
    v_uid_signup      UUID := '11111111-1111-1111-1111-111111111109';

    v_os_aberta_id    BIGINT;
    v_os_pend_id      BIGINT;
    v_os_bloq_id      BIGINT;
    v_os_canc_id      BIGINT;
    v_os_conc_id      BIGINT;
    v_os_trav_id      BIGINT;
    v_os_ouvid_id     BIGINT;
    v_praca_aberta_id BIGINT;
    v_praca_descons_id BIGINT;
    v_fech_ativo_id   UUID;
    v_fech_descons_id UUID;
    v_fech_trav_id    UUID;
    v_sol_id          UUID;
    v_log_id          BIGINT;
    v_plaq_id         BIGINT;
    v_poste_id        BIGINT;
    v_notif_id        UUID;
    v_mat_id          BIGINT;
    v_mat_365_id      BIGINT;
    v_garantia_chk    INT;
    v_os_reinc_trav_id BIGINT;
    v_os_reinc_canc_id BIGINT;
    v_os_reinc_dir_id  BIGINT;
    v_praca_reinc_id  BIGINT;
    v_role_uid        UUID;

    v_cnt             INT;
    v_txt             TEXT;
    v_json            JSONB;
    v_blocked         BOOLEAN;
    v_passed          INT := 0;
BEGIN
    PERFORM pg_temp.set_actor('postgres');

    -- ========================================================================
    -- SEED DE FIXTURES (revertido no ROLLBACK)
    -- ========================================================================
    INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    VALUES
        (v_uid_admin,      '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'sec_admin@test.local',      'x', '{}'::jsonb, '{}'::jsonb, NOW(), NOW()),
        (v_uid_manutentor, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'sec_manutentor@test.local', 'x', '{}'::jsonb, '{}'::jsonb, NOW(), NOW()),
        (v_uid_operador,   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'sec_operador@test.local',   'x', '{}'::jsonb, '{}'::jsonb, NOW(), NOW()),
        (v_uid_ouvidoria,  '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'sec_ouvidoria@test.local',  'x', '{}'::jsonb, '{}'::jsonb, NOW(), NOW()),
        (v_uid_fiscal,     '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'sec_fiscal@test.local',     'x', '{}'::jsonb, '{}'::jsonb, NOW(), NOW()),
        (v_uid_cidadao,    '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'sec_cidadao@test.local',    'x', '{}'::jsonb, '{}'::jsonb, NOW(), NOW()),
        (v_uid_bloqueado,  '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'sec_bloqueado@test.local',  'x', '{}'::jsonb, '{}'::jsonb, NOW(), NOW()),
        (v_uid_anon_cid,   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', NULL,                        'x', '{}'::jsonb, '{}'::jsonb, NOW(), NOW())
    ON CONFLICT (id) DO NOTHING;

    DELETE FROM public.profiles WHERE id = v_uid_anon_cid;

    INSERT INTO public.profiles (id, nome, email, role, status, ativo)
    VALUES
        (v_uid_admin,      'Sec Admin',      'sec_admin@test.local',      'admin',      'ativo',    TRUE),
        (v_uid_manutentor, 'Sec Manutentor', 'sec_manutentor@test.local', 'manutentor', 'ativo',    TRUE),
        (v_uid_operador,   'Sec Operador',   'sec_operador@test.local',   'campo',      'ativo',    TRUE),
        (v_uid_ouvidoria,  'Sec Ouvidoria',  'sec_ouvidoria@test.local',  'ouvidoria',  'ativo',    TRUE),
        (v_uid_fiscal,     'Sec Fiscal',     'sec_fiscal@test.local',     'fiscal',     'ativo',    TRUE),
        (v_uid_cidadao,    'Sec Cidadao',    'sec_cidadao@test.local',    'cidadao',    'ativo',    TRUE),
        (v_uid_bloqueado,  'Sec Bloqueado',  'sec_bloqueado@test.local',  'operador',   'pendente', FALSE)
    ON CONFLICT (id) DO UPDATE SET
        nome   = EXCLUDED.nome,
        email  = EXCLUDED.email,
        role   = EXCLUDED.role,
        status = EXCLUDED.status,
        ativo  = EXCLUDED.ativo;

    INSERT INTO public.ordens_servico (
        protocolo, status, prioridade, quantidade, descricao, data_abertura,
        cpf_solicitante, municipe_nome, telefone_celular, user_id, user_email,
        pontos_inicial, status_auditoria, travada_pagamento, dias_prorrogados, glosas
    ) VALUES (
        'SEC-OS-ABERTA', 'Aberta', 'Normal', 1, 'Teste aberta', NOW() - INTERVAL '2 days',
        '123.456.789-00', 'Munícipe Sigilo', '16999990000', v_uid_ouvidoria, 'sec_ouvidoria@test.local',
        '[{"plaqueta":"SEC-PLQ-01","lat":-21.7900,"lng":-48.1700}]'::jsonb, 'Pendente', FALSE, 0, '[]'::jsonb
    ) RETURNING id INTO v_os_aberta_id;
    v_os_ouvid_id := v_os_aberta_id;

    INSERT INTO public.ordens_servico (
        protocolo, status, prioridade, quantidade, descricao, data_abertura, user_id, status_auditoria, travada_pagamento
    ) VALUES (
        'SEC-OS-PEND', 'Pendente', 'Normal', 1, 'Teste pendente', NOW(), v_uid_cidadao, 'Pendente', FALSE
    ) RETURNING id INTO v_os_pend_id;

    INSERT INTO public.ordens_servico (
        protocolo, status, prioridade, quantidade, descricao, data_abertura, user_id, status_auditoria, travada_pagamento
    ) VALUES (
        'SEC-OS-BLOQ', 'Bloqueada', 'Normal', 1, 'Teste bloqueada', NOW(), v_uid_cidadao, 'Pendente', FALSE
    ) RETURNING id INTO v_os_bloq_id;

    INSERT INTO public.ordens_servico (
        protocolo, status, prioridade, quantidade, descricao, data_abertura, user_id, status_auditoria, travada_pagamento
    ) VALUES (
        'SEC-OS-CANC', 'Cancelada', 'Normal', 1, 'Teste cancelada', NOW(), v_uid_cidadao, 'Pendente', FALSE
    ) RETURNING id INTO v_os_canc_id;

    INSERT INTO public.ordens_servico (
        protocolo, status, prioridade, quantidade, descricao, data_abertura, data_fechamento, user_id, status_auditoria, travada_pagamento
    ) VALUES (
        'SEC-OS-CONC', 'Concluída', 'Normal', 1, 'Teste concluida', NOW() - INTERVAL '3 days', NOW() - INTERVAL '1 day', v_uid_ouvidoria, 'Pendente', FALSE
    ) RETURNING id INTO v_os_conc_id;

    INSERT INTO public.ordens_servico (
        protocolo, status, prioridade, quantidade, descricao, data_abertura, data_fechamento, user_id, status_auditoria, travada_pagamento, medicao_periodo_travado
    ) VALUES (
        'SEC-OS-TRAV', 'Concluída', 'Normal', 1, 'Teste travada', NOW() - INTERVAL '10 days', NOW() - INTERVAL '5 days', v_uid_ouvidoria, 'Concluída', FALSE, NULL
    ) RETURNING id INTO v_os_trav_id;

    INSERT INTO public.ordens_servico_pracas (
        protocolo, status, prioridade, praca_nome, endereco, coordenada, descricao, data_abertura, user_id, status_auditoria, travada_pagamento, historico_sessoes
    ) VALUES (
        'P-SEC-01', 'Aberta', 'Normal', 'Praça Teste Segurança', 'Rua Teste, 100', '-21.79,-48.17', 'Teste praça', NOW(), v_uid_ouvidoria, 'Pendente', FALSE,
        '[{"numero":1,"inicio":"2026-12-01T10:00:00Z","fim":"2026-12-01T11:00:00Z","duracao_minutos":60,"desconsiderada":true}]'::jsonb
    ) RETURNING id INTO v_praca_aberta_id;
    v_praca_descons_id := v_praca_aberta_id;

    INSERT INTO public.fechamentos_os (
        protocolo, os_id, numero_fechamento, operador, data_fechamento, materiais, fotos, desconsiderado
    ) VALUES (
        'SEC-OS-CONC', v_os_conc_id::text, 1, 'Operador Teste', NOW() - INTERVAL '1 day',
        '[{"nome":"Reator Teste"}]'::jsonb, '[{"plaqueta":"SEC-PLQ-01"}]'::jsonb, FALSE
    ) RETURNING id INTO v_fech_ativo_id;

    INSERT INTO public.fechamentos_os (
        protocolo, os_id, numero_fechamento, operador, data_fechamento, materiais, fotos, desconsiderado, motivo_desconsideracao
    ) VALUES (
        'SEC-OS-CONC', v_os_conc_id::text, 2, 'Operador Teste', NOW() - INTERVAL '1 day',
        '[]'::jsonb, '[]'::jsonb, TRUE, 'Duplicado'
    ) RETURNING id INTO v_fech_descons_id;

    INSERT INTO public.fechamentos_os (
        protocolo, os_id, numero_fechamento, operador, data_fechamento, materiais, fotos, desconsiderado
    ) VALUES (
        'SEC-OS-TRAV', v_os_trav_id::text, 1, 'Operador Teste', NOW() - INTERVAL '5 days',
        '[]'::jsonb, '[]'::jsonb, FALSE
    ) RETURNING id INTO v_fech_trav_id;

    -- Agora sim trava a OS para testar a trava irreversível
    UPDATE public.ordens_servico
    SET travada_pagamento = TRUE, medicao_periodo_travado = '2026-12'
    WHERE id = v_os_trav_id;

    INSERT INTO public.localizacao_plaquetas (identificacao, "Latitude", "Longitude", ativo)
    VALUES ('SEC-PLQ-01', -21.790000, -48.170000, TRUE)
    RETURNING id INTO v_plaq_id;

    INSERT INTO public.configuracoes_sistema (id, marcas_luminaria_viaria)
    VALUES (1, ARRAY['INSIGHT'])
    ON CONFLICT (id) DO UPDATE
    SET marcas_luminaria_viaria = CASE
        WHEN 'INSIGHT' = ANY(COALESCE(public.configuracoes_sistema.marcas_luminaria_viaria, ARRAY[]::text[]))
            THEN public.configuracoes_sistema.marcas_luminaria_viaria
        ELSE array_append(COALESCE(public.configuracoes_sistema.marcas_luminaria_viaria, ARRAY[]::text[]), 'INSIGHT')
    END;

    INSERT INTO public.postes_base_aerea (latitude, longitude, id_plaqueta_vinculada)
    VALUES (-21.790010, -48.170010, '')
    RETURNING id INTO v_poste_id;

    INSERT INTO public.historico_localizacao_plaquetas (identificacao, latitude, longitude, numero_os, origem, usuario, observacao)
    VALUES ('SEC-PLQ-01', -21.79, -48.17, 'SEC-OS-CONC', 'DESCARTE_OS', 'admin', 'Descarte teste');

    INSERT INTO public.solicitacoes_prorrogacao (
        tipo, escopo, protocolos, motivo, justificativa, dias_solicitados, status, solicitante_nome, solicitante_email
    ) VALUES (
        'prorrogacao', 'individual', ARRAY['SEC-OS-ABERTA'], 'Chuva', 'Justificativa teste fixture', 3, 'pendente', 'Manutentor', 'sec_manutentor@test.local'
    ) RETURNING id INTO v_sol_id;

    INSERT INTO public.logs_protocolos (
        protocolo, tabela_origem, tipo_acao, descricao, dados_novos, usuario_nome
    ) VALUES (
        'SEC-OS-CANC', 'ordens_servico', 'CANCELAMENTO', 'Cancelada por duplicidade', '{"justificativa":"Cancelada por duplicidade teste"}'::jsonb, 'Admin'
    ) RETURNING id INTO v_log_id;

    INSERT INTO public.notificacoes (tipo, titulo, mensagem, severidade, destinatario_role, protocolo)
    VALUES ('aviso', 'Aviso Manutentor', 'Msg manutentor', 'info', 'manutentor', 'SEC-OS-ABERTA')
    RETURNING id INTO v_notif_id;

    -- ========================================================================
    -- T01: ANON bloqueado em tabelas, views e RPCs
    -- ========================================================================
    PERFORM pg_temp.set_actor('anon');

    v_blocked := FALSE;
    BEGIN
        PERFORM 1 FROM public.ordens_servico LIMIT 1;
    EXCEPTION WHEN insufficient_privilege THEN
        v_blocked := TRUE;
    END;
    IF NOT v_blocked THEN RAISE EXCEPTION 'T01.1 FALHOU: anon acessou ordens_servico'; END IF;
    v_passed := v_passed + 1;

    v_blocked := FALSE;
    BEGIN
        PERFORM 1 FROM public.vw_todas_ordens_servico LIMIT 1;
    EXCEPTION WHEN insufficient_privilege THEN
        v_blocked := TRUE;
    END;
    IF NOT v_blocked THEN RAISE EXCEPTION 'T01.2 FALHOU: anon acessou vw_todas_ordens_servico'; END IF;
    v_passed := v_passed + 1;

    v_blocked := FALSE;
    BEGIN
        PERFORM public.fn_consultar_protocolo_publico('SEC-OS-ABERTA');
    EXCEPTION WHEN insufficient_privilege THEN
        v_blocked := TRUE;
    END;
    IF NOT v_blocked THEN RAISE EXCEPTION 'T01.3 FALHOU: anon chamou fn_consultar_protocolo_publico'; END IF;
    v_passed := v_passed + 1;

    -- ========================================================================
    -- T02: Usuário bloqueado/pendente
    -- ========================================================================
    PERFORM pg_temp.set_actor('authenticated', v_uid_bloqueado, FALSE);

    IF public.fn_current_user_role() <> 'bloqueado' THEN
        RAISE EXCEPTION 'T02.1 FALHOU: esperado bloqueado, obtido %', public.fn_current_user_role();
    END IF;
    v_passed := v_passed + 1;

    SELECT COUNT(*) INTO v_cnt FROM public.ordens_servico;
    IF v_cnt <> 0 THEN RAISE EXCEPTION 'T02.2 FALHOU: usuario bloqueado enxergou % OS', v_cnt; END IF;
    v_passed := v_passed + 1;

    v_blocked := FALSE;
    BEGIN
        PERFORM public.fn_verificar_os_proximas();
    EXCEPTION WHEN insufficient_privilege THEN
        v_blocked := TRUE;
    END;
    IF NOT v_blocked THEN RAISE EXCEPTION 'T02.3 FALHOU: bloqueado chamou fn_verificar_os_proximas'; END IF;
    v_passed := v_passed + 1;

    -- ========================================================================
    -- T03: Hardening handle_new_user e profiles (bloqueia auto-escalação)
    -- ========================================================================
    -- T03.1: Verifica hardening de handle_new_user (sem confiar em raw_user_meta_data->>'role')
    -- Se o trigger em auth.users existir, testa via INSERT real; caso contrário valida o corpo e autocadastro em profiles.
    PERFORM pg_temp.set_actor('postgres');
    INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    VALUES (v_uid_signup, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'sec_signup@test.local', 'x', '{}'::jsonb, '{"role":"admin","full_name":"Tentativa Admin"}'::jsonb, NOW(), NOW());

    IF EXISTS (
        SELECT 1 FROM information_schema.triggers
        WHERE event_object_schema = 'auth' AND event_object_table = 'users'
    ) THEN
        IF NOT EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = v_uid_signup AND role = 'ouvidoria' AND status = 'pendente' AND ativo = FALSE
        ) THEN
            RAISE EXCEPTION 'T03.1 FALHOU: handle_new_user não forçou role=ouvidoria, status=pendente, ativo=false';
        END IF;
    ELSE
        -- Valida que a função handle_new_user() não lê raw_user_meta_data->>'role'
        IF pg_get_functiondef('public.handle_new_user()'::regprocedure) ILIKE '%raw_user_meta_data->>''role''%' THEN
            RAISE EXCEPTION 'T03.1 FALHOU: handle_new_user ainda lê role de raw_user_meta_data';
        END IF;
        -- Valida bloqueio de autocadastro malicioso via INSERT direto em profiles como authenticated
        PERFORM pg_temp.set_actor('authenticated', v_uid_signup, FALSE);
        v_blocked := FALSE;
        BEGIN
            INSERT INTO public.profiles (id, email, nome, role, status, ativo)
            VALUES (v_uid_signup, 'sec_signup@test.local', 'Tentativa Admin', 'admin', 'ativo', TRUE);
        EXCEPTION WHEN insufficient_privilege THEN
            v_blocked := TRUE;
        END;
        IF NOT v_blocked THEN
            RAISE EXCEPTION 'T03.1 FALHOU: autocadastro criou profile admin ativo';
        END IF;
        -- Autocadastro legítimo (ouvidoria, pendente, ativo=false) deve funcionar
        INSERT INTO public.profiles (id, email, nome, role, status, ativo)
        VALUES (v_uid_signup, 'sec_signup@test.local', 'Novo Servidor', 'ouvidoria', 'pendente', FALSE);
    END IF;
    v_passed := v_passed + 1;

    PERFORM pg_temp.set_actor('authenticated', v_uid_operador, FALSE);
    v_blocked := FALSE;
    BEGIN
        UPDATE public.profiles SET role = 'admin', status = 'ativo', ativo = TRUE WHERE id = v_uid_operador;
    EXCEPTION WHEN insufficient_privilege THEN
        v_blocked := TRUE;
    END;
    IF NOT v_blocked THEN RAISE EXCEPTION 'T03.2 FALHOU: operador alterou próprio role em profiles'; END IF;
    v_passed := v_passed + 1;

    UPDATE public.profiles SET nome = 'Operador Nome Editado' WHERE id = v_uid_operador;
    v_passed := v_passed + 1;

    -- ========================================================================
    -- T04: Cidadão anônimo (is_anonymous=true sem linha em profiles)
    -- ========================================================================
    PERFORM pg_temp.set_actor('authenticated', v_uid_anon_cid, TRUE);

    IF public.fn_current_user_role() <> 'cidadao' THEN
        RAISE EXCEPTION 'T04.1 FALHOU: esperado cidadao para is_anonymous=true, obtido %', public.fn_current_user_role();
    END IF;
    v_passed := v_passed + 1;

    INSERT INTO public.ordens_servico (protocolo, status, prioridade, quantidade, descricao, user_id)
    VALUES ('SEC-CID-01', 'Aberta', 'Normal', 1, 'Lâmpada apagada', v_uid_admin); -- tentativa de spoof user_id

    IF NOT EXISTS (
        SELECT 1 FROM public.ordens_servico
        WHERE protocolo = 'SEC-CID-01' AND user_id = v_uid_anon_cid AND status_auditoria = 'Pendente'
    ) THEN
        RAISE EXCEPTION 'T04.2 FALHOU: trigger não forçou user_id=auth.uid() ou status_auditoria=Pendente';
    END IF;
    v_passed := v_passed + 1;

    SELECT COUNT(*) INTO v_cnt FROM public.ordens_servico WHERE protocolo = 'SEC-OS-ABERTA';
    IF v_cnt <> 0 THEN RAISE EXCEPTION 'T04.3 FALHOU: cidadão enxergou OS de terceiros'; END IF;
    v_passed := v_passed + 1;

    v_blocked := FALSE;
    BEGIN
        INSERT INTO public.ordens_servico (protocolo, status, travada_pagamento)
        VALUES ('SEC-CID-BAD', 'Aberta', TRUE);
    EXCEPTION WHEN insufficient_privilege THEN
        v_blocked := TRUE;
    END;
    IF NOT v_blocked THEN RAISE EXCEPTION 'T04.4 FALHOU: cidadão inseriu OS com travada_pagamento=true'; END IF;
    v_passed := v_passed + 1;

    -- ========================================================================
    -- T05: Ouvidoria / Fiscal
    -- ========================================================================
    PERFORM pg_temp.set_actor('authenticated', v_uid_ouvidoria, FALSE);

    SELECT COUNT(*) INTO v_cnt FROM public.ordens_servico WHERE protocolo = 'SEC-OS-ABERTA';
    IF v_cnt <> 1 THEN
        RAISE EXCEPTION 'T05.1a FALHOU: ouvidoria não enxergou própria OS';
    END IF;
    IF EXISTS (SELECT 1 FROM public.ordens_servico WHERE user_id <> v_uid_ouvidoria) THEN
        RAISE EXCEPTION 'T05.1b FALHOU: ouvidoria enxergou OS de outro usuário';
    END IF;
    v_passed := v_passed + 1;

    v_blocked := FALSE;
    BEGIN
        UPDATE public.ordens_servico SET status = 'Cancelada' WHERE id = v_os_ouvid_id;
    EXCEPTION WHEN insufficient_privilege THEN
        v_blocked := TRUE;
    END;
    -- Em UPDATE sem linhas visíveis ou WITH CHECK negado, ou erro 42501 da trigger:
    IF NOT v_blocked THEN
        PERFORM pg_temp.set_actor('postgres');
        SELECT status INTO v_txt FROM public.ordens_servico WHERE id = v_os_ouvid_id;
        IF v_txt <> 'Aberta' THEN RAISE EXCEPTION 'T05.2 FALHOU: ouvidoria alterou status de OS'; END IF;
    END IF;
    v_passed := v_passed + 1;

    -- ========================================================================
    -- T06: Operador
    -- ========================================================================
    PERFORM pg_temp.set_actor('authenticated', v_uid_operador, FALSE);

    IF EXISTS (SELECT 1 FROM public.ordens_servico WHERE protocolo IN ('SEC-OS-PEND', 'SEC-OS-BLOQ', 'SEC-OS-CANC')) THEN
        RAISE EXCEPTION 'T06.1 FALHOU: operador enxergou OS Pendente/Bloqueada/Cancelada';
    END IF;
    v_passed := v_passed + 1;

    v_blocked := FALSE;
    BEGIN
        UPDATE public.ordens_servico SET glosas = '[{"valor":100}]'::jsonb WHERE id = v_os_aberta_id;
    EXCEPTION WHEN insufficient_privilege THEN
        v_blocked := TRUE;
    END;
    IF NOT v_blocked THEN RAISE EXCEPTION 'T06.2 FALHOU: operador alterou glosas'; END IF;
    v_passed := v_passed + 1;

    v_blocked := FALSE;
    BEGIN
        UPDATE public.ordens_servico SET justificativa_status = 'hack' WHERE id = v_os_aberta_id;
    EXCEPTION WHEN insufficient_privilege THEN
        v_blocked := TRUE;
    END;
    IF NOT v_blocked THEN RAISE EXCEPTION 'T06.3 FALHOU: operador alterou justificativa_status'; END IF;
    v_passed := v_passed + 1;

    -- Operador finaliza OS Aberta -> Concluída + insere fechamento com luminária INSIGHT (testa fn_sync SECURITY DEFINER)
    UPDATE public.ordens_servico
    SET status = 'Concluída', data_fechamento = NOW(), status_auditoria = 'Pendente'
    WHERE id = v_os_aberta_id;

    INSERT INTO public.fechamentos_os (
        protocolo, os_id, numero_fechamento, operador, data_fechamento, materiais, fotos
    ) VALUES (
        'SEC-OS-ABERTA', v_os_aberta_id::text, 1, 'Sec Operador', NOW(),
        '[{"nome":"INSIGHT - Luminária LED 100W"}]'::jsonb,
        '[{"plaqueta":"SEC-PLQ-01"}]'::jsonb
    );
    v_passed := v_passed + 1;

    -- Verifica que fn_sync_manutencao_plaqueta_from_fechamento atualizou localizacao_plaquetas
    PERFORM pg_temp.set_actor('postgres');
    IF NOT EXISTS (
        SELECT 1 FROM public.localizacao_plaquetas
        WHERE id = v_plaq_id AND ultima_os_manutencao = 'SEC-OS-ABERTA' AND marca_luminaria = 'INSIGHT'
    ) THEN
        RAISE EXCEPTION 'T06.4 FALHOU: trigger fn_sync_manutencao_plaqueta_from_fechamento não atualizou localizacao_plaquetas';
    END IF;
    v_passed := v_passed + 1;

    PERFORM pg_temp.set_actor('authenticated', v_uid_operador, FALSE);

    -- Operador bloqueado em UPDATE fechamentos_os
    v_blocked := FALSE;
    BEGIN
        UPDATE public.fechamentos_os SET observacoes = 'editado' WHERE id = v_fech_ativo_id;
    EXCEPTION WHEN insufficient_privilege THEN
        v_blocked := TRUE;
    END;
    IF NOT v_blocked THEN
        PERFORM pg_temp.set_actor('postgres');
        SELECT observacoes INTO v_txt FROM public.fechamentos_os WHERE id = v_fech_ativo_id;
        IF v_txt = 'editado' THEN RAISE EXCEPTION 'T06.5 FALHOU: operador editou fechamentos_os'; END IF;
        PERFORM pg_temp.set_actor('authenticated', v_uid_operador, FALSE);
    END IF;
    v_passed := v_passed + 1;

    -- Operador cria Atendimento Emergencial Direto
    INSERT INTO public.ordens_servico (protocolo, municipe_nome, data_abertura, data_fechamento, status)
    VALUES ('IP2026-9999', 'ATENDIMENTO DIRETO', NOW(), NOW(), 'Aberta');

    IF NOT EXISTS (
        SELECT 1 FROM public.ordens_servico WHERE protocolo = 'IP2026-9999' AND status = 'Concluída'
    ) THEN
        RAISE EXCEPTION 'T06.6 FALHOU: Atendimento Emergencial Direto não foi inserido como Concluída';
    END IF;
    v_passed := v_passed + 1;

    -- Operador bloqueado em atualizar_posicao_plaqueta_auditada
    v_blocked := FALSE;
    BEGIN
        PERFORM public.atualizar_posicao_plaqueta_auditada('SEC-PLQ-01', -21.7901, -48.1701, 'TESTE');
    EXCEPTION WHEN insufficient_privilege THEN
        v_blocked := TRUE;
    END;
    IF NOT v_blocked THEN RAISE EXCEPTION 'T06.7 FALHOU: operador executou atualizar_posicao_plaqueta_auditada'; END IF;
    v_passed := v_passed + 1;

    -- Operador usa fn_calibrar_plaqueta_finalizacao (>15m bloqueado, <=15m com snap ok, e outro poste bloqueado)
    v_json := public.fn_calibrar_plaqueta_finalizacao('SEC-OS-ABERTA', 'SEC-PLQ-01', -21.80000, -48.18000, NULL, TRUE, FALSE, 'Sec Operador');
    IF (v_json->>'motivo') <> 'desvio_acima_15m' THEN
        RAISE EXCEPTION 'T06.8 FALHOU: fn_calibrar_plaqueta_finalizacao > 15m retornou %', v_json;
    END IF;
    v_passed := v_passed + 1;

    v_json := public.fn_calibrar_plaqueta_finalizacao('SEC-OS-ABERTA', 'SEC-PLQ-01', -21.79001, -48.17001, v_poste_id, FALSE, FALSE, 'Sec Operador');
    IF COALESCE((v_json->>'atualizado')::boolean, FALSE) IS NOT TRUE THEN
        RAISE EXCEPTION 'T06.9 FALHOU: fn_calibrar_plaqueta_finalizacao <= 15m retornou %', v_json;
    END IF;
    v_passed := v_passed + 1;

    v_json := public.fn_calibrar_plaqueta_finalizacao('SEC-OS-ABERTA', 'SEC-PLQ-01', -21.79001, -48.17001, NULL, TRUE, FALSE, 'Sec Operador');
    IF (v_json->>'motivo') <> 'vinculada_outro_poste' THEN
        RAISE EXCEPTION 'T06.10 FALHOU: deveria detectar vinculada_outro_poste, retornou %', v_json;
    END IF;
    v_passed := v_passed + 1;

    -- ========================================================================
    -- T07: Manutentor
    -- ========================================================================
    PERFORM pg_temp.set_actor('authenticated', v_uid_manutentor, FALSE);

    IF EXISTS (SELECT 1 FROM public.ordens_servico WHERE protocolo IN ('SEC-OS-PEND', 'SEC-OS-BLOQ')) THEN
        RAISE EXCEPTION 'T07.1 FALHOU: manutentor enxergou OS Pendente/Bloqueada';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.ordens_servico WHERE protocolo = 'SEC-OS-CANC') THEN
        RAISE EXCEPTION 'T07.1b FALHOU: manutentor deveria enxergar OS Cancelada';
    END IF;
    v_passed := v_passed + 1;

    -- Manutentor edita materiais e desconsidera fechamento ativo
    UPDATE public.fechamentos_os
    SET materiais = '[{"nome":"Relé Teste"}]'::jsonb, desconsiderado = TRUE, motivo_desconsideracao = 'Teste manutentor'
    WHERE id = v_fech_ativo_id;
    v_passed := v_passed + 1;

    -- Manutentor NÃO pode reconsiderar fechamento desconsiderado
    v_blocked := FALSE;
    BEGIN
        UPDATE public.fechamentos_os SET desconsiderado = FALSE WHERE id = v_fech_descons_id;
    EXCEPTION WHEN insufficient_privilege THEN
        v_blocked := TRUE;
    END;
    IF NOT v_blocked THEN RAISE EXCEPTION 'T07.2 FALHOU: manutentor reconsiderou fechamento desconsiderado'; END IF;
    v_passed := v_passed + 1;

    -- Manutentor NÃO pode reconsiderar sessão de praça desconsiderada
    v_blocked := FALSE;
    BEGIN
        UPDATE public.ordens_servico_pracas
        SET historico_sessoes = '[{"numero":1,"inicio":"2026-12-01T10:00:00Z","fim":"2026-12-01T11:00:00Z","duracao_minutos":60,"desconsiderada":false}]'::jsonb
        WHERE id = v_praca_descons_id;
    EXCEPTION WHEN insufficient_privilege THEN
        v_blocked := TRUE;
    END;
    IF NOT v_blocked THEN RAISE EXCEPTION 'T07.3 FALHOU: manutentor reconsiderou sessão de praça desconsiderada'; END IF;
    v_passed := v_passed + 1;

    -- Manutentor cria solicitação (força pendente) mas NÃO pode aprovar (UPDATE)
    INSERT INTO public.solicitacoes_prorrogacao (
        tipo, escopo, protocolos, motivo, justificativa, dias_solicitados, status, aprovador_nome
    ) VALUES (
        'prorrogacao', 'individual', ARRAY['SEC-OS-CONC'], 'Chuva', 'Pedido teste manutentor', 2, 'aprovada', 'Forjado'
    );
    IF NOT EXISTS (
        SELECT 1 FROM public.solicitacoes_prorrogacao
        WHERE justificativa = 'Pedido teste manutentor' AND status = 'pendente' AND aprovador_nome IS NULL
    ) THEN
        RAISE EXCEPTION 'T07.4 FALHOU: trigger não sanitizou solicitacoes_prorrogacao no INSERT';
    END IF;
    v_passed := v_passed + 1;

    v_blocked := FALSE;
    BEGIN
        UPDATE public.solicitacoes_prorrogacao SET status = 'aprovada' WHERE id = v_sol_id;
    EXCEPTION WHEN insufficient_privilege THEN
        v_blocked := TRUE;
    END;
    IF NOT v_blocked THEN
        PERFORM pg_temp.set_actor('postgres');
        SELECT status INTO v_txt FROM public.solicitacoes_prorrogacao WHERE id = v_sol_id;
        IF v_txt <> 'pendente' THEN RAISE EXCEPTION 'T07.5 FALHOU: manutentor aprovou solicitação'; END IF;
        PERFORM pg_temp.set_actor('authenticated', v_uid_manutentor, FALSE);
    END IF;
    v_passed := v_passed + 1;

    v_json := public.fn_limpar_descarte_plaqueta_os('SEC-OS-CONC');
    IF COALESCE((v_json->>'removidos')::int, 0) <> 1 THEN
        RAISE EXCEPTION 'T07.6 FALHOU: fn_limpar_descarte_plaqueta_os retornou %', v_json;
    END IF;
    v_passed := v_passed + 1;

    SELECT COUNT(*) INTO v_cnt FROM public.fn_listar_identificadores_fiscais();
    IF v_cnt < 1 THEN
        RAISE EXCEPTION 'T07.7 FALHOU: fn_listar_identificadores_fiscais não retornou fiscais ativos';
    END IF;
    v_passed := v_passed + 1;

    -- T07.8: fn_reabrir_aprovacao_plaqueta_os (remove aprovação só da plaqueta alterada, respeita RBAC e trava)
    PERFORM pg_temp.set_actor('postgres');
    INSERT INTO public.historico_localizacao_plaquetas (identificacao, latitude, longitude, numero_os, origem, usuario, observacao)
    VALUES
        ('SEC-PLQ-01', -21.79, -48.17, 'SEC-OS-CONC', 'APROVACAO_OS', 'admin', 'Aprovacao teste P1'),
        ('SEC-PLQ-02', -21.79, -48.17, 'SEC-OS-CONC', 'APROVACAO_OS', 'admin', 'Aprovacao teste P2');

    PERFORM pg_temp.set_actor('authenticated', v_uid_operador, FALSE);
    v_blocked := FALSE;
    BEGIN
        PERFORM public.fn_reabrir_aprovacao_plaqueta_os('SEC-OS-CONC', ARRAY['SEC-PLQ-01']);
    EXCEPTION WHEN insufficient_privilege THEN
        v_blocked := TRUE;
    END;
    IF NOT v_blocked THEN
        RAISE EXCEPTION 'T07.8a FALHOU: operador conseguiu executar fn_reabrir_aprovacao_plaqueta_os';
    END IF;

    PERFORM pg_temp.set_actor('authenticated', v_uid_manutentor, FALSE);
    v_json := public.fn_reabrir_aprovacao_plaqueta_os('SEC-OS-CONC', ARRAY['SEC-PLQ-01']);
    IF COALESCE((v_json->>'removidos')::int, 0) <> 1 THEN
        RAISE EXCEPTION 'T07.8b FALHOU: fn_reabrir_aprovacao_plaqueta_os retornou %', v_json;
    END IF;

    PERFORM pg_temp.set_actor('postgres');
    SELECT COUNT(*) INTO v_cnt
    FROM public.historico_localizacao_plaquetas
    WHERE numero_os = 'SEC-OS-CONC' AND identificacao = 'SEC-PLQ-02' AND origem = 'APROVACAO_OS';
    IF v_cnt <> 1 THEN
        RAISE EXCEPTION 'T07.8c FALHOU: registro de outra plaqueta (SEC-PLQ-02) foi removido indevidamente';
    END IF;

    PERFORM pg_temp.set_actor('authenticated', v_uid_manutentor, FALSE);
    v_blocked := FALSE;
    BEGIN
        PERFORM public.fn_reabrir_aprovacao_plaqueta_os('SEC-OS-TRAV', ARRAY['SEC-PLQ-01']);
    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM LIKE '%BLOQUEIO_IRREVERSIVEL%' THEN
            v_blocked := TRUE;
        ELSE
            RAISE;
        END IF;
    END;
    IF NOT v_blocked THEN
        RAISE EXCEPTION 'T07.8d FALHOU: fn_reabrir_aprovacao_plaqueta_os não bloqueou OS travada';
    END IF;
    v_passed := v_passed + 1;

    -- ========================================================================
    -- T08: Admin (operações administrativas + append-only logs + trava)
    -- ========================================================================
    PERFORM pg_temp.set_actor('authenticated', v_uid_admin, FALSE);

    UPDATE public.ordens_servico SET status = 'Aberta' WHERE id = v_os_pend_id;
    UPDATE public.fechamentos_os SET desconsiderado = FALSE WHERE id = v_fech_descons_id;
    UPDATE public.ordens_servico_pracas
    SET historico_sessoes = '[{"numero":1,"inicio":"2026-12-01T10:00:00Z","fim":"2026-12-01T11:00:00Z","duracao_minutos":60,"desconsiderada":false}]'::jsonb
    WHERE id = v_praca_descons_id;
    UPDATE public.solicitacoes_prorrogacao SET status = 'aprovada', dias_aprovados = 3 WHERE id = v_sol_id;
    v_passed := v_passed + 1;

    v_json := public.atualizar_posicao_plaqueta_auditada('SEC-PLQ-01', -21.79005, -48.17005, 'ADMIN_TEST', 'SEC-OS-CONC', 'Sec Admin');
    IF COALESCE((v_json->>'success')::boolean, FALSE) IS NOT TRUE THEN
        RAISE EXCEPTION 'T08.1 FALHOU: admin falhou em atualizar_posicao_plaqueta_auditada: %', v_json;
    END IF;
    v_passed := v_passed + 1;

    -- Admin NÃO pode alterar/deletar logs_protocolos
    v_blocked := FALSE;
    BEGIN
        UPDATE public.logs_protocolos SET descricao = 'adulterado' WHERE id = v_log_id;
    EXCEPTION WHEN insufficient_privilege THEN
        v_blocked := TRUE;
    END;
    IF NOT v_blocked THEN RAISE EXCEPTION 'T08.2 FALHOU: admin alterou logs_protocolos'; END IF;
    v_passed := v_passed + 1;

    -- Admin NÃO pode alterar OS travada_pagamento = true
    v_blocked := FALSE;
    BEGIN
        UPDATE public.ordens_servico SET prioridade = 'Urgente' WHERE id = v_os_trav_id;
    EXCEPTION WHEN raise_exception THEN
        v_blocked := TRUE;
    END;
    IF NOT v_blocked THEN RAISE EXCEPTION 'T08.3 FALHOU: admin alterou OS travada_pagamento=true'; END IF;
    v_passed := v_passed + 1;

    v_blocked := FALSE;
    BEGIN
        UPDATE public.fechamentos_os SET observacoes = 'violacao' WHERE id = v_fech_trav_id;
    EXCEPTION WHEN raise_exception THEN
        v_blocked := TRUE;
    END;
    IF NOT v_blocked THEN RAISE EXCEPTION 'T08.4 FALHOU: admin alterou fechamento de OS travada'; END IF;
    v_passed := v_passed + 1;

    -- ========================================================================
    -- T09: Notificações e Push Subscriptions
    -- ========================================================================
    PERFORM pg_temp.set_actor('authenticated', v_uid_operador, FALSE);

    SELECT COUNT(*) INTO v_cnt FROM public.notificacoes WHERE id = v_notif_id;
    IF v_cnt <> 0 THEN RAISE EXCEPTION 'T09.1 FALHOU: operador leu notificação exclusiva de manutentor'; END IF;
    v_passed := v_passed + 1;

    INSERT INTO public.notificacoes (tipo, titulo, mensagem, severidade, destinatario_role, autor_user_id)
    VALUES ('alerta', 'Para Admin', 'Mensagem teste', 'info', 'admin', v_uid_operador);
    v_passed := v_passed + 1;

    INSERT INTO public.push_subscriptions (endpoint, p256dh, auth, user_id, role)
    VALUES ('https://push.test.local/ep1', 'k1', 'a1', v_uid_admin, 'admin');

    IF NOT EXISTS (
        SELECT 1 FROM public.push_subscriptions
        WHERE endpoint = 'https://push.test.local/ep1' AND user_id = v_uid_operador AND role = 'operador'
    ) THEN
        RAISE EXCEPTION 'T09.2 FALHOU: trigger de push_subscriptions não forçou user_id e role';
    END IF;
    v_passed := v_passed + 1;

    -- ========================================================================
    -- T10: RPCs sem vazamento PII e Views com security_invoker
    -- ========================================================================
    PERFORM pg_temp.set_actor('authenticated', v_uid_cidadao, FALSE);

    v_json := public.fn_consultar_protocolo_publico('SEC-OS-CANC');
    IF v_json IS NULL
       OR (v_json ? 'cpf_solicitante')
       OR (v_json ? 'telefone_celular')
       OR (v_json ? 'telefone_fixo')
       OR (v_json ? 'municipe_nome')
       OR (v_json ? 'user_email')
       OR (v_json ? 'glosas')
       OR COALESCE(v_json->>'motivo_log_cancelamento', '') = '' THEN
        RAISE EXCEPTION 'T10.1 FALHOU: fn_consultar_protocolo_publico inválida ou com PII: %', v_json;
    END IF;
    v_passed := v_passed + 1;

    v_json := public.fn_verificar_os_proximas(-21.79, -48.17, 'SEC-PLQ-01', NULL, 'todos', NULL);
    IF (v_json::text ~ 'cpf_solicitante|telefone_celular|telefone_fixo|municipe_nome|user_email') THEN
        RAISE EXCEPTION 'T10.2 FALHOU: fn_verificar_os_proximas vazou chave PII';
    END IF;
    v_passed := v_passed + 1;

    IF EXISTS (SELECT 1 FROM public.vw_todas_ordens_servico WHERE user_id <> v_uid_cidadao) THEN
        RAISE EXCEPTION 'T10.3 FALHOU: vw_todas_ordens_servico não aplicou RLS do caller';
    END IF;
    v_passed := v_passed + 1;

    -- ========================================================================
    -- T11: Garantia de materiais e RPC fn_buscar_historico_reincidencia_plaquetas
    -- ========================================================================
    PERFORM pg_temp.set_actor('postgres');

    -- T11.1: Verifica existência da coluna garantia_dias em public.materiais_contrato
    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'materiais_contrato'
          AND column_name = 'garantia_dias'
    ) THEN
        RAISE EXCEPTION 'T11.1 FALHOU: coluna garantia_dias não encontrada em public.materiais_contrato';
    END IF;
    v_passed := v_passed + 1;

    -- T11.2: Admin insere garantia_dias = NULL, 0 e 365; -1 é bloqueado por CHECK (23514)
    PERFORM pg_temp.set_actor('authenticated', v_uid_admin, FALSE);

    INSERT INTO public.materiais_contrato ("Marca", "Material/Serviço", "Unidade de Medida", valor_unitario, valor_unitario_bdi, garantia_dias)
    VALUES ('SEC-TEST', 'Relé Fotoelétrico Teste NULL', 'UN', 10.00, 12.00, NULL)
    RETURNING id INTO v_mat_id;

    INSERT INTO public.materiais_contrato ("Marca", "Material/Serviço", "Unidade de Medida", valor_unitario, valor_unitario_bdi, garantia_dias)
    VALUES ('SEC-TEST', 'Relé Fotoelétrico Teste 0', 'UN', 10.00, 12.00, 0);

    INSERT INTO public.materiais_contrato ("Marca", "Material/Serviço", "Unidade de Medida", valor_unitario, valor_unitario_bdi, garantia_dias)
    VALUES ('SEC-TEST', 'Relé Fotoelétrico Teste 365', 'UN', 10.00, 12.00, 365)
    RETURNING id INTO v_mat_365_id;
    v_passed := v_passed + 1;

    v_blocked := FALSE;
    BEGIN
        INSERT INTO public.materiais_contrato ("Marca", "Material/Serviço", "Unidade de Medida", valor_unitario, valor_unitario_bdi, garantia_dias)
        VALUES ('SEC-TEST', 'Relé Fotoelétrico Teste -1', 'UN', 10.00, 12.00, -1);
    EXCEPTION WHEN check_violation THEN
        v_blocked := TRUE;
    END;
    IF NOT v_blocked THEN
        RAISE EXCEPTION 'T11.2a FALHOU: INSERT com garantia_dias = -1 não foi bloqueado pela constraint CHECK';
    END IF;
    v_passed := v_passed + 1;

    v_blocked := FALSE;
    BEGIN
        UPDATE public.materiais_contrato SET garantia_dias = -1 WHERE id = v_mat_id;
    EXCEPTION WHEN check_violation THEN
        v_blocked := TRUE;
    END;
    IF NOT v_blocked THEN
        RAISE EXCEPTION 'T11.2b FALHOU: UPDATE com garantia_dias = -1 não foi bloqueado pela constraint CHECK';
    END IF;
    v_passed := v_passed + 1;

    -- T11.3: Manutentor lê garantia_dias mas NÃO consegue atualizar garantia_dias
    PERFORM pg_temp.set_actor('authenticated', v_uid_manutentor, FALSE);

    SELECT garantia_dias INTO v_garantia_chk
    FROM public.materiais_contrato
    WHERE id = v_mat_365_id;
    IF v_garantia_chk IS DISTINCT FROM 365 THEN
        RAISE EXCEPTION 'T11.3a FALHOU: manutentor não leu garantia_dias = 365 (obtido %)', v_garantia_chk;
    END IF;
    v_passed := v_passed + 1;

    v_blocked := FALSE;
    BEGIN
        UPDATE public.materiais_contrato SET garantia_dias = 90 WHERE id = v_mat_id;
    EXCEPTION WHEN insufficient_privilege THEN
        v_blocked := TRUE;
    END;

    PERFORM pg_temp.set_actor('postgres');
    SELECT garantia_dias INTO v_garantia_chk
    FROM public.materiais_contrato
    WHERE id = v_mat_id;
    IF v_garantia_chk IS NOT DISTINCT FROM 90 THEN
        RAISE EXCEPTION 'T11.3b FALHOU: manutentor alterou garantia_dias em public.materiais_contrato';
    END IF;
    v_passed := v_passed + 1;

    -- T11.4: Fixtures isoladas para histórico de reincidência por plaqueta (revertidas no ROLLBACK)
    INSERT INTO public.ordens_servico (
        protocolo, status, prioridade, quantidade, descricao, data_abertura, data_fechamento,
        cpf_solicitante, municipe_nome, telefone_celular, telefone_fixo, user_id, user_email,
        status_auditoria, travada_pagamento
    ) VALUES (
        'SEC-REINC-TRAV', 'Concluída', 'Normal', 1, 'OS reincidencia travada', NOW() - INTERVAL '20 days', NOW() - INTERVAL '15 days',
        '111.222.333-44', 'Munícipe Sigilo Reinc', '16988887777', '1633334444', v_uid_ouvidoria, 'sec_ouvidoria@test.local',
        'Concluída', FALSE
    ) RETURNING id INTO v_os_reinc_trav_id;

    INSERT INTO public.fechamentos_os (
        protocolo, os_id, numero_fechamento, operador, data_fechamento, materiais, fotos, desconsiderado
    ) VALUES (
        'SEC-REINC-TRAV', v_os_reinc_trav_id::text, 1, 'Operador Teste', NOW() - INTERVAL '15 days',
        '[{"nome":"SEC-REINC-MAT-ATIVO","qtd":1}]'::jsonb,
        '[{"plaqueta":"SEC-REINC-01"}]'::jsonb,
        FALSE
    );

    INSERT INTO public.fechamentos_os (
        protocolo, os_id, numero_fechamento, operador, data_fechamento, materiais, fotos, desconsiderado, motivo_desconsideracao
    ) VALUES (
        'SEC-REINC-TRAV', v_os_reinc_trav_id::text, 2, 'Operador Teste', NOW() - INTERVAL '14 days',
        '[{"nome":"SEC-REINC-MAT-DESCONS","qtd":1}]'::jsonb,
        '[{"plaqueta":"SEC-REINC-01"}]'::jsonb,
        TRUE,
        'Fechamento desconsiderado fixture reincidencia'
    );

    -- Trava pagamento após inserir os fechamentos (respeitando fn_bloquear_alteracao_fechamento_travado)
    UPDATE public.ordens_servico
    SET travada_pagamento = TRUE, medicao_periodo_travado = '2026-12'
    WHERE id = v_os_reinc_trav_id;

    INSERT INTO public.ordens_servico (
        protocolo, status, prioridade, quantidade, descricao, data_abertura, data_fechamento,
        user_id, status_auditoria, travada_pagamento
    ) VALUES (
        'SEC-REINC-CANC', 'Cancelada', 'Normal', 1, 'OS reincidencia cancelada', NOW() - INTERVAL '5 days', NOW() - INTERVAL '4 days',
        v_uid_cidadao, 'Pendente', FALSE
    ) RETURNING id INTO v_os_reinc_canc_id;

    INSERT INTO public.fechamentos_os (
        protocolo, os_id, numero_fechamento, operador, data_fechamento, materiais, fotos, desconsiderado
    ) VALUES (
        'SEC-REINC-CANC', v_os_reinc_canc_id::text, 1, 'Operador Teste', NOW() - INTERVAL '4 days',
        '[{"nome":"SEC-REINC-MAT-CANC","qtd":1}]'::jsonb,
        '[{"plaqueta":"SEC-REINC-01"}]'::jsonb,
        FALSE
    );

    INSERT INTO public.ordens_servico (
        protocolo, status, prioridade, quantidade, descricao, municipe_nome, data_abertura, data_fechamento,
        user_id, status_auditoria, travada_pagamento
    ) VALUES (
        'IP2-TESTE-IGOR', 'Concluída', 'Normal', 1, 'OS emergencial direta', 'ATENDIMENTO DIRETO', NOW() - INTERVAL '3 days', NOW() - INTERVAL '3 days',
        v_uid_operador, 'Pendente', FALSE
    ) RETURNING id INTO v_os_reinc_dir_id;

    INSERT INTO public.fechamentos_os (
        protocolo, os_id, numero_fechamento, operador, data_fechamento, materiais, fotos, desconsiderado
    ) VALUES (
        'IP2-TESTE-IGOR', v_os_reinc_dir_id::text, 1, 'Operador Teste', NOW() - INTERVAL '3 days',
        '[{"nome":"SEC-REINC-MAT-DIRETO","qtd":1}]'::jsonb,
        '[{"plaqueta":"SEC-REINC-01"}]'::jsonb,
        FALSE
    );

    INSERT INTO public.ordens_servico_pracas (
        protocolo, status, prioridade, praca_nome, endereco, coordenada, descricao,
        data_abertura, data_fechamento, user_id, status_auditoria, travada_pagamento
    ) VALUES (
        'PSEC-REINC', 'Concluída', 'Normal', 'Praça Teste Reincidência', 'Rua Teste, 200', '-21.79,-48.17', 'OS praca reincidencia',
        NOW() - INTERVAL '2 days', NOW() - INTERVAL '2 days', v_uid_ouvidoria, 'Pendente', FALSE
    ) RETURNING id INTO v_praca_reinc_id;

    INSERT INTO public.fechamentos_os (
        protocolo, os_id, numero_fechamento, operador, data_fechamento, materiais, fotos, desconsiderado
    ) VALUES (
        'PSEC-REINC', v_praca_reinc_id::text, 1, 'Operador Teste', NOW() - INTERVAL '2 days',
        '[{"nome":"SEC-REINC-MAT-PRACA","qtd":1}]'::jsonb,
        '[{"plaqueta":"SEC-REINC-01"}]'::jsonb,
        FALSE
    );

    -- T11.5: RPC bloqueada para anon, cidadao, operador, ouvidoria, fiscal e bloqueado
    PERFORM pg_temp.set_actor('anon');
    v_blocked := FALSE;
    BEGIN
        PERFORM 1 FROM public.fn_buscar_historico_reincidencia_plaquetas(ARRAY['SEC-REINC-01'], NULL);
    EXCEPTION WHEN insufficient_privilege THEN
        v_blocked := TRUE;
    END;
    IF NOT v_blocked THEN
        RAISE EXCEPTION 'T11.5a FALHOU: anon executou fn_buscar_historico_reincidencia_plaquetas';
    END IF;
    v_passed := v_passed + 1;

    FOREACH v_role_uid IN ARRAY ARRAY[v_uid_cidadao, v_uid_operador, v_uid_ouvidoria, v_uid_fiscal, v_uid_bloqueado]
    LOOP
        PERFORM pg_temp.set_actor('authenticated', v_role_uid, FALSE);
        v_blocked := FALSE;
        BEGIN
            PERFORM 1 FROM public.fn_buscar_historico_reincidencia_plaquetas(ARRAY['SEC-REINC-01'], NULL);
        EXCEPTION WHEN insufficient_privilege THEN
            v_blocked := TRUE;
        END;
        IF NOT v_blocked THEN
            RAISE EXCEPTION 'T11.5b FALHOU: uid % executou fn_buscar_historico_reincidencia_plaquetas sem permissão', v_role_uid;
        END IF;
        v_passed := v_passed + 1;
    END LOOP;

    -- T11.6: RPC funciona para admin e manutentor (case-insensitive, inclui travada_pagamento=true, exclui inválidas, zero PII)
    FOREACH v_role_uid IN ARRAY ARRAY[v_uid_admin, v_uid_manutentor]
    LOOP
        PERFORM pg_temp.set_actor('authenticated', v_role_uid, FALSE);

        SELECT
            COUNT(*),
            COALESCE(jsonb_agg(to_jsonb(r)), '[]'::jsonb)
        INTO v_cnt, v_json
        FROM public.fn_buscar_historico_reincidencia_plaquetas(ARRAY['sec-reinc-01'], NULL) AS r;

        IF v_cnt <> 1 THEN
            RAISE EXCEPTION 'T11.6a FALHOU (uid %): esperado 1 registro para sec-reinc-01, obtido % (%)', v_role_uid, v_cnt, v_json;
        END IF;
        v_passed := v_passed + 1;

        v_txt := v_json::text;
        IF (v_json->0->>'protocolo') <> 'SEC-REINC-TRAV'
           OR (v_json->0->>'plaqueta') <> 'SEC-REINC-01'
           OR v_txt NOT LIKE '%SEC-REINC-MAT-ATIVO%' THEN
            RAISE EXCEPTION 'T11.6b FALHOU (uid %): payload inesperado: %', v_role_uid, v_txt;
        END IF;
        v_passed := v_passed + 1;

        IF v_txt ~ 'SEC-REINC-MAT-DESCONS|SEC-REINC-CANC|SEC-REINC-MAT-CANC|IP2-TESTE-IGOR|SEC-REINC-MAT-DIRETO|PSEC-REINC|SEC-REINC-MAT-PRACA' THEN
            RAISE EXCEPTION 'T11.6c FALHOU (uid %): RPC retornou registro que deveria ser excluído: %', v_role_uid, v_txt;
        END IF;
        v_passed := v_passed + 1;

        IF v_txt ~ 'cpf_solicitante|telefone_celular|telefone_fixo|municipe_nome|user_email|fotos' THEN
            RAISE EXCEPTION 'T11.6d FALHOU (uid %): RPC vazou chave PII ou fotos: %', v_role_uid, v_txt;
        END IF;
        v_passed := v_passed + 1;

        SELECT COUNT(*) INTO v_cnt
        FROM public.fn_buscar_historico_reincidencia_plaquetas(ARRAY['sec-reinc-01'], NOW() + INTERVAL '1 day');
        IF v_cnt <> 0 THEN
            RAISE EXCEPTION 'T11.6e FALHOU (uid %): p_data_corte futuro retornou % registros', v_role_uid, v_cnt;
        END IF;
        v_passed := v_passed + 1;

        SELECT COUNT(*) INTO v_cnt
        FROM public.fn_buscar_historico_reincidencia_plaquetas(ARRAY[]::text[], NULL);
        IF v_cnt <> 0 THEN
            RAISE EXCEPTION 'T11.6f FALHOU (uid %): array vazio retornou % registros', v_role_uid, v_cnt;
        END IF;
        v_passed := v_passed + 1;

        SELECT COUNT(*) INTO v_cnt
        FROM public.fn_buscar_historico_reincidencia_plaquetas(NULL, NULL);
        IF v_cnt <> 0 THEN
            RAISE EXCEPTION 'T11.6g FALHOU (uid %): p_plaquetas NULL retornou % registros', v_role_uid, v_cnt;
        END IF;
        v_passed := v_passed + 1;
    END LOOP;

    PERFORM pg_temp.set_actor('postgres');
    RAISE NOTICE 'SUITE_SEGURANCA_RLS_OK: % testes aprovados!', v_passed;
END $$;

ROLLBACK;
