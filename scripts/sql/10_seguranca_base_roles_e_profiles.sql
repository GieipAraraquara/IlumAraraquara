-- ============================================================================
-- 10_seguranca_base_roles_e_profiles.sql
-- Fundação de segurança RBAC: helpers de papel/contexto JWT, proteção da
-- tabela public.profiles e hardening da função handle_new_user().
-- ============================================================================

-- 1. Helper: identifica chamadas privilegiadas (service_role ou owner direto
--    sem JWT simulado/PostgREST). Nunca confia em current_user dentro de
--    funções SECURITY DEFINER; inspeciona claims JWT e session_user.
CREATE OR REPLACE FUNCTION public.fn_is_service_or_db_owner()
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
    v_claims_raw  TEXT;
    v_claims_json JSONB := NULL;
    v_jwt_role    TEXT := '';
    v_guc_role    TEXT := '';
BEGIN
    v_claims_raw := NULLIF(TRIM(COALESCE(current_setting('request.jwt.claims', true), '')), '');
    IF v_claims_raw IS NOT NULL THEN
        BEGIN
            v_claims_json := v_claims_raw::jsonb;
        EXCEPTION WHEN OTHERS THEN
            v_claims_json := NULL;
        END;
    END IF;

    v_jwt_role := LOWER(TRIM(COALESCE(
        NULLIF(current_setting('request.jwt.claim.role', true), ''),
        v_claims_json->>'role',
        NULLIF(auth.role(), ''),
        ''
    )));

    IF v_jwt_role = 'service_role' THEN
        RETURN TRUE;
    END IF;

    IF v_jwt_role IN ('anon', 'authenticated') THEN
        RETURN FALSE;
    END IF;

    IF v_jwt_role = '' THEN
        v_guc_role := LOWER(TRIM(COALESCE(NULLIF(current_setting('role', true), ''), 'none')));
        IF v_guc_role IN ('anon', 'authenticated') THEN
            RETURN FALSE;
        END IF;

        IF session_user IN ('postgres', 'supabase_admin') THEN
            RETURN TRUE;
        END IF;
    END IF;

    RETURN FALSE;
END;
$$;

-- 2. Helper: resolve o papel normalizado do usuário autenticado atual.
--    Retornos possíveis: 'admin', 'manutentor', 'operador', 'ouvidoria',
--    'fiscal', 'cidadao', 'anon', 'bloqueado'.
CREATE OR REPLACE FUNCTION public.fn_current_user_role()
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
    v_uid         UUID;
    v_role        TEXT;
    v_status      TEXT;
    v_ativo       BOOLEAN;
    v_role_norm   TEXT;
    v_claims_raw  TEXT;
    v_claims_json JSONB := NULL;
    v_is_anon     TEXT := '';
BEGIN
    IF public.fn_is_service_or_db_owner() THEN
        RETURN 'admin';
    END IF;

    v_uid := auth.uid();
    IF v_uid IS NULL THEN
        RETURN 'anon';
    END IF;

    SELECT p.role, p.status, p.ativo
    INTO v_role, v_status, v_ativo
    FROM public.profiles p
    WHERE p.id = v_uid
    LIMIT 1;

    IF FOUND THEN
        IF COALESCE(v_ativo, FALSE) IS NOT TRUE
           OR LOWER(TRIM(COALESCE(v_status, ''))) IN ('pendente', 'bloqueado')
           OR LOWER(TRIM(COALESCE(v_role, ''))) = 'pendente' THEN
            RETURN 'bloqueado';
        END IF;

        v_role_norm := translate(
            LOWER(TRIM(COALESCE(v_role, ''))),
            'áàâãäéèêëíìîïóòôõöúùûüç',
            'aaaaaeeeeiiiiooooouuuuc'
        );

        IF v_role_norm IN ('admin', 'administrador', 'gestor', 'gerente', 'supervisor') THEN
            RETURN 'admin';
        ELSIF v_role_norm IN ('manutentor', 'manutencao') THEN
            RETURN 'manutentor';
        ELSIF v_role_norm IN ('operador', 'campo', 'tecnico', 'executor', 'operacional') THEN
            RETURN 'operador';
        ELSIF v_role_norm IN ('ouvidoria', 'ouvidor') THEN
            RETURN 'ouvidoria';
        ELSIF v_role_norm = 'fiscal' THEN
            RETURN 'fiscal';
        ELSIF v_role_norm IN ('cidadao', 'citizen', 'govbr') THEN
            RETURN 'cidadao';
        ELSE
            RETURN 'bloqueado';
        END IF;
    END IF;

    -- Usuário autenticado sem linha em profiles: apenas sessão anônima vira 'cidadao'
    v_claims_raw := NULLIF(TRIM(COALESCE(current_setting('request.jwt.claims', true), '')), '');
    IF v_claims_raw IS NOT NULL THEN
        BEGIN
            v_claims_json := v_claims_raw::jsonb;
        EXCEPTION WHEN OTHERS THEN
            v_claims_json := NULL;
        END;
    END IF;

    BEGIN
        v_is_anon := LOWER(TRIM(COALESCE(
            v_claims_json->>'is_anonymous',
            auth.jwt()->>'is_anonymous',
            ''
        )));
    EXCEPTION WHEN OTHERS THEN
        v_is_anon := LOWER(TRIM(COALESCE(v_claims_json->>'is_anonymous', '')));
    END;

    IF v_is_anon = 'true' THEN
        RETURN 'cidadao';
    END IF;

    RETURN 'bloqueado';
END;
$$;

