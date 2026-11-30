-- ============================================================================
-- MIGRAÇÃO: Vincular ordens_servico_pracas ao ID da praça (localizacao_pracas)
-- Execute este script no SQL Editor do Supabase.
-- ============================================================================

-- 1. Adiciona a coluna praca_id referenciando localizacao_pracas(id)
ALTER TABLE public.ordens_servico_pracas
ADD COLUMN IF NOT EXISTS praca_id BIGINT REFERENCES public.localizacao_pracas(id) ON DELETE SET NULL;

-- 2. Índice para performance nas atualizações e consultas por praca_id
CREATE INDEX IF NOT EXISTS idx_ordens_servico_pracas_praca_id
ON public.ordens_servico_pracas(praca_id);

-- 3. Preenche praca_id nas OS existentes comparando pelo nome atual da praça
UPDATE public.ordens_servico_pracas osp
SET praca_id = lp.id
FROM public.localizacao_pracas lp
WHERE osp.praca_id IS NULL
  AND LOWER(TRIM(osp.praca_nome)) = LOWER(TRIM(lp."Nome/Endereço"));

-- 4. Função + Trigger para manter praca_nome sincronizado automaticamente
--    sempre que o nome da praça for alterado em localizacao_pracas
CREATE OR REPLACE FUNCTION public.sincronizar_nome_praca_nas_os()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW."Nome/Endereço" IS DISTINCT FROM OLD."Nome/Endereço" THEN
        UPDATE public.ordens_servico_pracas
        SET praca_nome = NEW."Nome/Endereço"
        WHERE praca_id = NEW.id;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_sincronizar_nome_praca_os ON public.localizacao_pracas;

CREATE TRIGGER trg_sincronizar_nome_praca_os
AFTER UPDATE OF "Nome/Endereço" ON public.localizacao_pracas
FOR EACH ROW
EXECUTE FUNCTION public.sincronizar_nome_praca_nas_os();
