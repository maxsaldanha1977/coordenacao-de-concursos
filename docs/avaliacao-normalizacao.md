# Avaliação da normalização do banco de dados

## Alterações após a avaliação

A [migração](../backend/prisma/migrations/20261231010000_normalization/migration.sql) transfere andares e dias adicionais para tabelas de associação e remove os valores derivados de tempo adicional e validade. O ambiente define o tempo adicional. A competência paga define o fim exclusivo da cobertura, e o acesso continua verificando o mês vigente. A data principal permanece em Event e os turnos continuam em JSON por dia. Os nomes das funções no evento e os retratos financeiros preservam o histórico.

As chaves compostas validam prédio e setor quando informados. Uma função do catálogo só pode aparecer uma vez por evento. O banco verifica o evento ao gravar uma alocação e exclui notificações junto com o evento ou usuário. O [roteiro de conferência](verificar-normalizacao.sql) corresponde ao novo esquema.

## Diagnóstico anterior à migração

Em 30/12/2026, foram examinados o PostgreSQL 16 local (banco concursos, esquema public), o [modelo Prisma](../backend/prisma/schema.prisma) e os caminhos de gravação e consulta da revisão 6212fac. As consultas usaram transações somente leitura. O [roteiro SQL](verificar-normalizacao.sql) permite repetir as verificações com resultados agregados.

## Conclusão

O modelo separa bem cadastros, eventos, alocações e lançamentos, mas há dependências que impedem classificá-lo integralmente em terceira forma normal. O risco mais imediato é manter o mesmo fato em dois caminhos de escrita. As verificações não encontraram divergências nos dados examinados. A amostra é pequena e não representa necessariamente a produção.

| Forma | Avaliação |
| --- | --- |
| 1FN | As entidades e associações têm chaves e colunas tipadas. Há 10 colunas JSONB. Um documento não implica por si só uma violação. Avaliar a decomposição quando seus elementos têm identidade, restrições e consultas próprias. |
| 2FN | As tabelas de vínculo separam bem relações muitos para muitos. Em SubscriptionInvoice, pela regra mensal atual, periodStart determina periodEnd sem precisar de coordinatorId, parte restante da chave candidata composta. A chave artificial id não elimina essa dependência parcial. |
| 3FN | Em Assignment, spaceId determina additionalTime pela regra atual. Também há dependências condicionais em Floor, Space e JobFunction quando as referências opcionais estão preenchidas. |
| Integridade | 33 tabelas, 33 chaves primárias, 44 chaves estrangeiras validadas e um CHECK explícito, sobre o valor de OperatingExpense. Chaves estrangeiras independentes não asseguram que dois registros pertençam ao mesmo evento. |

## Evidências e prioridades

1. **Alta — funções por evento.** Das 51 funções, todas tinham catálogo e o mesmo nome da origem. Nenhum par evento/função de catálogo repetido. O [serviço](../backend/src/services/events.service.ts) consulta o par antes da criação, mas duas gravações concorrentes podem passar nessa verificação. Adicionar unicidade em (eventId, coordinatorFunctionId) após verificar duplicatas em cada base. Tratar o conflito na API e preservar linhas legadas sem catálogo. A [criação](../backend/src/repositories/event-functions.repository.ts) copia o nome e a [sincronização](../backend/src/repositories/shared.repository.ts) atualiza apenas active. Definir se renomear o catálogo deve atualizar o evento. Se o nome for histórico, documentar o momento da captura. Caso contrário, ler do catálogo com alternativa para vínculos nulos. Preservar a remuneração específica do evento.
2. **Alta — hierarquia do local.** Nos 7 andares com prédio, Building determina venueId. Nos 29 ambientes com setor, Sector determina floorId. Nenhum conflito detectado. Hoje é possível referenciar um prédio de outra unidade ou um setor de outro andar por SQL. As duas relações são opcionais e a [criação de ambientes](../backend/src/repositories/venues.repository.ts) admite setor nulo. Preservar os caminhos diretos enquanto necessários e avaliar chaves estrangeiras compostas para os pares (buildingId, venueId) e (sectorId, floorId), com unicidade correspondente nos pais. Isso reforça a integridade sem eliminar a redundância. Revisar exclusões em cascata antes de migrar.
3. **Alta — alocação.** Nas 7 alocações, função, ambiente e participação pertenciam ao mesmo evento. Nenhum ambiente excedia a capacidade. A [regra de adicional](../backend/src/utils/structure.ts) e a [atualização em lote](../backend/src/repositories/team.repository.ts) mantêm uma cópia do tempo adicional do ambiente. Não houve divergências. Derivar o indicador nas leituras operacionais, preservar o valor individual e os registros de pagamento. Proteger gravações entre eventos diferentes também no banco se houver outros escritores.
4. **Média — mensalidades.** A única fatura tinha período mensal válido. Nos 2 coordenadores, subscriptionPaidUntil correspondia ao fim da última competência paga ou era nulo quando não havia pagamento. Esse valor pode corresponder a um mês futuro mesmo havendo uma lacuna. Manter a [verificação da competência vigente](../backend/src/repositories/auth.repository.ts) como referência de acesso. Avaliar derivar periodEnd e retirar a cópia no usuário após revisar consumidores. Se o período persistir, validar início no dia 1º, fim no início do mês seguinte e valor positivo. Há dois índices B-tree sobre (coordinatorId, periodStart). Avaliar remover apenas o índice comum, mantendo o único. Esta última questão é de eficiência.
5. **Média — assistentes.** Os 2 assistentes atuavam em todos os andares. Não havia linhas em EventAssistantFloor para avaliar seleções individuais. O [repositório](../backend/src/repositories/team.repository.ts) copia o primeiro andar para EventAssistant.floorId. A [leitura](../backend/src/services/events.service.ts) também usa a tabela de associação. Antes de retirar o campo legado, migrar vínculos exclusivos dele e definir uma ordenação ou um andar principal se necessário. Preservar os estados de todos os andares e de alocação ainda não definida.
6. **Média — agenda.** Um dos 5 eventos tinha dias adicionais no JSON de agenda. A [regra atual](../backend/src/utils/schedule.ts) ordena datas e impede repetições na aplicação. Se consultas por dia forem frequentes, considerar uma tabela de dias com unicidade por evento e data, incluindo o primeiro dia. Evitar manter duas fontes permanentes para a data principal.

## Dados que merecem preservação

- Os 11 usuários não apresentaram duplicatas de CPF ou e-mail após remoção de pontuação do CPF e comparação de e-mails sem espaços externos ou distinção de caixa. Manter User como origem dos contatos operacionais. O número de recuperação tem finalidade própria.
- Das 10 participações, as 4 marcadas como pagas tinham registro dos dados de pagamento. Os 6 registros de PaymentHistory tinham snapshot. Preservar esses valores históricos, mesmo quando o cadastro ou a função mudar.
- As 17 notificações referenciavam usuários e eventos existentes, embora NotificationDelivery não declare essas chaves estrangeiras. Decidir a política de retenção antes de adicionar referências ou exclusões em cascata.
- Não houve vínculo de representante com outra coordenação nem sala de coordenação de outro evento. A inexistência de anomalias na amostra não comprova que o banco impeça inserções inválidas.

## Sequência recomendada

Repetir as consultas em cópia representativa, decidir as regras históricas, testar concorrência e registros opcionais, depois aplicar migrações graduais com restauração validada. Conferir totais financeiros, relatórios, alocações e exclusões antes e depois. Esta avaliação não executa correções nem altera o esquema.
