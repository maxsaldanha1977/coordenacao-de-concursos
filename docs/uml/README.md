# UML de Coordenação de Concursos

Abra [Coordenacao-de-Concursos.asta](Coordenacao-de-Concursos.asta) no Astah UML 12 em **File → Open**. Na árvore de estrutura, expanda os pacotes e abra cada diagrama com um clique duplo. Comece pelo diagrama 09 para conhecer a arquitetura ou pelo 10 para ver os perfis de acesso.

| Diagrama | Conteúdo |
| --- | --- |
| 01 | Cadastros, coordenação, solicitações e auditoria |
| 02 | Evento, datas, funções, assistentes e representantes |
| 03 | Unidade, prédio, andar, setor e ambiente |
| 04 | Alocações, participações e atuação por andar |
| 05 | Convites, confirmações e notificações |
| 06 | Fases, tarefas, malotes e quantitativos |
| 07 | Verbas, despesas, pagamentos e mensalidades |
| 08 | Controladores e serviços NestJS |
| 09 | Angular, NestJS, Prisma, PostgreSQL, WhatsApp e e-mail |
| 10 | Principais casos de uso por perfil |
| 11 | Componentes e serviços de funcionalidades Angular |

## Como interpretar

O modelo representa a revisão 7ad5748. Os diagramas 01 a 07 compartilham as classes das 34 tabelas do [esquema Prisma](../../backend/prisma/schema.prisma). As 46 chaves estrangeiras aparecem como associações com multiplicidades. Consulte a definição de cada classe para identificar as colunas das chaves, inclusive as compostas. Campos opcionais têm multiplicidade 0..1. Um identificador sem associação pode ser um valor histórico sem chave estrangeira.

Os diagramas de software mostram dependências selecionadas, sem especificar contratos HTTP. As operações representam nomes de métodos. Parâmetros e retornos foram abstraídos, inclusive quando o editor exibe void. O prefixo Ng distingue serviços Angular de serviços homônimos do backend. A definição das classes de código indica o arquivo de origem. Assistente é uma atribuição por evento. O diagrama de casos de uso resume atividades e não define permissões.

O arquivo é um retrato editável da estrutura, sem registros do banco. Alterações no código exigem revisão do modelo.
