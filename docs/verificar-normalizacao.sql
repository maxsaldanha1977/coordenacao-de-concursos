-- PostgreSQL. Execute no banco da aplicação. Somente contagens, sem dados pessoais.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '30s';
SET LOCAL search_path = public, pg_catalog;

SELECT contype, count(*) AS quantidade, count(*) FILTER (WHERE NOT convalidated) AS nao_validadas
FROM pg_constraint WHERE connamespace = 'public'::regnamespace GROUP BY contype;

SELECT 'Andares' AS grupo, count(*) AS total, count(b.id) AS com_predio,
  count(*) FILTER (WHERE b."venueId" <> f."venueId") AS unidade_divergente
FROM "Floor" f LEFT JOIN "Building" b ON b.id = f."buildingId";

SELECT 'Ambientes', count(*) AS total, count(t.id) AS com_setor,
  count(*) FILTER (WHERE t."floorId" <> s."floorId") AS andar_divergente
FROM "Space" s LEFT JOIN "Sector" t ON t.id = s."sectorId";

SELECT 'Alocações', count(*) AS total,
  count(*) FILTER (WHERE p."eventId" <> v."eventId" OR p."eventId" <> j."eventId") AS evento_divergente,
  count(*) FILTER (WHERE a."additionalTime" <> s."hasAdditionalTime") AS adicional_divergente,
  count(*) FILTER (WHERE a."additionalTime" AND a."additionalPayAmount" IS NULL) AS sem_valor_adicional
FROM "Assignment" a JOIN "Participation" p ON p.id = a."participationId"
JOIN "JobFunction" j ON j.id = a."functionId" JOIN "Space" s ON s.id = a."spaceId"
JOIN "Floor" f ON f.id = s."floorId" JOIN "Venue" v ON v.id = f."venueId";

SELECT 'Ambientes acima da capacidade', count(*) FROM "Space" s
WHERE (SELECT count(*) FROM "Assignment" a WHERE a."spaceId" = s.id) > s."requiredStaff";

SELECT 'Funções', count(*) AS total, count(c.id) AS com_catalogo,
  count(*) FILTER (WHERE j.name <> c.name) AS nomes_distintos,
  count(*) FILTER (WHERE c."coordinatorId" <> e."coordinatorId") AS coordenador_divergente,
  count(*) FILTER (WHERE j."rpaFirstAmount" IS NOT NULL AND j."rpaFirstPercent" IS NOT NULL) AS dois_criterios
FROM "JobFunction" j JOIN "Event" e ON e.id = j."eventId"
LEFT JOIN "CoordinatorFunction" c ON c.id = j."coordinatorFunctionId";

SELECT 'Pares evento/função de catálogo repetidos', count(*) FROM (
  SELECT 1 FROM "JobFunction" WHERE "coordinatorFunctionId" IS NOT NULL
  GROUP BY "eventId", "coordinatorFunctionId" HAVING count(*) > 1
) d;

WITH assistants AS (
  SELECT a.*, p.id AS member, j."eventId" AS job_event,
    ARRAY(SELECT af."floorId" FROM "EventAssistantFloor" af
          WHERE af."eventId" = a."eventId" AND af."userId" = a."userId") AS floors
  FROM "EventAssistant" a LEFT JOIN "Participation" p USING ("eventId", "userId")
  LEFT JOIN "JobFunction" j ON j.id = a."functionId"
)
SELECT 'Assistentes', count(*) AS total, count(*) FILTER (WHERE "allFloors") AS todos,
  count(*) FILTER (WHERE member IS NULL) AS sem_participacao,
  count(*) FILTER (WHERE job_event <> "eventId") AS funcao_de_outro_evento,
  count(*) FILTER (WHERE "allFloors" AND ("floorId" IS NOT NULL OR cardinality(floors)>0)) AS escopo_contraditorio,
  count(*) FILTER (WHERE "floorId" IS NOT NULL AND NOT ("floorId" = ANY(floors))) AS andar_fora_da_lista,
  count(*) FILTER (WHERE NOT "allFloors" AND "floorId" IS NULL AND cardinality(floors)=0) AS sem_andar
FROM assistants;

SELECT 'Mensalidades', count(*) AS total,
  count(*) FILTER (WHERE "periodStart" <> date_trunc('month',"periodStart")
    OR "periodEnd" <> "periodStart" + interval '1 month') AS periodo_irregular,
  count(*) FILTER (WHERE amount <= 0) AS valor_invalido
FROM "SubscriptionInvoice";

SELECT 'Coordenadores', count(*) AS total,
  count(*) FILTER (WHERE u."subscriptionPaidUntil" IS DISTINCT FROM
    (SELECT max(i."periodEnd") FROM "SubscriptionInvoice" i
     WHERE i."coordinatorId" = u.id AND i."paidAt" IS NOT NULL)) AS cobertura_divergente
FROM "User" u WHERE u.role = 'COORDENADOR';

SELECT 'Notificações', count(*) AS total,
  count(*) FILTER (WHERE e.id IS NULL) AS sem_evento,
  count(*) FILTER (WHERE u.id IS NULL) AS sem_usuario
FROM "NotificationDelivery" n LEFT JOIN "Event" e ON e.id = n."eventId"
LEFT JOIN "User" u ON u.id = n."userId";

SELECT 'E-mails repetidos após normalização', count(*) FROM (
  SELECT 1 FROM "User" GROUP BY lower(trim(email)) HAVING count(*) > 1
) d;

SELECT 'CPFs repetidos após normalização', count(*) FROM (
  SELECT 1 FROM "User" WHERE cpf IS NOT NULL
  GROUP BY regexp_replace(cpf, '[^0-9]', '', 'g') HAVING count(*) > 1
) d;

SELECT 'Participações', count(*) AS total,
  count(*) FILTER (WHERE p."paymentDone" AND p."paymentSnapshot" IS NULL) AS pagamentos_sem_retrato,
  count(*) FILTER (WHERE p."eventId" <> j."eventId") AS convite_de_outro_evento
FROM "Participation" p LEFT JOIN "JobFunction" j ON j.id = p."invitedFunctionId";
SELECT 'Representantes de outra coordenação', count(*)
FROM "EventBoardMember" b JOIN "Event" e ON e.id = b."eventId"
JOIN "User" u ON u.id = b."userId"
WHERE e."coordinatorId" IS DISTINCT FROM u."boardCoordinatorId";

SELECT 'Salas de coordenação de outro evento', count(*)
FROM "Event" e JOIN "Space" s ON s.id = e."coordinatorSpaceId"
JOIN "Floor" f ON f.id = s."floorId" JOIN "Venue" v ON v.id = f."venueId"
WHERE v."eventId" <> e.id;

SELECT 'Eventos com dias adicionais', count(*) FROM "Event"
WHERE jsonb_typeof("scheduleDetails"->'additionalDays') = 'array'
  AND "scheduleDetails"->'additionalDays' <> '[]'::jsonb;

-- Índices com as mesmas colunas são candidatos a revisão, não necessariamente equivalentes.
SELECT a.indrelid::regclass AS tabela, a.indexrelid::regclass AS indice_a, b.indexrelid::regclass AS indice_b
FROM pg_index a JOIN pg_index b ON a.indrelid = b.indrelid AND a.indkey = b.indkey AND a.indexrelid < b.indexrelid
JOIN pg_class c ON c.oid = a.indrelid WHERE c.relnamespace = 'public'::regnamespace;
ROLLBACK;
