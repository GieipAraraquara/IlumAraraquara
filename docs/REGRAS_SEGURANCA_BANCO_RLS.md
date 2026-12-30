# Regras Permanentes de Segurança do Banco de Dados, RLS, Triggers e RPCs — Sistema OS

> **LEITURA OBRIGATÓRIA ANTES DE QUALQUER ALTERAÇÃO NO BANCO (PostgreSQL / Supabase)**  
> Este guia define as regras permanentes de segurança para criação e manutenção de **tabelas, políticas RLS, views, triggers, funções SQL (`RPCs`) e endpoints backend (`api/` / `servidor.js`)** no projeto **Sistema OS**.  
> Complementa os guias [INSTRUCOES_SUPABASE_EGRESS.md](file:///c:/Projetos/Sistema%20OS/docs/INSTRUCOES_SUPABASE_EGRESS.md) e [AGENTS.md](file:///c:/Projetos/Sistema%20OS/AGENTS.md).

---

## 1. Arquitetura de Defesa em Camadas

O Sistema OS adota defesa em profundidade no PostgreSQL/Supabase:
1. **Identidade e Papel Canônico (`public.profiles`):** o frontend (`authGuard.js`) atua apenas para experiência de usuário (UX). A autorização real ocorre no PostgreSQL via `public.profiles` (`ativo = true` e `status NOT IN ('pendente', 'bloqueado')`) ou sessão anônima controlada (`auth.users.is_anonymous = true` -> `'cidadao'`).
2. **Controle de Linha (RLS):** todas as tabelas de `public` têm RLS habilitado, privilégios de `anon` revogados e políticas restritas a `TO authenticated`.
3. **Controle de Coluna e Transição (Triggers):** em tabelas compartilhadas por múltiplos perfis, triggers `BEFORE INSERT OR UPDATE` impedem adulteração de colunas administrativas, financeiras, de auditoria ou transições ilegais de status.
4. **Encapsulamento Privilegiado (RPCs `SECURITY DEFINER`) e Auditoria:** operações entre perfis/públicas que não devem expor tabelas inteiras são isoladas em RPCs auditáveis, validadas pela suíte [14_testes_auditoria_seguranca_rls.sql](file:///c:/Projetos/Sistema%20OS/scripts/sql/14_testes_auditoria_seguranca_rls.sql).

---

## 2. Os 8 Mandamentos de Segurança do Banco (Sistema OS)

### 1º Mandamento: RLS sempre habilitado em toda tabela de `public`
- Toda tabela existente ou nova (inclusive tabelas auxiliares, temporárias persistentes ou de histórico) **deve** ter `ALTER TABLE public.<tabela> ENABLE ROW LEVEL SECURITY;`.
- Nunca deixe uma tabela em `public` sem RLS e sem políticas explícitas.

### 2º Mandamento: Nunca criar políticas `TO public` nem `USING (true)` / `WITH CHECK (true)` permissivas
- **Proibido:** `CREATE POLICY ... ON ... TO public ...` ou `USING (true)` / `WITH CHECK (true)` para escrita (`INSERT`, `UPDATE`, `DELETE`) ou leitura de dados sensíveis/operacionais.
- **Obrigatório:** usar sempre `TO authenticated` combinado com as funções canônicas de papel **envolvidas em subconsulta escalar `(SELECT ...)`** para gerar `InitPlan` no PostgreSQL (evitando avaliação linha-a-linha em tabelas grandes):
  - `(SELECT public.fn_is_admin())`
  - `(SELECT public.fn_has_role(...))`
  - `(SELECT public.fn_is_active_user())`
  - `(SELECT public.fn_current_user_role())` e `(SELECT auth.uid())`

### 3º Mandamento: Revogação estrita de privilégios de `anon`
- Toda tabela nova em `public` deve revogar acesso da role `anon`:
  ```sql
  REVOKE ALL ON TABLE public.<tabela> FROM anon;
  ```
- Conceda apenas os privilégios necessários (`SELECT`, `INSERT`, `UPDATE`, `DELETE`) a `authenticated` e `service_role`, sabendo que a RLS filtrará o que `authenticated` pode de fato ler ou gravar.

### 4º Mandamento: Toda View de `public` deve ter `security_invoker = true`
- Views no PostgreSQL por padrão executam com permissões do criador (podendo burlar RLS).
- **Obrigatório:** toda view em `public` deve ser criada com `WITH (security_invoker = true)` ou ajustada via:
  ```sql
  ALTER VIEW public.<minha_view> SET (security_invoker = true);
  ```
- Isso garante que `vw_todas_ordens_servico`, `vw_auditoria_chamados` e qualquer nova view respeitem integralmente a RLS das tabelas-base sob o usuário autenticado chamador.

### 5º Mandamento: Nunca confiar em `user_metadata` / `raw_user_meta_data` para autorização
- Campos de `user_metadata` / `raw_user_meta_data` podem ser manipulados pelo próprio usuário no cliente Auth.
- **Regra absoluta:** decisões de permissão no banco (RLS, triggers, RPCs) e no backend (`api/*.js`) **jamais** podem ler `user_metadata`.
- A fonte única de verdade de papel é `public.profiles` com `ativo = true` e `status NOT IN ('pendente', 'bloqueado')`, com exceção única para sessão anônima controlada (`auth.users.is_anonymous = true`), tratada como `'cidadao'`.

### 6º Mandamento: Toda função `SECURITY DEFINER` deve ser blindada
Toda nova função `SECURITY DEFINER` em `public` deve obrigatoriamente:
1. Fixar `SET search_path = public` na assinatura da função (previne *search_path hijacking*).
2. Validar o papel explicitamente logo no início do corpo:
   ```sql
   IF NOT public.fn_has_role('admin', 'manutentor') THEN
       RAISE EXCEPTION 'Acesso negado para o perfil atual.' USING ERRCODE = '42501';
   END IF;
   ```
3. Revogar execução pública e anônima e conceder apenas a `authenticated` e `service_role`:
   ```sql
   REVOKE ALL ON FUNCTION public.<minha_rpc>(...) FROM PUBLIC, anon;
   GRANT EXECUTE ON FUNCTION public.<minha_rpc>(...) TO authenticated, service_role;
   ```
*(Exceção estrita: funções de trigger internas do sistema ou as funções auxiliares de resolução de papel da migração base `10_seguranca_base_roles_e_profiles.sql`.)*

### 7º Mandamento: Triggers de guarda de colunas e transições em tabelas compartilhadas
- RLS controla **linhas** (`ROW`), não **colunas**.
- Em tabelas compartilhadas entre múltiplos perfis — `ordens_servico`, `ordens_servico_pracas`, `fechamentos_os`, `solicitacoes_prorrogacao`, `profiles`, `push_subscriptions` (e qualquer nova tabela multi-perfil) — é **obrigatório** manter trigger `BEFORE INSERT OR UPDATE` para proteger:
  - Colunas sensíveis (ex.: `role`, `status`, `ativo` em `profiles`; `travada_pagamento`, `medicao_periodo_travado`, `glosas`, `data_liberacao`, `status_auditoria` em OSs; `dias_aprovados`, decisão de aprovação em `solicitacoes_prorrogacao`).
  - Transições válidas de status por perfil (ex.: impedir que cidadão aprove OS ou que manutentor destrave OS/aprove própria prorrogação).

### 8º Mandamento: `logs_protocolos` é append-only e travas de pagamento são intocáveis
- `logs_protocolos` é estritamente **append-only**: nenhum perfil (nem `admin` via API) pode executar `UPDATE` ou `DELETE` em registros de auditoria.
- As travas irreversíveis de medição pós-pagamento (`scripts/sql/01_trava_irreversivel_os_medicao.sql`: `fn_bloquear_alteracao_os_travada` e `fn_bloquear_alteracao_fechamento_travado`) **nunca** podem ser removidas, desativadas ou contornadas por novas migrações ou RPCs.

---

## 3. Funções Auxiliares Canônicas (`10_seguranca_base_roles_e_profiles.sql`)

Todas as políticas RLS, triggers de guarda e RPCs devem reutilizar as funções canônicas definidas em `scripts/sql/10_seguranca_base_roles_e_profiles.sql`:

| Função | Retorno | Finalidade e Comportamento |
| :--- | :--- | :--- |
| `public.fn_is_service_or_db_owner()` | `BOOLEAN` | Retorna `true` para execuções privilegiadas internas (`service_role`, `postgres` / owner do banco ou contexto administrativo sem JWT de usuário final). Usada por triggers de guarda para não bloquear scripts/migrações legítimas de backend. |
| `public.fn_current_user_role()` | `TEXT` | Resolve e normaliza o papel canônico do chamador atual exclusivamente a partir de `public.profiles` (exigindo `ativo = true` e `status NOT IN ('pendente', 'bloqueado')`) ou `auth.users.is_anonymous = true` (`'cidadao'`). |
| `public.fn_is_admin()` | `BOOLEAN` | Retorna `true` somente quando `public.fn_current_user_role() = 'admin'`. |
| `public.fn_is_active_user()` | `BOOLEAN` | Retorna `true` quando o usuário possui perfil ativo válido (`fn_current_user_role() NOT IN ('bloqueado', 'anon')`). |
| `public.fn_has_role(VARIADIC text[])` | `BOOLEAN` | Retorna `true` se `public.fn_current_user_role()` estiver contido na lista informada (ex.: `public.fn_has_role('admin', 'manutentor')`). |

### Tabela Canônica de Normalização de Papéis (`fn_current_user_role()`)

| Papel Canônico | Variações Aceitas em `public.profiles.role` / Origem | Observação |
| :--- | :--- | :--- |
| `admin` | `admin`, `administrador`, `gestor`, `gerente`, `supervisor` | Acesso administrativo total (respeitando trava de pagamento e append-only de logs). |
| `manutentor` | `manutentor`, `manutencao` | Empresa contratada (gestão operacional, medições, contestações). |
| `operador` | `operador`, `operacional`, `tecnico`, `campo`, `executor` | Equipe de campo (execução e finalização de OS). |
| `ouvidoria` | `ouvidoria`, `ouvidor` | Abertura e acompanhamento de chamados. |
| `fiscal` | `fiscal` | Fiscalização e abertura de chamados. |
| `cidadao` | `cidadao`, `citizen`, `govbr` **ou** sessão `auth.users.is_anonymous = true` | Munícipe; acesso estrito às próprias OSs ou consulta via RPC pública. |
| `bloqueado` | Usuário com `ativo = false`, `status IN ('pendente', 'bloqueado')` ou sem perfil (não anônimo) | Acesso negado em todas as tabelas operacionais e administrativas. |
| `anon` | Requisição sem sessão JWT autenticada (`auth.uid() IS NULL`) | Sem acesso direto às tabelas de `public`. |

---

## 4. Matriz Completa RBAC (18 Tabelas + 2 Views × 5 Grupos de Perfis)

> **Convenções da Matriz:**  
> - **R** = `SELECT` | **C** = `INSERT` | **U** = `UPDATE` | **D** = `DELETE` | **—** = Negado  
> - **(Restrito/Trigger)** = permitido apenas para linhas próprias ou colunas/transições liberadas por RLS + trigger `BEFORE INSERT OR UPDATE`.  
> - **`anon` sem sessão autenticada** = **—** (negado) em todas as tabelas e views.

| Objeto (`public.*`) | `admin` | `manutentor` | `operador` | `ouvidoria` / `fiscal` | `cidadao` | Regras de Linha / Coluna / Observações |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`ordens_servico`** | R, C, U, D* | R *(exc. Pend./Bloq.)*, C *(emerg. direto)*, U (Restrito) | R *(exc. Pend./Bloq./Canc.)*, C *(emerg. direto)*, U (Restrito) | R *(próprias)*, C | R *(próprias)*, C | *D/U bloqueado se `travada_pagamento = true`. Trigger protege colunas financeiras/admin e transições de `status`. |
| **`ordens_servico_pracas`** | R, C, U, D* | R *(exc. Pend./Bloq.)*, U (Restrito) | R *(exc. Pend./Bloq./Canc.)*, U (Restrito) | R *(próprias)*, C | R *(próprias)*, C | Mesmas travas de pagamento e proteção de colunas/transições e sessões desconsideradas (`historico_sessoes`). |
| **`fechamentos_os`** | R, C, U, D* | R, C, U (Restrito) | R, C *(descons.=false)* | — | — | *Bloqueado se OS pai estiver travada. `manutentor` pode desconsiderar (`false->true`), editar `materiais` e `fotos` (corrigir plaqueta), mas NUNCA reconsiderar (`true->false`). |
| **`configuracoes_sistema`** | R, C, U, D | R | R | R | R | Escrita exclusiva `admin`. Leitura necessária para SLA, whitelist e regras de abertura/finalização. |
| **`materiais_contrato`** | R, C, U, D | R | R | — | — | Catálogo contratual e valores BDI; escrita estritamente `admin`. |
| **`medicao_configuracoes_tr`** | R, C, U, D | R | — | — | — | Parâmetros financeiros da janela de medição e trava mensal. |
| **`solicitacoes_prorrogacao`** | R, C, U, D | R, C *(força `pendente`)* | — | — | — | `manutentor` apenas cria solicitações; decisão (`UPDATE`) e `dias_aprovados` são exclusivos de `admin`. |
| **`logs_protocolos`** | R, C | R, C | C | C | C | **Append-only absoluto**: `UPDATE` e `DELETE` revogados para `authenticated` (sem policies de escrita). |
| **`localizacao_plaquetas`** | R, C, U, D | R | R | R | R | Escrita direta restrita a `admin`; calibração ≤ 15m via `fn_calibrar_plaqueta_finalizacao`; trigger `fn_sync_manutencao_plaqueta_from_fechamento` usa `SECURITY DEFINER`. |
| **`historico_localizacao_plaquetas`** | R, C, D | R | — | — | — | Sem `UPDATE`; `manutentor` limpa `DESCARTE_OS` via `fn_limpar_descarte_plaqueta_os`; campo registra calibração via `fn_calibrar_plaqueta_finalizacao`. |
| **`localizacao_pracas`** | R, C, U, D | R | R | R | R | Cadastro geoespacial de praças para abertura e operação. |
| **`perimetros_bloqueados`** | R, C, U, D | R | R | R | R | Polígonos bloqueados usados na validação *Ray-Casting* durante abertura de OS. |
| **`postes_base_aerea`** | R, C, U, D | R | R | — | — | Base georreferenciada de postes; vínculo de plaqueta em campo passa via `fn_calibrar_plaqueta_finalizacao`. |
| **`cpfl_luminarias`** | R, C, U, D | R | — | — | — | Base cadastral de luminárias da concessionária. |
| **`profiles`** | R, C, U, D | R *(próprio)*, U *(nome/avatar)* | R *(próprio)*, U *(nome/avatar)* | R *(próprio)*, C *(pendente)*, U *(nome/avatar)* | R *(próprio)*, C *(pendente)*, U *(nome/avatar)* | Trigger `trg_guard_profiles_seguranca` bloqueia alteração de `id`, `role`, `status`, `ativo` e `email` por não-`admin`. Gestão via `/api/admin-update-user`. |
| **`notificacoes`** | R, C, U, D | R *(alvo)*, C *(p/ admin)* | R *(alvo)*, C *(p/ admin)* | R *(alvo)*, C *(p/ admin)* | R *(alvo)*, C *(p/ admin)* | Leitura filtrada por `destinatario_user_id = auth.uid()` ou `destinatario_role` (`'todos'` ou papel do usuário). |
| **`notificacoes_leituras`** | R, C, U, D *(próprio)* | R, C, U, D *(próprio)* | R, C, U, D *(próprio)* | R, C, U, D *(próprio)* | R, C, U, D *(próprio)* | Controle individual de leitura por `user_id = auth.uid()`. |
| **`push_subscriptions`** | R *(todos)*, C, U, D *(próprio)* | R, C, U, D *(próprio)* | R, C, U, D *(próprio)* | R, C, U, D *(próprio)* | R, C, U, D *(próprio)* | Trigger `trg_guard_push_subscriptions_rbac` força `user_id = auth.uid()` e `role = fn_current_user_role()` para não-`admin`. |
| **View `vw_todas_ordens_servico`** | Herda base | Herda base | Herda base | Herda base | Herda base | `security_invoker = true`: aplica automaticamente a RLS de `ordens_servico`, `ordens_servico_pracas` e `fechamentos_os`. |
| **View `vw_auditoria_chamados`** | Herda base | Herda base | Herda base | Herda base | Herda base | `security_invoker = true`: aplica automaticamente a RLS das tabelas-base de auditoria. |

*(Cobertura real verificada no PostgreSQL 17.6 local: 18 tabelas de domínio com `rowsecurity = true`, 69 políticas `TO authenticated`, zero `TO public`, 2 views com `security_invoker = true`; `spatial_ref_sys` é tabela do PostGIS e não é alterada).*

---

## 5. Referência das 5 RPCs Seguras (`13_seguranca_rpcs_e_hardening_funcoes.sql`)

Todas as RPCs abaixo utilizam `SECURITY DEFINER`, `SET search_path = public`, validação explícita de papel (`fn_has_role(...)` / `fn_is_active_user()`) e revogação de `PUBLIC, anon`:

| RPC | Perfis Autorizados | Finalidade e Garantia de Segurança |
| :--- | :--- | :--- |
| **`fn_verificar_os_proximas`** | `fn_is_active_user()` (inclui `cidadao` autenticado/anônimo) | Executa checagem geoespacial de duplicidade/reparo recente na abertura da OS, retornando apenas campos não sensíveis (`id`, `protocolo`, `status`, coordenadas, `pontos_inicial`, `fotos` de fechamento 30d), sem CPF, telefone, nome ou e-mail. |
| **`fn_consultar_protocolo_publico`** | `fn_is_active_user()` (`cidadao`, `ouvidoria`, `fiscal`, `admin`, etc.) | Permite consultar o andamento de um protocolo específico retornando JSON sanitizado (incluindo `motivo_log_cancelamento`), sem CPF, telefone, e-mail, glosas ou status de auditoria. |
| **`fn_calibrar_plaqueta_finalizacao`** | `admin`, `manutentor`, `operador` | Valida unicidade, conflito de poste e desvio ≤ 15m (ou mesmo poste vinculado), atualizando `localizacao_plaquetas`, `postes_base_aerea` e `historico_localizacao_plaquetas` atomicamente com `app.audit_origem`. |
| **`fn_limpar_descarte_plaqueta_os`** | `admin`, `manutentor` | Remove registros `DESCARTE_OS` em `historico_localizacao_plaquetas` respeitando a trava irreversível de pagamento da OS. |
| **`fn_listar_identificadores_fiscais`** | `admin`, `manutentor` | Retorna apenas `(id, nome, email)` de fiscais ativos para seletores e filtros operacionais (ex.: `Mapa.html`), sem expor `profiles`. |
| **`atualizar_posicao_plaqueta_auditada`** *(hardened)* | **`admin` exclusivamente** (`fn_is_admin()`) | Função pré-existente endurecida com `SET search_path = public`, validação explícita de `admin` fora do `EXCEPTION WHEN OTHERS` e bloqueio de `PUBLIC, anon`. |

---

## 6. Templates SQL Prontos para Copiar e Colar

### Template A — Nova tabela de configuração / catálogo (leitura por perfis ativos, escrita só `admin`)

```sql
-- ============================================================================
-- Template A: Tabela de Configuração / Catálogo
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.exemplo_catalogo (
    id BIGSERIAL PRIMARY KEY,
    codigo TEXT NOT NULL UNIQUE,
    descricao TEXT NOT NULL,
    ativo BOOLEAN NOT NULL DEFAULT true,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1. RLS obrigatório e revogação de anon
ALTER TABLE public.exemplo_catalogo ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.exemplo_catalogo FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.exemplo_catalogo TO authenticated, service_role;
GRANT USAGE, SELECT ON SEQUENCE public.exemplo_catalogo_id_seq TO authenticated, service_role;

-- 2. Leitura para usuários ativos autenticados
DROP POLICY IF EXISTS "exemplo_catalogo_select_active" ON public.exemplo_catalogo;
CREATE POLICY "exemplo_catalogo_select_active"
    ON public.exemplo_catalogo
    FOR SELECT
    TO authenticated
    USING (public.fn_is_active_user());

-- 3. Escrita restrita exclusivamente a admin
DROP POLICY IF EXISTS "exemplo_catalogo_insert_admin" ON public.exemplo_catalogo;
CREATE POLICY "exemplo_catalogo_insert_admin"
    ON public.exemplo_catalogo
    FOR INSERT
    TO authenticated
    WITH CHECK (public.fn_is_admin());

DROP POLICY IF EXISTS "exemplo_catalogo_update_admin" ON public.exemplo_catalogo;
CREATE POLICY "exemplo_catalogo_update_admin"
    ON public.exemplo_catalogo
    FOR UPDATE
    TO authenticated
    USING (public.fn_is_admin())
    WITH CHECK (public.fn_is_admin());

DROP POLICY IF EXISTS "exemplo_catalogo_delete_admin" ON public.exemplo_catalogo;
CREATE POLICY "exemplo_catalogo_delete_admin"
    ON public.exemplo_catalogo
    FOR DELETE
    TO authenticated
    USING (public.fn_is_admin());

NOTIFY pgrst, 'reload schema';
```

---

### Template B — Nova tabela operacional multi-perfil com trigger de guarda de colunas/transições

```sql
-- ============================================================================
-- Template B: Tabela Operacional Multi-Perfil + Trigger de Guarda
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.exemplo_operacional (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    protocolo TEXT NOT NULL,
    criado_por UUID NOT NULL DEFAULT auth.uid(),
    status TEXT NOT NULL DEFAULT 'Aberto',
    observacao_campo TEXT,
    parecer_admin TEXT,
    aprovado_financeiro BOOLEAN NOT NULL DEFAULT false,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1. RLS obrigatório e revogação de anon
ALTER TABLE public.exemplo_operacional ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.exemplo_operacional FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.exemplo_operacional TO authenticated, service_role;

-- 2. Políticas de linha por papel
DROP POLICY IF EXISTS "exemplo_op_select" ON public.exemplo_operacional;
CREATE POLICY "exemplo_op_select"
    ON public.exemplo_operacional
    FOR SELECT
    TO authenticated
    USING (public.fn_has_role('admin', 'manutentor', 'operador'));

DROP POLICY IF EXISTS "exemplo_op_insert" ON public.exemplo_operacional;
CREATE POLICY "exemplo_op_insert"
    ON public.exemplo_operacional
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.fn_has_role('admin', 'manutentor', 'operador')
        AND (public.fn_is_admin() OR criado_por = auth.uid())
    );

DROP POLICY IF EXISTS "exemplo_op_update" ON public.exemplo_operacional;
CREATE POLICY "exemplo_op_update"
    ON public.exemplo_operacional
    FOR UPDATE
    TO authenticated
    USING (public.fn_has_role('admin', 'manutentor', 'operador'))
    WITH CHECK (public.fn_has_role('admin', 'manutentor', 'operador'));

DROP POLICY IF EXISTS "exemplo_op_delete_admin" ON public.exemplo_operacional;
CREATE POLICY "exemplo_op_delete_admin"
    ON public.exemplo_operacional
    FOR DELETE
    TO authenticated
    USING (public.fn_is_admin());

-- 3. Trigger BEFORE INSERT OR UPDATE protegendo colunas sensíveis e transições
CREATE OR REPLACE FUNCTION public.fn_guard_exemplo_operacional()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_role TEXT;
BEGIN
    IF public.fn_is_service_or_db_owner() THEN
        RETURN NEW;
    END IF;

    v_role := public.fn_current_user_role();

    IF v_role = 'admin' THEN
        NEW.atualizado_em := NOW();
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        -- Não-admin nunca cria registro já aprovado ou com parecer administrativo
        NEW.criado_por := auth.uid();
        NEW.status := 'Aberto';
        NEW.parecer_admin := NULL;
        NEW.aprovado_financeiro := false;
        RETURN NEW;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        -- Impede alteração de colunas sensíveis por não-admin
        IF NEW.criado_por IS DISTINCT FROM OLD.criado_por
           OR NEW.parecer_admin IS DISTINCT FROM OLD.parecer_admin
           OR NEW.aprovado_financeiro IS DISTINCT FROM OLD.aprovado_financeiro THEN
            RAISE EXCEPTION 'Permissão insuficiente para alterar campos administrativos/financeiros.'
                USING ERRCODE = '42501';
        END IF;

        -- Valida transições permitidas para perfis operacionais
        IF NEW.status IS DISTINCT FROM OLD.status
           AND NEW.status NOT IN ('Em Execução', 'Concluído') THEN
            RAISE EXCEPTION 'Transição de status não autorizada para o perfil %.', v_role
                USING ERRCODE = '42501';
        END IF;

        NEW.atualizado_em := NOW();
        RETURN NEW;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_exemplo_operacional ON public.exemplo_operacional;
CREATE TRIGGER trg_guard_exemplo_operacional
    BEFORE INSERT OR UPDATE ON public.exemplo_operacional
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_guard_exemplo_operacional();

NOTIFY pgrst, 'reload schema';
```

---

### Template C — Nova View segura (`security_invoker = true`)

```sql
-- ============================================================================
-- Template C: View Segura com security_invoker = true
-- ============================================================================
CREATE OR REPLACE VIEW public.vw_exemplo_seguro
WITH (security_invoker = true) AS
SELECT
    os.id,
    os.protocolo,
    os.status,
    os.data_abertura
FROM public.ordens_servico os;

REVOKE ALL ON TABLE public.vw_exemplo_seguro FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.vw_exemplo_seguro TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
```

---

### Template D — Nova RPC segura (`SECURITY DEFINER`, `search_path`, `fn_has_role`, `REVOKE/GRANT`)

```sql
-- ============================================================================
-- Template D: RPC Segura (SECURITY DEFINER Blindada)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.fn_exemplo_rpc_segura(
    p_protocolo TEXT,
    p_observacao TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
BEGIN
    -- 1. Validação estrita de papel (nunca confiar em user_metadata)
    IF NOT public.fn_is_service_or_db_owner()
       AND NOT public.fn_has_role('admin', 'manutentor') THEN
        RAISE EXCEPTION 'Acesso negado: perfil sem permissão para executar esta operação.'
            USING ERRCODE = '42501';
    END IF;

    -- 2. Validação de entrada
    IF p_protocolo IS NULL OR btrim(p_protocolo) = '' THEN
        RAISE EXCEPTION 'Parâmetro p_protocolo é obrigatório.'
            USING ERRCODE = '22023';
    END IF;

    -- 3. Lógica controlada (respeitando travas de negócio/pagamento)
    RETURN jsonb_build_object(
        'ok', true,
        'protocolo', btrim(p_protocolo),
        'executado_por', v_uid
    );
END;
$$;

REVOKE ALL ON FUNCTION public.fn_exemplo_rpc_segura(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_exemplo_rpc_segura(TEXT, TEXT) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
```

---

## 7. Checklist Obrigatório Pré-Migração e Pós-Migração

### Pré-Migração
- [ ] Leu este guia (`docs/REGRAS_SEGURANCA_BANCO_RLS.md`) e `docs/INSTRUCOES_SUPABASE_EGRESS.md`?
- [ ] Mapeou exatamente quais perfis (`admin`, `manutentor`, `operador`, `ouvidoria`, `fiscal`, `cidadao`) podem executar `SELECT`, `INSERT`, `UPDATE`, `DELETE` na nova tabela/view/RPC?
- [ ] Confirmou `ENABLE ROW LEVEL SECURITY` e `REVOKE ALL ... FROM anon`?
- [ ] Para tabelas multi-perfil, criou trigger `BEFORE INSERT OR UPDATE` protegendo colunas administrativas/financeiras e transições de status?
- [ ] Para views, definiu `WITH (security_invoker = true)`?
- [ ] Para funções `SECURITY DEFINER`, fixou `SET search_path = public`, validou `fn_has_role(...)`/`fn_is_admin()` e revogou `PUBLIC, anon`?
- [ ] Confirmou que a alteração **não** enfraquece a trava irreversível de medição (`01_trava_irreversivel_os_medicao.sql`) nem permite `UPDATE`/`DELETE` em `logs_protocolos`?
- [ ] Atualizou `scripts/sql/14_testes_auditoria_seguranca_rls.sql` caso tenha criado nova tabela, view ou RPC?

### Pós-Migração (Obrigatório após aplicar no PostgreSQL)
1. **Executar a suíte de auditoria de segurança:**
   - Rodar `scripts/sql/14_testes_auditoria_seguranca_rls.sql` e confirmar aprovação de 100% das asserções.
2. **Validar metadados no catálogo do PostgreSQL:**
   - **`pg_tables`:** verificar se **100%** das tabelas em `schemaname = 'public'` possuem `rowsecurity = true`.
     ```sql
     SELECT tablename, rowsecurity
     FROM pg_tables
     WHERE schemaname = 'public' AND rowsecurity = false;
     ```
   - **`pg_policies`:** verificar se não há políticas `TO public` nem políticas permissivas (`qual = 'true'` / `with_check = 'true'`) em escrita ou tabelas sensíveis.
     ```sql
     SELECT tablename, policyname, roles, cmd, qual, with_check
     FROM pg_policies
     WHERE schemaname = 'public'
       AND ('public' = ANY(roles) OR qual = 'true' OR with_check = 'true');
     ```
   - **`pg_class` (Views):** confirmar `security_invoker=true` em todas as views de `public`.
     ```sql
     SELECT c.relname, c.reloptions
     FROM pg_class c
     JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relkind = 'v';
     ```
   - **`pg_proc` (Funções `SECURITY DEFINER`):** confirmar `search_path=public` em `proconfig` e ausência de `EXECUTE` para `PUBLIC`/`anon` em `proacl`.
     ```sql
     SELECT p.proname, p.prosecdef, p.proconfig
     FROM pg_proc p
     JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.prosecdef = true;
     ```
3. **Recarregar o cache do PostgREST:**
   ```sql
   NOTIFY pgrst, 'reload schema';
   ```
