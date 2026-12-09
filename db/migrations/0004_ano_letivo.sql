-- Ano letivo: turmas, disciplinas da turma, atribuições, grades e horários
-- gerados passam a ser vistos ano a ano.
--
-- A turma já guardava o ano (class_groups.year). O que faltava:
--   * academic_years: a lista de anos do colégio e a situação de cada um
--     (em planejamento, em curso, encerrado). É dela que sai o seletor de ano
--     do menu e o ano aberto por padrão (o "em curso").
--   * class_groups.source_class_group_id: de qual turma do ano anterior esta
--     foi copiada ("Preparar ano letivo"), para o histórico ano a ano.
--   * generated_schedules.academic_year: o horário gerado pertence ao ano das
--     turmas que ele aloca; a lista de horários e a geração passam a ser por ano.
--
-- Nada é apagado nem movido: preparar 2027 cria cópias novas e deixa 2026 como
-- estava, com os horários gerados e os diários apontando para as turmas de 2026.

-- ---------------------------------------------------------------------------
-- 1. academic_years
-- ---------------------------------------------------------------------------
CREATE TABLE academic_years (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid        NOT NULL REFERENCES tenants(id),
  year        int         NOT NULL CHECK (year BETWEEN 2000 AND 2100),
  status      text        NOT NULL DEFAULT 'PLANEJAMENTO'
                          CHECK (status IN ('PLANEJAMENTO', 'EM_CURSO', 'ENCERRADO')),
  -- Ano de onde a estrutura foi copiada; nulo = montado do zero.
  copied_from int,
  -- Rótulo no Histórico (o trigger de auditoria usa a coluna "name").
  name        text        GENERATED ALWAYS AS ('Ano letivo ' || year::text) STORED,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT academic_years_tenant_year_key UNIQUE (tenant_id, year)
);

-- Anos que já têm turmas: o ano corrente fica "em curso", os anteriores
-- "encerrados" e os seguintes "em planejamento".
INSERT INTO academic_years (tenant_id, year, status)
SELECT DISTINCT cg.tenant_id, cg.year,
       CASE
         WHEN cg.year < extract(year FROM now())::int THEN 'ENCERRADO'
         WHEN cg.year = extract(year FROM now())::int THEN 'EM_CURSO'
         ELSE 'PLANEJAMENTO'
       END
  FROM class_groups cg
ON CONFLICT (tenant_id, year) DO NOTHING;

CREATE TRIGGER academic_years_updated_at BEFORE UPDATE ON academic_years
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER academic_years_audit AFTER INSERT OR UPDATE OR DELETE ON academic_years
  FOR EACH ROW EXECUTE FUNCTION audit_row_change();

-- ---------------------------------------------------------------------------
-- 2. Turma copiada de outra (ano anterior)
-- ---------------------------------------------------------------------------
ALTER TABLE class_groups
  ADD COLUMN source_class_group_id uuid REFERENCES class_groups(id) ON DELETE SET NULL;

CREATE INDEX idx_class_groups_tenant_year ON class_groups (tenant_id, year);

-- ---------------------------------------------------------------------------
-- 3. Ano do horário gerado
-- ---------------------------------------------------------------------------
ALTER TABLE generated_schedules ADD COLUMN academic_year int;

-- Preenche os horários que já existem sem poluir o Histórico nem mexer em
-- updated_at: o ano é o das turmas que o horário aloca; sem aulas, o ano em
-- que ele foi criado.
ALTER TABLE generated_schedules DISABLE TRIGGER generated_schedules_audit;
ALTER TABLE generated_schedules DISABLE TRIGGER generated_schedules_updated_at;

UPDATE generated_schedules g
   SET academic_year = sub.year
  FROM (
    SELECT se.generated_schedule_id AS id, max(cg.year) AS year
      FROM schedule_entries se
      JOIN teaching_assignments ta ON ta.id = se.teaching_assignment_id
      JOIN class_subjects cs       ON cs.id = ta.class_subject_id
      JOIN class_groups cg         ON cg.id = cs.class_group_id
     GROUP BY se.generated_schedule_id
  ) sub
 WHERE sub.id = g.id;

UPDATE generated_schedules
   SET academic_year = extract(year FROM created_at)::int
 WHERE academic_year IS NULL;

ALTER TABLE generated_schedules ENABLE TRIGGER generated_schedules_audit;
ALTER TABLE generated_schedules ENABLE TRIGGER generated_schedules_updated_at;

CREATE INDEX idx_generated_schedules_tenant_year ON generated_schedules (tenant_id, academic_year);
