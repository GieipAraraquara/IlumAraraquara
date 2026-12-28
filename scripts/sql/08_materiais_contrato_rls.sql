-- ============================================================================
-- 08_materiais_contrato_rls.sql
-- Estrutura de chave primária (id) e Políticas RLS para gerenciamento do
-- Catálogo de Materiais (materiais_contrato) pela tela Configuracoes.html.
-- ============================================================================

-- 1. Garante coluna de chave primária 'id' para permitir UPDATE/DELETE seguro via API Supabase
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'materiais_contrato'
          AND column_name = 'id'
    ) THEN
        ALTER TABLE public.materiais_contrato ADD COLUMN id BIGSERIAL PRIMARY KEY;
    END IF;
END $$;

-- 2. Garante que RLS está habilitado na tabela materiais_contrato
ALTER TABLE public.materiais_contrato ENABLE ROW LEVEL SECURITY;

-- 3. Leitura liberada para usuários autenticados (mantém compatibilidade com política pública existente)
DROP POLICY IF EXISTS "Permitir leitura autenticada em materiais_contrato" ON public.materiais_contrato;
CREATE POLICY "Permitir leitura autenticada em materiais_contrato"
    ON public.materiais_contrato
    FOR SELECT
    TO authenticated
    USING (true);

-- 4. Inserção restrita a administradores / gestores
DROP POLICY IF EXISTS "Permitir insercao admin em materiais_contrato" ON public.materiais_contrato;
CREATE POLICY "Permitir insercao admin em materiais_contrato"
    ON public.materiais_contrato
    FOR INSERT
    TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid()
              AND LOWER(COALESCE(p.role, '')) IN ('admin', 'administrador', 'gestor')
        )
    );

-- 5. Atualização restrita a administradores / gestores
DROP POLICY IF EXISTS "Permitir atualizacao admin em materiais_contrato" ON public.materiais_contrato;
CREATE POLICY "Permitir atualizacao admin em materiais_contrato"
    ON public.materiais_contrato
    FOR UPDATE
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid()
              AND LOWER(COALESCE(p.role, '')) IN ('admin', 'administrador', 'gestor')
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid()
              AND LOWER(COALESCE(p.role, '')) IN ('admin', 'administrador', 'gestor')
        )
    );

-- 6. Exclusão restrita a administradores / gestores
DROP POLICY IF EXISTS "Permitir exclusao admin em materiais_contrato" ON public.materiais_contrato;
CREATE POLICY "Permitir exclusao admin em materiais_contrato"
    ON public.materiais_contrato
    FOR DELETE
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid()
              AND LOWER(COALESCE(p.role, '')) IN ('admin', 'administrador', 'gestor')
        )
    );

-- 7. Garante permissão na sequence do ID para inserções via API autenticada
GRANT USAGE, SELECT ON SEQUENCE public.materiais_contrato_id_seq TO authenticated, service_role;

-- 8. Recarrega o schema cache do PostgREST para expor a coluna 'id' imediatamente
NOTIFY pgrst, 'reload schema';
