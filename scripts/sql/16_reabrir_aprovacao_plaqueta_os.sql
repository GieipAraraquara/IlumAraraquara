-- ============================================================================
-- Migração 16: RPC public.fn_reabrir_aprovacao_plaqueta_os
-- ============================================================================
-- Permite que `admin` e `manutentor`, ao corrigirem plaqueta ou seleção de
-- poste de uma OS concluída (não travada para pagamento), limpem a deliberação
-- anterior em `historico_localizacao_plaquetas` para que o item retorne à fila
-- de aprovação do Controle-Plaquetas.html.
--
-- Regras de segurança:
-- - SECURITY DEFINER com SET search_path = public
-- - Validação explícita de papel via public.fn_has_role('admin', 'manutentor')
-- - Respeita trava irreversível de pagamento (travada_pagamento = TRUE)
-- - Não altera logs_protocolos (append-only) nem o status da OS
-- - REVOKE ALL ... FROM PUBLIC, anon; GRANT EXECUTE ... TO authenticated, service_role
-- ============================================================================

CREATE OR REPLACE FUNCTION public.fn_reabrir_aprovacao_plaqueta_os(
    p_protocolo text,
    p_plaquetas text[] DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_prot      TEXT;
    v_travada   BOOLEAN := FALSE;
    v_plaquetas TEXT[];
    v_count     INT := 0;
BEGIN
    IF NOT public.fn_has_role('admin', 'manutentor') THEN
        RAISE EXCEPTION 'Acesso negado: apenas administradores ou manutentores podem reenviar plaqueta/poste para a fila de aprovação.'
            USING ERRCODE = '42501';
    END IF;

    v_prot := TRIM(REGEXP_REPLACE(COALESCE(p_protocolo, ''), '^#', ''));
    IF v_prot = '' THEN
        RETURN jsonb_build_object('removidos', 0, 'escopo', 'vazio');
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

    IF p_plaquetas IS NOT NULL AND array_length(p_plaquetas, 1) > 0 THEN
        SELECT ARRAY(
            SELECT DISTINCT UPPER(TRIM(x))
            FROM unnest(p_plaquetas) AS x
            WHERE TRIM(COALESCE(x, '')) <> ''
        ) INTO v_plaquetas;
    END IF;

    IF v_plaquetas IS NOT NULL AND array_length(v_plaquetas, 1) > 0 THEN
        DELETE FROM public.historico_localizacao_plaquetas
        WHERE (UPPER(TRIM(numero_os)) = UPPER(v_prot))
          AND origem IN ('DESCARTE_OS', 'APROVACAO_OS', 'SNAP_POSTE_AEREO', 'CADASTRO_NOVA_PLAQUETA')
          AND (
              UPPER(TRIM(COALESCE(identificacao, ''))) = ANY(v_plaquetas)
              OR TRIM(COALESCE(identificacao, '')) = ''
          );
        GET DIAGNOSTICS v_count = ROW_COUNT;

        RETURN jsonb_build_object(
            'removidos', v_count,
            'escopo', 'plaquetas',
            'plaquetas', v_plaquetas
        );
    ELSE
        DELETE FROM public.historico_localizacao_plaquetas
        WHERE (UPPER(TRIM(numero_os)) = UPPER(v_prot))
          AND origem IN ('DESCARTE_OS', 'APROVACAO_OS', 'SNAP_POSTE_AEREO', 'CADASTRO_NOVA_PLAQUETA');
        GET DIAGNOSTICS v_count = ROW_COUNT;

        RETURN jsonb_build_object(
            'removidos', v_count,
            'escopo', 'protocolo'
        );
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_reabrir_aprovacao_plaqueta_os(text, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_reabrir_aprovacao_plaqueta_os(text, text[]) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
