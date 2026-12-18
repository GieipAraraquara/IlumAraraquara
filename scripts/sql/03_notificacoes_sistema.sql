-- ============================================================================
-- 03_notificacoes_sistema.sql
-- Central de Notificações In-App (Sino no Cabeçalho) com controle de leitura
-- individual por usuário e suporte a envio por perfil (role) ou usuário.
-- ============================================================================

-- 1. Tabela principal de notificações do sistema
CREATE TABLE IF NOT EXISTS public.notificacoes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tipo TEXT NOT NULL,
    titulo TEXT NOT NULL,
    mensagem TEXT NOT NULL,
    severidade TEXT NOT NULL DEFAULT 'info' CHECK (severidade IN ('info', 'warning', 'error', 'success')),
    destinatario_role TEXT,
    destinatario_user_id UUID,
    protocolo TEXT,
    link_destino TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    autor_user_id UUID,
    autor_nome TEXT,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_notificacoes_destinatario CHECK (
        destinatario_role IS NOT NULL OR destinatario_user_id IS NOT NULL
    )
);

CREATE INDEX IF NOT EXISTS idx_notificacoes_role_criado
    ON public.notificacoes (destinatario_role, criado_em DESC)
    WHERE destinatario_role IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_notificacoes_user_criado
    ON public.notificacoes (destinatario_user_id, criado_em DESC)
    WHERE destinatario_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_notificacoes_protocolo
    ON public.notificacoes (protocolo)
    WHERE protocolo IS NOT NULL;

-- 2. Tabela de controle de leitura individual por usuário
-- Permite que uma notificação enviada a um perfil (ex: 'manutentor') seja
-- marcada como lida individualmente por cada usuário sem afetar os demais.
CREATE TABLE IF NOT EXISTS public.notificacoes_leituras (
    notificacao_id UUID NOT NULL REFERENCES public.notificacoes(id) ON DELETE CASCADE,
    user_id UUID NOT NULL,
    lida_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (notificacao_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_notificacoes_leituras_user
    ON public.notificacoes_leituras (user_id, notificacao_id);

-- 3. Row Level Security (RLS)
ALTER TABLE public.notificacoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notificacoes_leituras ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Permitir leitura autenticada em notificacoes" ON public.notificacoes;
CREATE POLICY "Permitir leitura autenticada em notificacoes"
    ON public.notificacoes
    FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS "Permitir insercao autenticada em notificacoes" ON public.notificacoes;
CREATE POLICY "Permitir insercao autenticada em notificacoes"
    ON public.notificacoes
    FOR INSERT
    TO authenticated
    WITH CHECK (true);

DROP POLICY IF EXISTS "Permitir leitura propria em notificacoes_leituras" ON public.notificacoes_leituras;
CREATE POLICY "Permitir leitura propria em notificacoes_leituras"
    ON public.notificacoes_leituras
    FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Permitir insercao propria em notificacoes_leituras" ON public.notificacoes_leituras;
CREATE POLICY "Permitir insercao propria em notificacoes_leituras"
    ON public.notificacoes_leituras
    FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Permitir remocao propria em notificacoes_leituras" ON public.notificacoes_leituras;
CREATE POLICY "Permitir remocao propria em notificacoes_leituras"
    ON public.notificacoes_leituras
    FOR DELETE
    TO authenticated
    USING (auth.uid() = user_id);

-- 4. Habilitar Supabase Realtime na tabela notificacoes (idempotente)
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
        BEGIN
            ALTER PUBLICATION supabase_realtime ADD TABLE public.notificacoes;
        EXCEPTION
            WHEN duplicate_object THEN NULL;
        END;
    END IF;
END $$;
