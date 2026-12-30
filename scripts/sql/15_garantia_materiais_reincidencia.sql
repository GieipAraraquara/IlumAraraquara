-- ============================================================================
-- 15_garantia_materiais_reincidencia.sql
-- Garantia por componente no catálogo de materiais (materiais_contrato) e
-- RPC segura para histórico de reincidência por plaqueta em OS Viária.
-- ============================================================================

-- 1. Adiciona prazo de garantia (em dias) ao catálogo contratual de materiais
ALTER TABLE public.materiais_contrato
    ADD COLUMN IF NOT EXISTS garantia_dias INTEGER DEFAULT NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'chk_materiais_contrato_garantia_dias'
          AND conrelid = 'public.materiais_contrato'::regclass
    ) THEN
        ALTER TABLE public.materiais_contrato
            ADD CONSTRAINT chk_materiais_contrato_garantia_dias
            CHECK (garantia_dias IS NULL OR garantia_dias >= 0);
    END IF;
END $$;

COMMENT ON COLUMN public.materiais_contrato.garantia_dias IS
    'Prazo de garantia em dias para disparo dinâmico de reincidência por componente em OS Viária (NULL ou 0 = sem garantia).';

-- 2. RPC Segura: Histórico de reincidência por plaquetas (apenas admin e manutentor)
CREATE OR REPLACE FUNCTION public.fn_buscar_historico_reincidencia_plaquetas(
    p_plaquetas TEXT[],
    p_data_corte TIMESTAMPTZ DEFAULT NULL
)
RETURNS TABLE (
    protocolo TEXT,
    data_fechamento TIMESTAMPTZ,
    plaqueta TEXT,
    materiais JSONB
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_plaquetas TEXT[];
BEGIN
    IF NOT public.fn_has_role('admin', 'manutentor') THEN
        RAISE EXCEPTION 'Acesso negado para o perfil atual.' USING ERRCODE = '42501';
    END IF;

    IF p_plaquetas IS NULL OR COALESCE(array_length(p_plaquetas, 1), 0) = 0 THEN
        RETURN;
    END IF;

    v_plaquetas := ARRAY(
        SELECT DISTINCT UPPER(TRIM(x))
        FROM unnest(p_plaquetas) AS x
        WHERE x IS NOT NULL AND TRIM(x) <> ''
    );

    IF v_plaquetas IS NULL OR COALESCE(array_length(v_plaquetas, 1), 0) = 0 THEN
        RETURN;
    END IF;

    RETURN QUERY
    SELECT
        sub.protocolo,
        sub.data_fechamento,
        sub.plaqueta,
        sub.materiais
    FROM (
        SELECT DISTINCT ON (f.id, p_norm.plaq)
            os.protocolo::text AS protocolo,
            COALESCE(f.data_fechamento, os.data_fechamento, os.data_abertura) AS data_fechamento,
            p_norm.plaq::text AS plaqueta,
            COALESCE(f.materiais, '[]'::jsonb) AS materiais
        FROM public.fechamentos_os f
        INNER JOIN public.ordens_servico os
            ON os.protocolo = f.protocolo
        CROSS JOIN LATERAL jsonb_array_elements(
            CASE
                WHEN jsonb_typeof(f.fotos) = 'array' THEN f.fotos
                ELSE '[]'::jsonb
            END
        ) AS elem
        CROSS JOIN LATERAL (
            SELECT CASE
                WHEN jsonb_typeof(elem) = 'object' THEN
                    UPPER(COALESCE(
                        NULLIF(TRIM(elem->>'plaqueta'), ''),
                        NULLIF(TRIM(elem->>'plaqueta_final'), ''),
                        ''
                    ))
                ELSE ''
            END AS plaq
        ) AS p_norm
        WHERE COALESCE(f.desconsiderado, false) = false
          AND UPPER(TRIM(os.protocolo)) NOT LIKE 'P%'
          AND LOWER(COALESCE(os.status, '')) NOT LIKE '%cancel%'
          AND UPPER(COALESCE(os.municipe_nome, '')) NOT LIKE '%ATENDIMENTO DIRETO%'
          AND UPPER(COALESCE(os.municipe_nome, '')) NOT LIKE '%EMERGENCIAL%'
          AND UPPER(TRIM(os.protocolo)) NOT LIKE 'IP2-%'
          AND UPPER(TRIM(os.protocolo)) NOT LIKE 'IP2VGOA-%'
          AND UPPER(TRIM(os.protocolo)) !~ '-(IGOR|FERNANDO|CARLOS|ANA|ERNESTO|VALTER)$'
          AND UPPER(TRIM(os.protocolo)) NOT IN ('IGOR', 'FERNANDO', 'CARLOS', 'ANA', 'ERNESTO', 'VALTER')
          AND (
              p_data_corte IS NULL
              OR COALESCE(f.data_fechamento, os.data_fechamento, os.data_abertura) >= p_data_corte
          )
          AND p_norm.plaq = ANY(v_plaquetas)
          AND p_norm.plaq NOT IN ('', '---', 'NULL', 'UNDEFINED', 'NÃO INFORMADA', 'NAO INFORMADA')
          AND p_norm.plaq NOT LIKE '%FOTOS%'
          AND p_norm.plaq NOT LIKE '%COMPLEMENTAR%'
        ORDER BY f.id, p_norm.plaq, COALESCE(f.data_fechamento, os.data_fechamento, os.data_abertura) ASC
    ) AS sub
    ORDER BY sub.data_fechamento ASC NULLS LAST, sub.protocolo ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_buscar_historico_reincidencia_plaquetas(TEXT[], TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_buscar_historico_reincidencia_plaquetas(TEXT[], TIMESTAMPTZ) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
