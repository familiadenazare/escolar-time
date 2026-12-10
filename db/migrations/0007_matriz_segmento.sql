-- Matriz curricular do segmento: as disciplinas e a carga semanal padrão de cada segmento
-- (Português 5, Matemática 5, …). Ao montar uma turma, "aplicar a matriz" preenche as
-- disciplinas da turma de uma vez; depois só falta escolher os professores.

CREATE TABLE segment_subjects (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           uuid    NOT NULL REFERENCES tenants(id),
  segment_id          uuid    NOT NULL REFERENCES segments(id) ON DELETE CASCADE,
  subject_id          uuid    NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  weekly_lessons      int     NOT NULL CHECK (weekly_lessons BETWEEN 1 AND 40),
  allow_double_lesson boolean NOT NULL DEFAULT false,
  sort_order          int     NOT NULL DEFAULT 0,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT segment_subjects_segment_subject_key UNIQUE (segment_id, subject_id)
);
CREATE INDEX idx_segment_subjects_segment ON segment_subjects (segment_id);

CREATE TRIGGER segment_subjects_updated_at BEFORE UPDATE ON segment_subjects
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER segment_subjects_audit AFTER INSERT OR UPDATE OR DELETE ON segment_subjects
  FOR EACH ROW EXECUTE FUNCTION audit_row_change();
