-- Estúdio de horários: rascunhos montados à mão (arrastando as aulas), com autosave.
--
--   * generated_schedules.status ganha DRAFT: um rascunho em edição no Estúdio. Ele não
--     aparece entre os horários concluídos; ao "publicar" vira COMPLETED.
--   * generated_schedules.parent_id: de qual horário o rascunho partiu (cópia das aulas),
--     ou nulo quando começou do zero. Ao publicar substituindo o original, o original vai
--     para o histórico de apagados com replaced_by apontando para o publicado.
--   * schedule_entries.locked já existia; o Estúdio passa a gravá-la (aula fixada).

ALTER TABLE generated_schedules DROP CONSTRAINT IF EXISTS generated_schedules_status_check;
ALTER TABLE generated_schedules
  ADD CONSTRAINT generated_schedules_status_check
  CHECK (status IN ('GENERATING', 'COMPLETED', 'FAILED', 'DRAFT'));

ALTER TABLE generated_schedules ADD COLUMN parent_id uuid REFERENCES generated_schedules(id);
CREATE INDEX idx_generated_schedules_parent ON generated_schedules (parent_id) WHERE parent_id IS NOT NULL;
