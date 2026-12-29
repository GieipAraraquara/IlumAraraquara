-- ============================================================================
-- 13_seguranca_rpcs_e_hardening_funcoes.sql
-- Hardening das funções/triggers existentes (search_path, gate admin,
-- SECURITY DEFINER onde necessário) e criação das 5 RPCs seguras.
-- ============================================================================

-- ============================================================================
-- 1. Hardening de public.atualizar_posicao_plaqueta_auditada
-- ============================================================================
CREATE OR REPLACE FUNCTION public.atualizar_posicao_plaqueta_auditada(
    p_identificacao text,
    p_nova_lat numeric,
    p_nova_lng numeric,
    p_origem text,
    p_numero_os text DEFAULT NULL::text,
    p_usuario text DEFAULT 'Sistema'::text,
    p_observacao text DEFAULT NULL::text,
    p_desvio_metros numeric DEFAULT NULL::numeric,
    p_extra_payload jsonb DEFAULT NULL::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
declare
    v_old_lat numeric;
    v_old_lng numeric;
    v_desvio numeric := p_desvio_metros;
    v_obs_final text := coalesce(p_observacao, '');
    v_plaq_id text := upper(trim(p_identificacao));
    v_target_id bigint := null;
    v_hist_id uuid;
    v_del_id_text text;
begin
    if not public.fn_is_admin() then
        raise exception 'Acesso negado: apenas administradores podem atualizar posições de plaquetas.'
            using errcode = '42501';
    end if;

    begin
        -- Sinalizar na transação que esta operação é auditada estruturadamente
        perform set_config('app.audit_origem', p_origem, true);

        -- Extrair ID específico do registro se fornecido no payload
        if p_extra_payload ? 'id_registro_alvo' and (p_extra_payload->>'id_registro_alvo') is not null and (p_extra_payload->>'id_registro_alvo') <> '' then
            v_target_id := (p_extra_payload->>'id_registro_alvo')::bigint;
        end if;

        -- Buscar localização anterior
        if v_target_id is not null then
            select "Latitude", "Longitude"
            into v_old_lat, v_old_lng
            from public.localizacao_plaquetas
            where id = v_target_id
            limit 1;
        else
            select "Latitude", "Longitude"
            into v_old_lat, v_old_lng
            from public.localizacao_plaquetas
            where upper(trim(identificacao)) = v_plaq_id
            order by id desc
            limit 1;
        end if;

        -- Se não foi passado desvio explicitamente e tínhamos posição anterior válida,
        -- calculamos via fórmula haversine simplificada
        if v_desvio is null and v_old_lat is not null and v_old_lng is not null and p_nova_lat is not null and p_nova_lng is not null then
            declare
                dlat double precision := radians(p_nova_lat - v_old_lat);
                dlng double precision := radians(p_nova_lng - v_old_lng);
                a double precision;
                c double precision;
            begin
                a := sin(dlat/2)^2 + cos(radians(v_old_lat)) * cos(radians(p_nova_lat)) * sin(dlng/2)^2;
                c := 2 * atan2(sqrt(greatest(0.0, least(1.0, a))), sqrt(greatest(0.0, 1.0 - least(1.0, a))));
                v_desvio := round((6371000 * c)::numeric, 1);
            end;
        end if;

        -- Enriquecer a observação com o desvio se houver
        if v_desvio is not null and v_desvio > 0 and position('Desvio' in v_obs_final) = 0 then
            if length(v_obs_final) > 0 then
                v_obs_final := v_obs_final || ' (Desvio: ' || v_desvio || 'm)';
            else
                v_obs_final := 'Desvio calculado: ' || v_desvio || 'm';
            end if;
        end if;

        -- Atualizar a tabela mestre localizacao_plaquetas
        if v_target_id is not null then
            update public.localizacao_plaquetas
            set
                "Latitude" = p_nova_lat,
                "Longitude" = p_nova_lng,
                "Observação" = case
                    when p_extra_payload->>'limpar_obs' = 'true' then ''
                    when p_extra_payload->>'nova_obs' is not null then p_extra_payload->>'nova_obs'
                    else "Observação"
                end
            where id = v_target_id;
        else
            update public.localizacao_plaquetas
            set
                "Latitude" = p_nova_lat,
                "Longitude" = p_nova_lng,
                "Observação" = case
                    when p_extra_payload->>'limpar_obs' = 'true' then ''
                    when p_extra_payload->>'nova_obs' is not null then p_extra_payload->>'nova_obs'
                    else "Observação"
                end
            where upper(trim(identificacao)) = v_plaq_id;
        end if;

        -- Se foram passados IDs de duplicatas para remover via payload, exclui atomicamente
        if p_extra_payload ? 'ids_remover' and jsonb_typeof(p_extra_payload->'ids_remover') = 'array' then
            for v_del_id_text in select jsonb_array_elements_text(p_extra_payload->'ids_remover')
            loop
                if v_del_id_text ~ '^[0-9]+$' and (v_target_id is null or v_del_id_text::bigint <> v_target_id) then
                    delete from public.localizacao_plaquetas where id = v_del_id_text::bigint;
                end if;
            end loop;
        end if;

        -- Inserir na tabela de histórico de movimentações com contexto rico
        insert into public.historico_localizacao_plaquetas (
            identificacao,
            latitude,
            longitude,
            numero_os,
            origem,
            usuario,
            observacao,
            created_at
        )
        values (
            v_plaq_id,
            p_nova_lat,
            p_nova_lng,
            nullif(trim(p_numero_os), ''),
            p_origem,
            coalesce(nullif(trim(p_usuario), ''), 'Sistema'),
            nullif(trim(v_obs_final), ''),
            now()
        )
        returning id into v_hist_id;

        return jsonb_build_object(
            'success', true,
            'identificacao', v_plaq_id,
            'id_registro_atualizado', v_target_id,
            'historico_id', v_hist_id,
            'desvio_metros', v_desvio,
            'origem', p_origem
        );
    exception when others then
        return jsonb_build_object(
            'success', false,
            'error', SQLERRM
        );
    end;
end;
$function$;

REVOKE ALL ON FUNCTION public.atualizar_posicao_plaqueta_auditada(
    text, numeric, numeric, text, text, text, text, numeric, jsonb
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.atualizar_posicao_plaqueta_auditada(
    text, numeric, numeric, text, text, text, text, numeric, jsonb
) TO authenticated, service_role;

-- ============================================================================
-- 2. Hardening das trigger functions existentes (search_path / SECURITY DEFINER)
-- ============================================================================
ALTER FUNCTION public.fn_sync_manutencao_plaqueta_from_fechamento() SECURITY DEFINER SET search_path = public;
ALTER FUNCTION public.fn_audit_localizacao_plaquetas_safety() SET search_path = public;
ALTER FUNCTION public.fn_registrar_historico_plaqueta() SET search_path = public;
ALTER FUNCTION public.fn_bloquear_alteracao_os_travada() SET search_path = public;
ALTER FUNCTION public.fn_bloquear_alteracao_fechamento_travado() SET search_path = public;
ALTER FUNCTION public.sincronizar_nome_praca_nas_os() SET search_path = public;
ALTER FUNCTION public.fn_atualizar_espacial_praca() SET search_path = public, extensions;
ALTER FUNCTION public.fn_sync_localizacao_espacial() SET search_path = public, extensions;
ALTER FUNCTION public.update_fechamentos_os_modtime() SET search_path = public;

-- ============================================================================
-- 3. RPC: public.fn_verificar_os_proximas
-- ============================================================================
CREATE OR REPLACE FUNCTION public.fn_verificar_os_proximas(
    p_lat double precision DEFAULT NULL,
    p_lng double precision DEFAULT NULL,
    p_plaqueta text DEFAULT NULL,
    p_endereco text DEFAULT NULL,
    p_tipo text DEFAULT 'todos',
    p_praca_nome text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_tipo              TEXT := LOWER(TRIM(COALESCE(p_tipo, 'todos')));
    v_limite_30d        TIMESTAMPTZ := NOW() - INTERVAL '30 days';
    v_viarias_abertas   JSONB := '[]'::jsonb;
    v_pracas_abertas    JSONB := '[]'::jsonb;
    v_viarias_conc_30d  JSONB := '[]'::jsonb;
    v_fechamentos_30d   JSONB := '[]'::jsonb;
    v_pracas_conc_30d   JSONB := '[]'::jsonb;
    v_prots_30d         TEXT[];
BEGIN
    IF NOT public.fn_is_active_user() THEN
        RAISE EXCEPTION 'Acesso negado: usuário inativo ou não autorizado.'
            USING ERRCODE = '42501';
    END IF;

    IF v_tipo <> 'praca' THEN
        SELECT COALESCE(jsonb_agg(row_to_json(t)::jsonb), '[]'::jsonb)
        INTO v_viarias_abertas
        FROM (
            SELECT
                os.id,
                os.protocolo,
                os.status,
                os.pontos_inicial,
                os.data_abertura
            FROM public.ordens_servico os
            WHERE LOWER(TRIM(COALESCE(os.status, ''))) NOT IN (
                'concluída', 'concluida', 'concluido',
                'cancelada', 'cancelado',
                'finalizada', 'finalizado',
                'resolvida', 'resolvido',
                'rejeitada', 'rejeitado',
                'fechada', 'fechado'
            )
            ORDER BY os.data_abertura DESC NULLS LAST
        ) t;

        SELECT
            COALESCE(jsonb_agg(row_to_json(t)::jsonb), '[]'::jsonb),
            COALESCE(array_agg(t.protocolo) FILTER (WHERE t.protocolo IS NOT NULL), ARRAY[]::text[])
        INTO v_viarias_conc_30d, v_prots_30d
        FROM (
            SELECT
                os.id,
                os.protocolo,
                os.status,
                os.pontos_inicial,
                os.data_abertura,
                os.data_fechamento
            FROM public.ordens_servico os
            WHERE LOWER(TRIM(COALESCE(os.status, ''))) IN (
                'concluída', 'concluida', 'concluido',
                'finalizada', 'finalizado',
                'resolvida', 'resolvido'
            )
              AND (
                  os.data_fechamento >= v_limite_30d
                  OR (os.data_fechamento IS NULL AND os.data_abertura >= v_limite_30d)
              )
            ORDER BY os.data_fechamento DESC NULLS LAST, os.data_abertura DESC NULLS LAST
        ) t;

        IF array_length(v_prots_30d, 1) IS NOT NULL THEN
            SELECT COALESCE(jsonb_agg(row_to_json(f)::jsonb), '[]'::jsonb)
            INTO v_fechamentos_30d
            FROM (
                SELECT
                    fe.protocolo,
                    fe.fotos,
                    fe.data_fechamento,
                    fe.desconsiderado
                FROM public.fechamentos_os fe
                WHERE fe.protocolo = ANY(v_prots_30d)
                  AND COALESCE(fe.desconsiderado, FALSE) IS NOT TRUE
                ORDER BY fe.data_fechamento DESC NULLS LAST
            ) f;
        END IF;
    END IF;

    IF v_tipo <> 'viaria' THEN
        SELECT COALESCE(jsonb_agg(row_to_json(t)::jsonb), '[]'::jsonb)
        INTO v_pracas_abertas
        FROM (
            SELECT
                p.id,
                p.protocolo,
                p.status,
                p.praca_nome,
                p.endereco,
                p.coordenada,
                p.data_abertura
            FROM public.ordens_servico_pracas p
            WHERE LOWER(TRIM(COALESCE(p.status, ''))) NOT IN (
                'concluída', 'concluida', 'concluido',
                'cancelada', 'cancelado',
                'finalizada', 'finalizado',
                'resolvida', 'resolvido',
                'rejeitada', 'rejeitado',
                'fechada', 'fechado'
            )
            ORDER BY p.data_abertura DESC NULLS LAST
        ) t;

        SELECT COALESCE(jsonb_agg(row_to_json(t)::jsonb), '[]'::jsonb)
        INTO v_pracas_conc_30d
        FROM (
            SELECT
                p.id,
                p.protocolo,
                p.status,
                p.praca_nome,
                p.endereco,
                p.coordenada,
                p.data_abertura,
                p.data_fechamento
            FROM public.ordens_servico_pracas p
            WHERE LOWER(TRIM(COALESCE(p.status, ''))) IN (
                'concluída', 'concluida', 'concluido',
                'finalizada', 'finalizado',
                'resolvida', 'resolvido'
            )
              AND (
                  p.data_fechamento >= v_limite_30d
                  OR (p.data_fechamento IS NULL AND p.data_abertura >= v_limite_30d)
              )
            ORDER BY p.data_fechamento DESC NULLS LAST, p.data_abertura DESC NULLS LAST
        ) t;
    END IF;

    RETURN jsonb_build_object(
        'viarias_abertas', v_viarias_abertas,
        'pracas_abertas', v_pracas_abertas,
        'viarias_concluidas_30d', v_viarias_conc_30d,
        'fechamentos_30d', v_fechamentos_30d,
        'pracas_concluidas_30d', v_pracas_conc_30d
    );
END;
$$;

REVOKE ALL ON FUNCTION public.fn_verificar_os_proximas(
    double precision, double precision, text, text, text, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_verificar_os_proximas(
    double precision, double precision, text, text, text, text
) TO authenticated, service_role;

-- ============================================================================
-- 4. RPC: public.fn_consultar_protocolo_publico
-- ============================================================================
CREATE OR REPLACE FUNCTION public.fn_consultar_protocolo_publico(
    p_protocolo text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_prot                    TEXT;
    v_tabela_origem           TEXT := NULL;
    v_id                      BIGINT := NULL;
    v_protocolo               TEXT := NULL;
    v_status                  TEXT := NULL;
    v_tipo_os                 TEXT := NULL;
    v_data_abertura           TIMESTAMPTZ := NULL;
    v_data_fechamento         TIMESTAMPTZ := NULL;
    v_praca_nome              TEXT := NULL;
    v_endereco                TEXT := NULL;
    v_coordenada              TEXT := NULL;
    v_problemas               JSONB := NULL;
    v_pontos_inicial          JSONB := NULL;
    v_pontos_final            JSONB := NULL;
    v_plaqueta_inicial        TEXT := NULL;
    v_descricao               TEXT := NULL;
    v_motivo_aprovacao        TEXT := NULL;
    v_justificativa_status    TEXT := NULL;
    v_observacao_final        TEXT := NULL;
    v_motivo_log_cancelamento TEXT := NULL;
BEGIN
    IF NOT public.fn_is_active_user() THEN
        RAISE EXCEPTION 'Acesso negado: usuário inativo ou não autorizado.'
            USING ERRCODE = '42501';
    END IF;

    v_prot := UPPER(TRIM(REGEXP_REPLACE(COALESCE(p_protocolo, ''), '^#', '')));
    IF v_prot = '' THEN
        RETURN NULL;
    END IF;

    -- 1. Busca em ordens_servico (viária)
    SELECT
        'ordens_servico',
        os.id,
        os.protocolo,
        os.status,
        'iluminacao',
        os.data_abertura,
        CASE
            WHEN LOWER(COALESCE(os.status, '')) LIKE '%conclu%'
              OR LOWER(COALESCE(os.status, '')) LIKE '%resolv%'
              OR LOWER(COALESCE(os.status, '')) LIKE '%fechad%'
            THEN COALESCE(os.data_fechamento, f.data_fechamento)
            ELSE os.data_fechamento
        END,
        NULL::text,
        NULL::text,
        NULL::text,
        NULL::jsonb,
        os.pontos_inicial,
        f.fotos,
        NULL::text,
        os.descricao,
        os.motivo_aprovacao,
        os.justificativa_status,
        COALESCE(os.justificativa_status, f.observacoes)
    INTO
        v_tabela_origem,
        v_id,
        v_protocolo,
        v_status,
        v_tipo_os,
        v_data_abertura,
        v_data_fechamento,
        v_praca_nome,
        v_endereco,
        v_coordenada,
        v_problemas,
        v_pontos_inicial,
        v_pontos_final,
        v_plaqueta_inicial,
        v_descricao,
        v_motivo_aprovacao,
        v_justificativa_status,
        v_observacao_final
    FROM public.ordens_servico os
    LEFT JOIN LATERAL (
        SELECT fe.fotos, fe.data_fechamento, fe.observacoes
        FROM public.fechamentos_os fe
        WHERE UPPER(TRIM(fe.protocolo)) = UPPER(TRIM(os.protocolo))
          AND COALESCE(fe.desconsiderado, FALSE) = FALSE
        ORDER BY fe.numero_fechamento DESC, fe.data_fechamento DESC
        LIMIT 1
    ) f ON TRUE
    WHERE UPPER(TRIM(os.protocolo)) = v_prot
    LIMIT 1;

    -- 2. Fallback: ordens_servico_pracas
    IF v_id IS NULL THEN
        SELECT
            'ordens_servico_pracas',
            p.id,
            p.protocolo,
            p.status,
            'praca',
            p.data_abertura,
            CASE
                WHEN LOWER(COALESCE(p.status, '')) LIKE '%conclu%'
                  OR LOWER(COALESCE(p.status, '')) LIKE '%resolv%'
                  OR LOWER(COALESCE(p.status, '')) LIKE '%fechad%'
                THEN COALESCE(p.data_fechamento, f.data_fechamento)
                ELSE p.data_fechamento
            END,
            p.praca_nome,
            p.endereco,
            p.coordenada,
            p.problemas,
            NULL::jsonb,
            f.fotos,
            p.plaqueta_inicial,
            p.descricao,
            p.motivo_aprovacao,
            p.justificativa_status,
            COALESCE(p.justificativa_status, f.observacoes)
        INTO
            v_tabela_origem,
            v_id,
            v_protocolo,
            v_status,
            v_tipo_os,
            v_data_abertura,
            v_data_fechamento,
            v_praca_nome,
            v_endereco,
            v_coordenada,
            v_problemas,
            v_pontos_inicial,
            v_pontos_final,
            v_plaqueta_inicial,
            v_descricao,
            v_motivo_aprovacao,
            v_justificativa_status,
            v_observacao_final
        FROM public.ordens_servico_pracas p
        LEFT JOIN LATERAL (
            SELECT fe.fotos, fe.data_fechamento, fe.observacoes
            FROM public.fechamentos_os fe
            WHERE UPPER(TRIM(fe.protocolo)) = UPPER(TRIM(p.protocolo))
              AND COALESCE(fe.desconsiderado, FALSE) = FALSE
            ORDER BY fe.numero_fechamento DESC, fe.data_fechamento DESC
            LIMIT 1
        ) f ON TRUE
        WHERE UPPER(TRIM(p.protocolo)) = v_prot
        LIMIT 1;
    END IF;

    IF v_id IS NULL THEN
        RETURN NULL;
    END IF;

    -- 3. Motivo sanitizado de cancelamento/rejeição via logs_protocolos (se necessário)
    IF (LOWER(COALESCE(v_status, '')) LIKE '%cancel%' OR LOWER(COALESCE(v_status, '')) LIKE '%rejeit%')
       AND NULLIF(TRIM(COALESCE(v_justificativa_status, '')), '') IS NULL THEN
        SELECT COALESCE(
            NULLIF(TRIM(l.dados_novos->>'justificativa'), ''),
            NULLIF(TRIM(l.descricao), '')
        )
        INTO v_motivo_log_cancelamento
        FROM public.logs_protocolos l
        WHERE UPPER(TRIM(l.protocolo)) = v_prot
          AND l.tipo_acao IN ('CANCELAMENTO', 'ALTERACAO_STATUS', 'REJEICAO')
        ORDER BY l.created_at DESC
        LIMIT 1;
    END IF;

    RETURN jsonb_build_object(
        'tabela_origem', v_tabela_origem,
        'id', v_id,
        'protocolo', v_protocolo,
        'status', v_status,
        'tipo_os', v_tipo_os,
        'data_abertura', v_data_abertura,
        'data_fechamento', v_data_fechamento,
        'praca_nome', v_praca_nome,
        'endereco', v_endereco,
        'coordenada', v_coordenada,
        'problemas', v_problemas,
        'pontos_inicial', v_pontos_inicial,
        'pontos_final', v_pontos_final,
        'plaqueta_inicial', v_plaqueta_inicial,
        'descricao', v_descricao,
        'motivo_aprovacao', v_motivo_aprovacao,
        'justificativa_status', v_justificativa_status,
        'observacao_final', v_observacao_final,
        'motivo_log_cancelamento', v_motivo_log_cancelamento
    );
END;
$$;

REVOKE ALL ON FUNCTION public.fn_consultar_protocolo_publico(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_consultar_protocolo_publico(text) TO authenticated, service_role;

-- ============================================================================
-- 5. RPC: public.fn_calibrar_plaqueta_finalizacao
-- ============================================================================
CREATE OR REPLACE FUNCTION public.fn_calibrar_plaqueta_finalizacao(
    p_protocolo text,
    p_plaqueta text,
    p_lat double precision,
    p_lng double precision,
    p_poste_id bigint DEFAULT NULL,
    p_poste_nao_encontrado boolean DEFAULT false,
    p_conflito_plaqueta_poste boolean DEFAULT false,
    p_operador text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_prot            TEXT;
    v_plaq            TEXT;
    v_os_id           BIGINT;
    v_os_travada      BOOLEAN;
    v_count_plaq      INT;
    v_plaq_row_id     BIGINT;
    v_lat_cad         DOUBLE PRECISION;
    v_lng_cad         DOUBLE PRECISION;
    v_obs_atual       TEXT;
    v_outro_poste     BOOLEAN := FALSE;
    v_lat_calib       DOUBLE PRECISION := p_lat;
    v_lng_calib       DOUBLE PRECISION := p_lng;
    v_eh_snap         BOOLEAN := FALSE;
    v_mesmo_poste     BOOLEAN := FALSE;
    v_poste_lat       DOUBLE PRECISION;
    v_poste_lng       DOUBLE PRECISION;
    v_poste_vinc      TEXT;
    v_tem_coord_val   BOOLEAN := FALSE;
    v_dlat            DOUBLE PRECISION;
    v_dlng            DOUBLE PRECISION;
    v_a               DOUBLE PRECISION;
    v_c               DOUBLE PRECISION;
    v_dist_m          DOUBLE PRECISION := NULL;
    v_dist_round      NUMERIC := NULL;
    v_nova_obs        TEXT;
    v_obs_salvar      TEXT;
    v_obs_hist        TEXT;
    v_vinc_arr        TEXT[];
    v_operador_nome   TEXT;
BEGIN
    IF NOT public.fn_has_role('admin', 'manutentor', 'operador') THEN
        RAISE EXCEPTION 'Acesso negado: apenas administradores, manutentores ou operadores podem calibrar plaquetas na finalização.'
            USING ERRCODE = '42501';
    END IF;

    v_prot := UPPER(TRIM(REGEXP_REPLACE(COALESCE(p_protocolo, ''), '^#', '')));
    v_plaq := UPPER(TRIM(COALESCE(p_plaqueta, '')));

    IF v_prot = '' OR v_plaq = '' OR p_lat IS NULL OR p_lng IS NULL OR p_lat = 0 OR p_lng = 0 THEN
        RETURN jsonb_build_object('atualizado', false, 'motivo', 'parametros_invalidos');
    END IF;

    SELECT os.id, COALESCE(os.travada_pagamento, FALSE)
    INTO v_os_id, v_os_travada
    FROM public.ordens_servico os
    WHERE UPPER(TRIM(os.protocolo)) = v_prot
    LIMIT 1;

    IF v_os_id IS NULL THEN
        RAISE EXCEPTION 'OS % não encontrada em ordens_servico.', v_prot
            USING ERRCODE = 'P0002';
    END IF;

    IF v_os_travada IS TRUE THEN
        RAISE EXCEPTION 'BLOQUEIO_IRREVERSIVEL: A OS % está travada permanentemente para pagamento.', v_prot
            USING ERRCODE = 'P0001';
    END IF;

    -- 1. Verificar existência única em localizacao_plaquetas
    SELECT COUNT(*)
    INTO v_count_plaq
    FROM public.localizacao_plaquetas lp
    WHERE UPPER(TRIM(lp.identificacao)) = v_plaq;

    IF v_count_plaq <> 1 THEN
        RETURN jsonb_build_object('atualizado', false, 'motivo', 'duplicada_ou_inexistente');
    END IF;

    -- 2. Conflito explícito de poste com outra plaqueta
    IF COALESCE(p_conflito_plaqueta_poste, FALSE) IS TRUE THEN
        RETURN jsonb_build_object('atualizado', false, 'motivo', 'conflito_plaqueta_poste');
    END IF;

    -- 3. Verificar se a plaqueta já está vinculada a outro poste
    SELECT EXISTS (
        SELECT 1
        FROM public.postes_base_aerea pb
        WHERE pb.id_plaqueta_vinculada ILIKE '%' || v_plaq || '%'
          AND (p_poste_id IS NULL OR pb.id <> p_poste_id)
          AND EXISTS (
              SELECT 1
              FROM unnest(string_to_array(UPPER(COALESCE(pb.id_plaqueta_vinculada, '')), ',')) AS tok
              WHERE TRIM(tok) = v_plaq
          )
    ) INTO v_outro_poste;

    IF v_outro_poste THEN
        RETURN jsonb_build_object('atualizado', false, 'motivo', 'vinculada_outro_poste');
    END IF;

    -- 4. Snap para coordenadas do poste selecionado na base aérea (quando aplicável)
    IF p_poste_id IS NOT NULL AND NOT COALESCE(p_poste_nao_encontrado, FALSE) THEN
        SELECT pb.latitude, pb.longitude, pb.id_plaqueta_vinculada
        INTO v_poste_lat, v_poste_lng, v_poste_vinc
        FROM public.postes_base_aerea pb
        WHERE pb.id = p_poste_id
        LIMIT 1;

        IF FOUND THEN
            IF v_poste_lat IS NOT NULL AND v_poste_lng IS NOT NULL AND v_poste_lat <> 0 AND v_poste_lng <> 0 THEN
                v_lat_calib := v_poste_lat;
                v_lng_calib := v_poste_lng;
                v_eh_snap   := TRUE;
            END IF;

            IF v_eh_snap AND v_poste_vinc IS NOT NULL THEN
                SELECT EXISTS (
                    SELECT 1
                    FROM unnest(string_to_array(UPPER(v_poste_vinc), ',')) AS tok
                    WHERE TRIM(tok) = v_plaq
                ) INTO v_mesmo_poste;
            END IF;
        END IF;
    END IF;

    -- 5. Buscar coordenadas originais cadastradas da plaqueta e verificar desvio <= 15m
    SELECT lp.id, lp."Latitude", lp."Longitude", lp."Observação"
    INTO v_plaq_row_id, v_lat_cad, v_lng_cad, v_obs_atual
    FROM public.localizacao_plaquetas lp
    WHERE UPPER(TRIM(lp.identificacao)) = v_plaq
    LIMIT 1;

    v_tem_coord_val := (
        v_lat_cad IS NOT NULL AND v_lng_cad IS NOT NULL
        AND v_lat_cad <> 0 AND v_lng_cad <> 0
    );

    IF v_tem_coord_val THEN
        v_dlat := radians(v_lat_calib - v_lat_cad);
        v_dlng := radians(v_lng_calib - v_lng_cad);
        v_a := sin(v_dlat / 2.0)^2 + cos(radians(v_lat_cad)) * cos(radians(v_lat_calib)) * sin(v_dlng / 2.0)^2;
        v_c := 2.0 * atan2(sqrt(GREATEST(0.0, LEAST(1.0, v_a))), sqrt(GREATEST(0.0, 1.0 - LEAST(1.0, v_a))));
        v_dist_m := 6371000.0 * v_c;
        v_dist_round := ROUND(v_dist_m::numeric, 1);

        IF v_dist_m > 15 AND NOT v_mesmo_poste THEN
            RETURN jsonb_build_object(
                'atualizado', false,
                'motivo', 'desvio_acima_15m',
                'desvio_metros', v_dist_round
            );
        END IF;
    END IF;

    -- 6. Montar observação e sinalizar origem auditada
    v_nova_obs := CASE
        WHEN v_eh_snap AND p_poste_id IS NOT NULL THEN
            'Validada no Poste #' || p_poste_id || ' via Finalização OS #' || v_prot
        ELSE
            'Validada via Finalização OS #' || v_prot
    END;

    IF UPPER(COALESCE(v_obs_atual, '')) LIKE '%DUPLICAD%' THEN
        v_obs_salvar := TRIM(v_obs_atual) || ' | ' || v_nova_obs;
    ELSE
        v_obs_salvar := v_nova_obs;
    END IF;

    PERFORM set_config(
        'app.audit_origem',
        CASE WHEN v_eh_snap THEN 'SNAP_POSTE_AEREO' ELSE 'FINALIZAR_OS' END,
        true
    );

    UPDATE public.localizacao_plaquetas
    SET
        "Latitude" = v_lat_calib,
        "Longitude" = v_lng_calib,
        "Observação" = v_obs_salvar
    WHERE id = v_plaq_row_id;

    -- 7. Atualizar vínculo no poste da base aérea quando aplicável
    IF v_eh_snap AND p_poste_id IS NOT NULL AND NOT v_mesmo_poste THEN
        SELECT ARRAY(
            SELECT DISTINCT TRIM(tok)
            FROM unnest(string_to_array(UPPER(COALESCE(v_poste_vinc, '')), ',')) AS tok
            WHERE TRIM(tok) <> ''
        ) INTO v_vinc_arr;

        IF NOT (v_plaq = ANY(v_vinc_arr)) THEN
            v_vinc_arr := array_append(v_vinc_arr, v_plaq);
            UPDATE public.postes_base_aerea
            SET id_plaqueta_vinculada = array_to_string(v_vinc_arr, ', ')
            WHERE id = p_poste_id;
        END IF;
    END IF;

    -- 8. Registrar histórico da calibração
    v_obs_hist := CASE
        WHEN v_eh_snap THEN
            CASE
                WHEN v_mesmo_poste THEN
                    'Validada no Poste vinculado #' || p_poste_id || ' (desvio ajustado: ' || COALESCE(v_dist_round::text || 'm', '0m') || ') via OS #' || v_prot
                ELSE
                    'Validada no Poste #' || p_poste_id || ' (desvio original <= 15m: ' || COALESCE(v_dist_round::text || 'm', 'nova') || ') via OS #' || v_prot
            END
        ELSE
            'Validada via OS #' || v_prot || ' (desvio <= 15m: ' || COALESCE(v_dist_round::text || 'm', 'nova') || ')'
    END;

    BEGIN
        v_operador_nome := COALESCE(
            NULLIF(TRIM(p_operador), ''),
            NULLIF(TRIM(auth.jwt()->>'email'), ''),
            'Sistema'
        );
    EXCEPTION WHEN OTHERS THEN
        v_operador_nome := COALESCE(NULLIF(TRIM(p_operador), ''), 'Sistema');
    END;

    INSERT INTO public.historico_localizacao_plaquetas (
        identificacao,
        latitude,
        longitude,
        numero_os,
        origem,
        usuario,
        observacao
    )
    VALUES (
        v_plaq,
        v_lat_calib,
        v_lng_calib,
        v_prot,
        CASE WHEN v_eh_snap THEN 'SNAP_POSTE_AEREO' ELSE 'FINALIZAR_OS' END,
        v_operador_nome,
        v_obs_hist
    );

    RETURN jsonb_build_object(
        'atualizado', true,
        'motivo', 'ok',
        'desvio_metros', v_dist_round,
        'snap_poste', v_eh_snap
    );
END;
$$;

REVOKE ALL ON FUNCTION public.fn_calibrar_plaqueta_finalizacao(
    text, text, double precision, double precision, bigint, boolean, boolean, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_calibrar_plaqueta_finalizacao(
    text, text, double precision, double precision, bigint, boolean, boolean, text
) TO authenticated, service_role;

-- ============================================================================
-- 6. RPC: public.fn_limpar_descarte_plaqueta_os
-- ============================================================================
CREATE OR REPLACE FUNCTION public.fn_limpar_descarte_plaqueta_os(
    p_protocolo text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_prot    TEXT;
    v_travada BOOLEAN := FALSE;
    v_count   INT := 0;
BEGIN
    IF NOT public.fn_has_role('admin', 'manutentor') THEN
        RAISE EXCEPTION 'Acesso negado: apenas administradores ou manutentores podem limpar descarte de plaqueta.'
            USING ERRCODE = '42501';
    END IF;

    v_prot := TRIM(REGEXP_REPLACE(COALESCE(p_protocolo, ''), '^#', ''));
    IF v_prot = '' THEN
        RETURN jsonb_build_object('removidos', 0);
    END IF;

    SELECT EXISTS (
        SELECT 1
        FROM public.ordens_servico os
        WHERE (os.protocolo = UPPER(v_prot) OR os.protocolo = v_prot)
          AND COALESCE(os.travada_pagamento, FALSE) IS TRUE
        UNION ALL
        SELECT 1
        FROM public.ordens_servico_pracas p
        WHERE (p.protocolo = UPPER(v_prot) OR p.protocolo = v_prot)
          AND COALESCE(p.travada_pagamento, FALSE) IS TRUE
    ) INTO v_travada;

    IF v_travada THEN
        RAISE EXCEPTION 'BLOQUEIO_IRREVERSIVEL: A OS % está travada permanentemente para pagamento.', v_prot
            USING ERRCODE = 'P0001';
    END IF;

    DELETE FROM public.historico_localizacao_plaquetas
    WHERE (numero_os = UPPER(v_prot) OR numero_os = v_prot)
      AND origem = 'DESCARTE_OS';

    GET DIAGNOSTICS v_count = ROW_COUNT;

    RETURN jsonb_build_object('removidos', v_count);
END;
$$;

REVOKE ALL ON FUNCTION public.fn_limpar_descarte_plaqueta_os(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_limpar_descarte_plaqueta_os(text) TO authenticated, service_role;

-- ============================================================================
-- 7. RPC: public.fn_listar_identificadores_fiscais
-- ============================================================================
CREATE OR REPLACE FUNCTION public.fn_listar_identificadores_fiscais()
RETURNS TABLE(id uuid, nome text, email text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NOT public.fn_has_role('admin', 'manutentor') THEN
        RAISE EXCEPTION 'Acesso negado: apenas administradores ou manutentores podem listar identificadores de fiscais.'
            USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT p.id, p.nome, p.email
    FROM public.profiles p
    WHERE COALESCE(p.ativo, FALSE) IS TRUE
      AND LOWER(TRIM(COALESCE(p.status, ''))) NOT IN ('pendente', 'bloqueado')
      AND LOWER(COALESCE(p.role, '')) LIKE '%fiscal%'
    ORDER BY p.nome NULLS LAST, p.email NULLS LAST;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_listar_identificadores_fiscais() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_listar_identificadores_fiscais() TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
