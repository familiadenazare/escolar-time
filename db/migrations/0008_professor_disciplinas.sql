-- Vínculo professor ↔ disciplina: quais disciplinas cada professor leciona (habilitação).
-- É esta lista que aparece ao escolher o professor de uma disciplina na montagem da turma
-- e no Mapa. Nasce preenchida com o que já existe nas atribuições (todos os anos); daí em
-- diante, atribuir um professor a uma disciplina também cria o vínculo.

CREATE TABLE teacher_subjects (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL REFERENCES tenants(id),
  teacher_id uuid NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
  subject_id uuid NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT teacher_subjects_teacher_subject_key UNIQUE (teacher_id, subject_id)
);
CREATE INDEX idx_teacher_subjects_subject ON teacher_subjects (subject_id);
CREATE INDEX idx_teacher_subjects_teacher ON teacher_subjects (teacher_id);

CREATE TRIGGER teacher_subjects_audit AFTER INSERT OR UPDATE OR DELETE ON teacher_subjects
  FOR EACH ROW EXECUTE FUNCTION audit_row_change();

INSERT INTO teacher_subjects (tenant_id, teacher_id, subject_id)
SELECT DISTINCT t.tenant_id, ta.teacher_id, cs.subject_id
  FROM teaching_assignments ta
  JOIN class_subjects cs ON cs.id = ta.class_subject_id
  JOIN teachers t ON t.id = ta.teacher_id
ON CONFLICT DO NOTHING;
