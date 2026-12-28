-- ============================================================================
-- 08_sla_contratual_feriados.sql
-- Reestruturação do SLA contratual (Itens 7.1.1 Rotina, 7.1.2 Corretivos,
-- 7.1.3 Emergência) + lista de feriados (nacionais e municipais) para contagem
-- real de dias úteis com vencimento no fim do dia útil (23:59:59).
-- ============================================================================

ALTER TABLE public.configuracoes_sistema
    ADD COLUMN IF NOT EXISTS prazo_corretivo_dias INTEGER DEFAULT 2,
    ADD COLUMN IF NOT EXISTS prazo_rotina_dias INTEGER DEFAULT 7,
    ADD COLUMN IF NOT EXISTS prazo_emergencia_dias INTEGER DEFAULT 2,
    ADD COLUMN IF NOT EXISTS tipo_contagem_corretivo TEXT DEFAULT 'uteis',
    ADD COLUMN IF NOT EXISTS tipo_contagem_emergencia TEXT DEFAULT 'uteis',
    ADD COLUMN IF NOT EXISTS tipo_contagem_rotina TEXT DEFAULT 'uteis',
    ADD COLUMN IF NOT EXISTS emergencia_usar_prazo_corretivo BOOLEAN DEFAULT true,
    ADD COLUMN IF NOT EXISTS alerta_vencimento_horas INTEGER DEFAULT 24,
    ADD COLUMN IF NOT EXISTS feriados_sla JSONB DEFAULT '[]'::jsonb;

-- Atualiza defaults contratuais na linha principal (id = 1) caso ainda não preenchidos
UPDATE public.configuracoes_sistema
SET
    prazo_corretivo_dias = COALESCE(prazo_corretivo_dias, 2),
    prazo_rotina_dias = COALESCE(prazo_rotina_dias, 7),
    prazo_emergencia_dias = COALESCE(prazo_emergencia_dias, 2),
    tipo_contagem_corretivo = COALESCE(tipo_contagem_corretivo, tipo_contagem_prazo, 'uteis'),
    tipo_contagem_emergencia = COALESCE(tipo_contagem_emergencia, tipo_contagem_prazo, 'uteis'),
    tipo_contagem_rotina = COALESCE(tipo_contagem_rotina, tipo_contagem_prazo, 'uteis'),
    emergencia_usar_prazo_corretivo = COALESCE(emergencia_usar_prazo_corretivo, false),
    tipo_contagem_prazo = 'uteis',
    alerta_vencimento_horas = COALESCE(alerta_vencimento_horas, 24),
    alerta_critico_horas = COALESCE(alerta_critico_horas, 6),
    prazo_normal_dias = COALESCE(prazo_corretivo_dias, 2),
    prazo_baixa_prioridade_dias = COALESCE(prazo_rotina_dias, 7),
    feriados_sla = CASE
        WHEN feriados_sla IS NULL OR feriados_sla = '[]'::jsonb THEN
            '[
                {"data": "01-01", "descricao": "Confraternização Universal", "recorrente": true},
                {"data": "04-21", "descricao": "Tiradentes", "recorrente": true},
                {"data": "05-01", "descricao": "Dia do Trabalhador", "recorrente": true},
                {"data": "07-09", "descricao": "Revolução Constitucionalista (SP)", "recorrente": true},
                {"data": "08-22", "descricao": "Aniversário de Araraquara", "recorrente": true},
                {"data": "09-07", "descricao": "Independência do Brasil", "recorrente": true},
                {"data": "10-12", "descricao": "Nossa Senhora Aparecida", "recorrente": true},
                {"data": "11-02", "descricao": "Finados", "recorrente": true},
                {"data": "11-15", "descricao": "Proclamação da República", "recorrente": true},
                {"data": "11-20", "descricao": "Dia da Consciência Negra", "recorrente": true},
                {"data": "12-25", "descricao": "Natal", "recorrente": true}
            ]'::jsonb
        ELSE feriados_sla
    END
WHERE id = 1;

NOTIFY pgrst, 'reload schema';
