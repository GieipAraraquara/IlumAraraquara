# Regras de Engenharia e Segurança — Sistema OS

## 1. Leitura Obrigatória Antes de Alterar Banco, Backend ou Queries
- **Banco de Dados, RLS, Triggers, Views, RPCs e `api/`:** leia obrigatoriamente [docs/REGRAS_SEGURANCA_BANCO_RLS.md](docs/REGRAS_SEGURANCA_BANCO_RLS.md) antes de criar ou modificar qualquer migração SQL (`scripts/sql/`), política RLS, view, trigger, função PostgreSQL ou endpoint em `api/` / `servidor.js`.
- **Consultas Supabase/PostgREST e UI:** siga também [docs/INSTRUCOES_SUPABASE_EGRESS.md](docs/INSTRUCOES_SUPABASE_EGRESS.md) (sem `.select('*')` irrestrito, chunks de 50 no `.in()`, cache-busting `?v=XX`), [docs/DESIGN.md](docs/DESIGN.md), [docs/PADRAO_MOBILE.md](docs/PADRAO_MOBILE.md), [docs/PADRAO_MODAIS_E_ZINDEX.md](docs/PADRAO_MODAIS_E_ZINDEX.md) e [docs/BOAS_PRATICAS_TABELAS_FILTROS.md](docs/BOAS_PRATICAS_TABELAS_FILTROS.md); após alterações de UI/CSS, execute `npm run build:css`, `node scripts/audit-design.js` e `node scripts/audit-mobile.js`.

## 2. Proibições Absolutas de Segurança
1. **NUNCA** crie tabela no schema `public` com RLS desabilitado (`ENABLE ROW LEVEL SECURITY` é obrigatório) ou sem `REVOKE ALL ON TABLE ... FROM anon`.
2. **NUNCA** crie políticas RLS com `TO public` nem com `USING (true)` / `WITH CHECK (true)` para escrita ou leitura de dados sensíveis; use sempre `TO authenticated` com `public.fn_is_admin()`, `public.fn_has_role(...)` ou `public.fn_is_active_user()`.
3. **NUNCA** crie ou recrie uma View em `public` sem `WITH (security_invoker = true)` (ou `ALTER VIEW ... SET (security_invoker = true)`).
4. **NUNCA** crie função `SECURITY DEFINER` sem: (a) `SET search_path = public`, (b) validação explícita de papel (`fn_has_role` / `fn_is_admin`) no início do corpo e (c) `REVOKE ALL ... FROM PUBLIC, anon` + `GRANT EXECUTE ... TO authenticated, service_role`.
5. **NUNCA** confie em `user_metadata` ou `raw_user_meta_data` para decisões de autorização no banco ou em `api/`. O papel canônico vem exclusivamente de `public.profiles` (`ativo = true` e `status NOT IN ('pendente', 'bloqueado')`), exceto sessão anônima controlada (`is_anonymous = true` -> `'cidadao'`).
6. **NUNCA** deixe tabelas compartilhadas entre perfis (`ordens_servico`, `ordens_servico_pracas`, `fechamentos_os`, `solicitacoes_prorrogacao`, `profiles`, `push_subscriptions` e novas tabelas multi-perfil) sem trigger `BEFORE INSERT OR UPDATE` protegendo colunas sensíveis e transições de status.
7. **NUNCA** remova ou contorne a trava irreversível de pagamento (`scripts/sql/01_trava_irreversivel_os_medicao.sql`) nem habilite `UPDATE`/`DELETE` em `logs_protocolos` (estritamente *append-only*).
8. **NUNCA** inclua segredos, senhas, tokens JWT, chaves `service_role` ou fallbacks hardcoded (ex.: `SUPABASE_SERVICE_ROLE_KEY`, `GOVBR_CLIENT_SECRET`, `GEMINI_API_KEY`) em código (`api/`, `servidor.js`, `scripts/`), logs ou documentação.

## 3. Fluxo Obrigatório Pós-Migração SQL
1. Ao adicionar nova tabela, view, trigger ou RPC, atualize e execute `scripts/sql/14_testes_auditoria_seguranca_rls.sql` no PostgreSQL e confirme 100% de aprovação.
2. Valide `pg_tables` (`rowsecurity = true`), `pg_policies` (zero `TO public`), `pg_class` (`security_invoker=true` nas views) e `pg_proc` (`search_path=public` em `SECURITY DEFINER`).
3. Execute `NOTIFY pgrst, 'reload schema';` após alterações estruturais.

## 4. Configuração de Cliente e Segredos
- Mantenha `js/config/supabaseClient.js` alinhado apenas com chaves públicas (`anon` / publishable) e alternância explícita `LOCAL` / `ONLINE`.
- **NUNCA** versione `.env`, `push_subscriptions.json` ou chaves `service_role` no Git (mantenha-os fora do repositório / no `.gitignore`).