-- 3. Helper: verifica se o caller é administrador ou contexto privilegiado
CREATE OR REPLACE FUNCTION public.fn_is_admin()
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
    RETURN public.fn_is_service_or_db_owner()
        OR public.fn_current_user_role() = 'admin';
END;
$$;

-- 4. Helper: verifica se o caller é um usuário ativo de domínio
CREATE OR REPLACE FUNCTION public.fn_is_active_user()
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
    RETURN public.fn_current_user_role() IN (
        'admin', 'manutentor', 'operador', 'ouvidoria', 'fiscal', 'cidadao'
    );
END;
$$;

-- 5. Helper: verifica se o caller possui um dos papéis informados
CREATE OR REPLACE FUNCTION public.fn_has_role(VARIADIC p_roles TEXT[])
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
    RETURN public.fn_is_service_or_db_owner()
        OR public.fn_current_user_role() = ANY(p_roles);
END;
$$;

REVOKE ALL ON FUNCTION public.fn_is_service_or_db_owner() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.fn_current_user_role() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.fn_is_admin() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.fn_is_active_user() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.fn_has_role(TEXT[]) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.fn_is_service_or_db_owner() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fn_current_user_role() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fn_is_admin() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fn_is_active_user() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fn_has_role(TEXT[]) TO anon, authenticated, service_role;

-- ============================================================================
-- Proteção da tabela public.profiles
-- ============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN
        SELECT policyname
        FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'profiles'
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.profiles', r.policyname);
    END LOOP;
END $$;

REVOKE ALL ON TABLE public.profiles FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.profiles TO authenticated, service_role;

CREATE POLICY "profiles_select_proprio_ou_admin"
    ON public.profiles
    FOR SELECT
    TO authenticated
    USING (
        (SELECT auth.uid()) = id
        OR (SELECT public.fn_is_admin())
    );

CREATE POLICY "profiles_insert_autocadastro_ou_admin"
    ON public.profiles
    FOR INSERT
    TO authenticated
    WITH CHECK (
        (SELECT public.fn_is_admin())
        OR (
            (SELECT auth.uid()) = id
            AND LOWER(TRIM(COALESCE(role, ''))) IN ('ouvidoria', 'cidadao')
            AND LOWER(TRIM(COALESCE(status, 'pendente'))) = 'pendente'
            AND COALESCE(ativo, FALSE) = FALSE
        )
    );

CREATE POLICY "profiles_update_proprio_ativo_ou_admin"
    ON public.profiles
    FOR UPDATE
    TO authenticated
    USING (
        (SELECT public.fn_is_admin())
        OR ((SELECT auth.uid()) = id AND (SELECT public.fn_is_active_user()))
    )
    WITH CHECK (
        (SELECT public.fn_is_admin())
        OR ((SELECT auth.uid()) = id AND (SELECT public.fn_is_active_user()))
    );

CREATE POLICY "profiles_delete_apenas_admin"
    ON public.profiles
    FOR DELETE
    TO authenticated
    USING ((SELECT public.fn_is_admin()));

-- Trigger de guarda contra auto-escalação de privilégio em profiles
CREATE OR REPLACE FUNCTION public.fn_guard_profiles_seguranca()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF public.fn_is_admin() THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        IF LOWER(TRIM(COALESCE(NEW.role, ''))) NOT IN ('ouvidoria', 'cidadao') THEN
            RAISE EXCEPTION 'Acesso negado: papel inicial inválido para criação de perfil.'
                USING ERRCODE = '42501';
        END IF;
        NEW.status := 'pendente';
        NEW.ativo  := FALSE;
        RETURN NEW;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF (NEW.id IS DISTINCT FROM OLD.id)
           OR (NEW.role IS DISTINCT FROM OLD.role)
           OR (NEW.status IS DISTINCT FROM OLD.status)
           OR (NEW.ativo IS DISTINCT FROM OLD.ativo)
           OR (NEW.email IS DISTINCT FROM OLD.email) THEN
            RAISE EXCEPTION 'Acesso negado: apenas administradores podem alterar papel, status, ativação ou e-mail do perfil.'
                USING ERRCODE = '42501';
        END IF;
        RETURN NEW;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profiles_seguranca ON public.profiles;
CREATE TRIGGER trg_guard_profiles_seguranca
    BEFORE INSERT OR UPDATE ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_guard_profiles_seguranca();

-- ============================================================================
-- Hardening de public.handle_new_user()
-- Nunca lê role de raw_user_meta_data; força role='ouvidoria', status='pendente',
-- ativo=false para novos usuários cadastrados.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    -- Sessões anônimas de cidadão não devem receber perfil pendente bloqueante
    IF LOWER(COALESCE(to_jsonb(NEW)->>'is_anonymous', 'false')) = 'true' THEN
        RETURN NEW;
    END IF;

    INSERT INTO public.profiles (id, nome, email, role, avatar_url, status, ativo)
    VALUES (
        NEW.id,
        COALESCE(
            NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''),
            NULLIF(TRIM(NEW.raw_user_meta_data->>'name'), ''),
            NULLIF(TRIM(NEW.raw_user_meta_data->>'nome'), ''),
            NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), ''),
            'Usuário'
        ),
        NEW.email,
        'ouvidoria',
        NEW.raw_user_meta_data->>'avatar_url',
        'pendente',
        FALSE
    )
    ON CONFLICT (id) DO UPDATE SET
        email = EXCLUDED.email,
        updated_at = timezone('utc'::text, now());

    RETURN NEW;
END;
$$;

NOTIFY pgrst, 'reload schema';
