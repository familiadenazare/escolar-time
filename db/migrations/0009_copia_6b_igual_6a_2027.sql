-- Dado, não estrutura: a pedido da direção (10/12/2026), o 6º Ano B de 2027 fica igual ao
-- 6º Ano A de 2027 em disciplinas, carga, aula dupla, professores e regente — mesma regra do
-- botão "Copiar tudo de outra turma" (src/lib/copy-class.ts). A grade só é copiada se o
-- 6º B não tiver grade ativa na mesma vigência. Nada que esteja em horário gravado é apagado.
--
-- Travas: só age se houver exatamente um "6º Ano A" e um "6º Ano B" ativos em 2027 na mesma
-- unidade; qualquer erro é engolido (vira aviso) para nunca impedir o app de subir.
-- As mudanças aparecem no Histórico como "Sistema".

DO $$
DECLARE
  t record;
  a uuid;
  b uuid;
  a_name text;
  b_name text;
  b_unit uuid;
  n int;
  g record;
  new_grid uuid;
BEGIN
  FOR t IN SELECT id FROM tenants LOOP
    BEGIN
      SELECT count(*) INTO n FROM class_groups
       WHERE tenant_id = t.id AND year = 2027 AND active AND lower(btrim(name)) ~ '^6\S{0,2}\s*ano\s+a$';
      IF n <> 1 THEN CONTINUE; END IF;
      SELECT count(*) INTO n FROM class_groups
       WHERE tenant_id = t.id AND year = 2027 AND active AND lower(btrim(name)) ~ '^6\S{0,2}\s*ano\s+b$';
      IF n <> 1 THEN CONTINUE; END IF;

      SELECT id, name INTO a, a_name FROM class_groups
       WHERE tenant_id = t.id AND year = 2027 AND active AND lower(btrim(name)) ~ '^6\S{0,2}\s*ano\s+a$';
      SELECT id, name, school_unit_id INTO b, b_name, b_unit FROM class_groups
       WHERE tenant_id = t.id AND year = 2027 AND active AND lower(btrim(name)) ~ '^6\S{0,2}\s*ano\s+b$';
      IF (SELECT school_unit_id FROM class_groups WHERE id = a) <> b_unit THEN CONTINUE; END IF;

      -- Disciplinas: carga e aula dupla iguais; acrescenta as que faltam.
      UPDATE class_subjects tcs SET weekly_lessons = s.weekly_lessons, allow_double_lesson = s.allow_double_lesson
        FROM class_subjects s
       WHERE tcs.class_group_id = b AND s.class_group_id = a AND s.subject_id = tcs.subject_id
         AND (tcs.weekly_lessons <> s.weekly_lessons OR tcs.allow_double_lesson <> s.allow_double_lesson);
      INSERT INTO class_subjects (class_group_id, subject_id, weekly_lessons, allow_double_lesson)
      SELECT b, s.subject_id, s.weekly_lessons, s.allow_double_lesson FROM class_subjects s
       WHERE s.class_group_id = a
         AND NOT EXISTS (SELECT 1 FROM class_subjects x WHERE x.class_group_id = b AND x.subject_id = s.subject_id);

      -- Tira as que o 6º A não tem (menos as que estão em horário gravado).
      DELETE FROM class_subjects tcs
       WHERE tcs.class_group_id = b
         AND NOT EXISTS (SELECT 1 FROM class_subjects s WHERE s.class_group_id = a AND s.subject_id = tcs.subject_id)
         AND NOT EXISTS (SELECT 1 FROM teaching_assignments ta JOIN schedule_entries e ON e.teaching_assignment_id = ta.id
                          WHERE ta.class_subject_id = tcs.id);

      -- Professores iguais (e o vínculo professor–disciplina).
      INSERT INTO teaching_assignments (class_subject_id, teacher_id)
      SELECT tcs.id, ta.teacher_id
        FROM class_subjects s
        JOIN teaching_assignments ta ON ta.class_subject_id = s.id
        JOIN class_subjects tcs ON tcs.class_group_id = b AND tcs.subject_id = s.subject_id
       WHERE s.class_group_id = a
      ON CONFLICT (class_subject_id) DO UPDATE SET teacher_id = EXCLUDED.teacher_id
        WHERE teaching_assignments.teacher_id IS DISTINCT FROM EXCLUDED.teacher_id;
      INSERT INTO teacher_subjects (tenant_id, teacher_id, subject_id)
      SELECT t.id, ta.teacher_id, s.subject_id FROM class_subjects s JOIN teaching_assignments ta ON ta.class_subject_id = s.id
       WHERE s.class_group_id = a
      ON CONFLICT DO NOTHING;
      DELETE FROM teaching_assignments ta USING class_subjects tcs, class_subjects s
       WHERE ta.class_subject_id = tcs.id AND tcs.class_group_id = b
         AND s.class_group_id = a AND s.subject_id = tcs.subject_id
         AND NOT EXISTS (SELECT 1 FROM teaching_assignments x WHERE x.class_subject_id = s.id)
         AND NOT EXISTS (SELECT 1 FROM schedule_entries e WHERE e.teaching_assignment_id = ta.id);

      -- Regente igual.
      UPDATE class_groups SET homeroom_teacher_id = (SELECT homeroom_teacher_id FROM class_groups WHERE id = a)
       WHERE id = b AND homeroom_teacher_id IS DISTINCT FROM (SELECT homeroom_teacher_id FROM class_groups WHERE id = a);

      -- Grade: só se o 6º B não tiver grade ativa na vigência da grade do 6º A.
      SELECT id, name, shift, start_time, days_of_week, vigencia INTO g FROM time_grids
       WHERE class_group_id = a AND active ORDER BY vigencia DESC NULLS LAST LIMIT 1;
      IF FOUND AND NOT EXISTS (SELECT 1 FROM time_grids WHERE class_group_id = b AND active AND vigencia IS NOT DISTINCT FROM g.vigencia) THEN
        INSERT INTO time_grids (tenant_id, school_unit_id, class_group_id, name, shift, start_time, days_of_week, vigencia, active)
        VALUES (t.id, b_unit, b, replace(g.name, a_name, b_name), g.shift, g.start_time, g.days_of_week, g.vigencia, true)
        RETURNING id INTO new_grid;
        INSERT INTO time_slots (time_grid_id, day_of_week, slot_order, duration_minutes, start_time, end_time, type, label)
        SELECT new_grid, day_of_week, slot_order, duration_minutes, start_time, end_time, type, label FROM time_slots WHERE time_grid_id = g.id;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'copia 6B=6A 2027 ignorada no tenant %: %', t.id, SQLERRM;
    END;
  END LOOP;
END $$;
