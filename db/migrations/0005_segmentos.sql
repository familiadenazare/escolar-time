-- Segmentos (Educação Infantil, Fundamental I, Fundamental II, Ensino Médio).
--
-- A turma passa a ter um segmento: é por ele que a tela de Cadastros agrupa as
-- turmas dentro de cada unidade e filtra disciplinas e professores. A lista é
-- global (a mesma nas duas unidades); a árvore mostra em cada unidade só os
-- segmentos que têm turma lá.
--
-- As turmas que já existem recebem o segmento pelo nome ("3º Ano A" →
-- Fundamental I, "1 SERIE EM" → Ensino Médio). O que não casar fica sem
-- segmento, em destaque na tela para a coordenação arrumar.

CREATE TABLE segments (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid        NOT NULL REFERENCES tenants(id),
  name       text        NOT NULL,
  code       text        NOT NULL,
  color      text        NOT NULL DEFAULT '#212F5C',
  sort_order int         NOT NULL DEFAULT 0,
  active     boolean     NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT segments_tenant_id_code_key UNIQUE (tenant_id, code)
);
CREATE INDEX idx_segments_tenant_id ON segments (tenant_id);

CREATE TRIGGER segments_updated_at BEFORE UPDATE ON segments
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER segments_audit AFTER INSERT OR UPDATE OR DELETE ON segments
  FOR EACH ROW EXECUTE FUNCTION audit_row_change();

ALTER TABLE class_groups
  ADD COLUMN segment_id uuid REFERENCES segments(id) ON DELETE SET NULL;
CREATE INDEX idx_class_groups_segment_id ON class_groups (segment_id);

-- Segmentos padrão em cada instituição.
INSERT INTO segments (tenant_id, name, code, color, sort_order)
SELECT t.id, s.name, s.code, s.color, s.sort_order
  FROM tenants t
 CROSS JOIN (VALUES
   ('Educação Infantil', 'EI', '#27805A', 1),
   ('Fundamental I',     'F1', '#D6A542', 2),
   ('Fundamental II',    'F2', '#048BA8', 3),
   ('Ensino Médio',      'EM', '#212F5C', 4)
 ) AS s(name, code, color, sort_order);

-- Classificação das turmas existentes pelo nome, sem poluir o Histórico.
ALTER TABLE class_groups DISABLE TRIGGER class_groups_audit;
ALTER TABLE class_groups DISABLE TRIGGER class_groups_updated_at;

UPDATE class_groups cg
   SET segment_id = (
     SELECT s.id FROM segments s
      WHERE s.tenant_id = cg.tenant_id
        AND s.code = CASE
          -- "Infantil 4", "Maternal", "Jardim", "Pré I"
          WHEN lower(cg.name) ~ '(infantil|maternal|jardim|ber[cç]|pr[eé]\s*[iv0-9]|\bpr[eé]\b)' THEN 'EI'
          -- "1 SERIE EM", "3ª Série", "EM A"
          WHEN lower(cg.name) ~ '(s[eé]rie|\bem\b|m[eé]dio)' THEN 'EM'
          -- "1º Ano A" … "5º Ano"
          WHEN lower(cg.name) ~ '^\s*[1-5]\s*[ºo°]?\s*ano' THEN 'F1'
          -- "6º Ano" … "9º Ano"
          WHEN lower(cg.name) ~ '^\s*[6-9]\s*[ºo°]?\s*ano' THEN 'F2'
        END
   )
 WHERE cg.segment_id IS NULL;

ALTER TABLE class_groups ENABLE TRIGGER class_groups_audit;
ALTER TABLE class_groups ENABLE TRIGGER class_groups_updated_at;
