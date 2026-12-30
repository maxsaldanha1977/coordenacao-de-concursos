# Padrões de desenvolvimento de Coordenação de Concursos

Este projeto segue os padrões da Minha Fábrica de Software. Antes de implementar ou revisar uma mudança, leia o [índice de padrões](../Minha-Fabrica-Software/AGENTS.md) e consulte os perfis e guias das áreas afetadas. Os caminhos `.agents/` do índice são relativos ao repositório da fábrica.

Use os requisitos e contratos de Coordenação de Concursos, o código existente e as instruções específicas deste projeto para aplicar os padrões à tarefa. Consulte mais de uma área quando a mudança atravessar camadas.

Mantenha o repositório da fábrica ao lado deste checkout para que os caminhos relativos funcionem.

## Frontend Angular

Ao criar ou alterar formulários, siga as [regras obrigatórias de formulários da fábrica](../Minha-Fabrica-Software/.agents/skills/padroes-frontend-angular.md#regras-obrigatórias-de-formulários) em páginas, painéis e modais.

Siga a [estrutura MVVM da fábrica](../Minha-Fabrica-Software/.agents/skills/padroes-frontend-angular.md#mvvm). Organize telas, modelos, integrações e rotas em `frontend/src/app/features/<domínio>/`. Use `core/` para infraestrutura e layout e `shared/` para recursos reutilizáveis. Preserve os links públicos de convite e presença e o carregamento sob demanda ao alterar a navegação.

## Backend NestJS

Aplique a [estrutura por camadas da fábrica](../Minha-Fabrica-Software/.agents/skills/padroes-backend-nestjs.md#camadas). Consulte o [guia local do backend](backend/README.md) para execução, responsabilidades e testes. Preserve os contratos HTTP e o escopo das transações Prisma.

## Sincronização e mensagens de commit

Antes de iniciar uma alteração, confira a branch atual, o remoto e o estado do trabalho local. Execute automaticamente `git pull --ff-only` da branch rastreada, preservando as mudanças locais.

Ao concluir cada alteração solicitada, revise e valide o trabalho e faça o commit local automaticamente antes da resposta final, sem pedir confirmação. Separe alterações independentes em commits distintos. Inclua somente as mudanças da tarefa e preserve o trabalho alheio, inclusive o que já estiver preparado para commit.

Na resposta final, informe o hash curto e a mensagem exata de cada commit realizado, incluindo o corpo quando houver. Se o commit falhar, explique o motivo e o que ficou pendente.

Após os commits da tarefa, faça o push automaticamente para a mesma branch rastreada, sem pedir confirmação. Confira se o remoto recebeu os commits e informe o resultado da sincronização na resposta final. Não publique commits alheios pendentes sem autorização. Em caso de divergência ou conflito, preserve o trabalho local e remoto, não force o push e informe o que ficou pendente.

Não crie commits vazios nem faça commits por atualizações de progresso.

### Formato das mensagens de commit

Escreva em português. Use um título curto e específico que indique o que mudou e em qual parte do projeto.

Escolha o emoji e a palavra-chave conforme a tabela. No título, use `<emoji> <palavra-chave>: <resumo>`. Quando a palavra-chave estiver em branco, use apenas `<emoji> <resumo>`.

| Tipo do commit | Emoji | Palavra-chave |
| --- | --- | --- |
| Acessibilidade | ♿ `:wheelchair:` |  |
| Adicionando um teste | ✅ `:white_check_mark:` | `test` |
| Atualizando a versão de um submódulo | ⬆️ `:arrow_up:` |  |
| Retrocedendo a versão de um submódulo | ⬇️ `:arrow_down:` |  |
| Adicionando uma dependência | ➕ `:heavy_plus_sign:` | `build` |
| Alterações de revisão de código | 👌 `:ok_hand:` | `style` |
| Animações e transições | 💫 `:dizzy:` |  |
| Arquivo .gitignore | 🙈 `:see_no_evil:` | `chore` |
| Bugfix | 🐛 `:bug:` | `fix` |
| Comentários | 💡 `:bulb:` | `docs` |
| Commit inicial | 🎉 `:tada:` | `init` |
| Configuração | 🔧 `:wrench:` | `chore` |
| Deploy | 🚀 `:rocket:` |  |
| Documentação | 📚 `:books:` | `docs` |
| Em progresso | 🚧 `:construction:` |  |
| Estilização de interface | 💄 `:lipstick:` | `feat` |
| Infraestrutura | 🧱 `:bricks:` | `ci` |
| Lista de ideias (tasks) | 🔜 `:soon:` |  |
| Mocks | 🤡 `:clown_face:` | `test` |
| Mover/Renomear | 🚚 `:truck:` | `chore` |
| Novo recurso | ✨ `:sparkles:` | `feat` |
| Package.json em JS | 📦 `:package:` | `build` |
| Performance | ⚡ `:zap:` | `perf` |
| Refatoração | ♻️ `:recycle:` | `refactor` |
| Limpeza de Código | 🧹 `:broom:` | `cleanup` |
| Removendo um arquivo | 🗑️ `:wastebasket:` | `remove` |
| Removendo uma dependência | ➖ `:heavy_minus_sign:` | `build` |
| Responsividade | 📱 `:iphone:` |  |
| Revertendo mudanças | 💥 `:boom:` | `fix` |
| Segurança | 🔒️ `:lock:` | `security` |
| SEO | 🔍️ `:mag:` |  |
| Tag de versão | 🔖 `:bookmark:` |  |
| Teste de aprovação | ✔️ `:heavy_check_mark:` | `test` |
| Testes | 🧪 `:test_tube:` | `test` |
| Texto | 📝 `:pencil:` |  |
| Tipagem | 🏷️ `:label:` |  |
| Tratamento de erros | 🥅 `:goal_net:` |  |
| Dados | 🗃️ `:card_file_box:` | `raw` |

No corpo, agrupe as mudanças por assunto. Use subtítulos em negrito (`**Assunto**`) e listas com hífens, uma mudança por item. Descreva o comportamento alterado e as condições relevantes. Deixe uma linha em branco entre o título, cada subtítulo, cada lista e o resultado da validação.

Termine com o resultado real da validação. Se todos os testes passarem, use `✅ N testes aprovados.`, substituindo N pela quantidade executada e ajustando o singular quando necessário. Se houver falhas, informe os resultados e as pendências. Se não houver testes, descreva a verificação realizada ou informe que a alteração não foi validada.

Exemplo de mensagem

```text
✨ feat: alerta o coordenador a cada sala com quantitativo registrado

**Alerta ao coordenador**

- Cada sala registrada gera um alerta individual na tela.
- O alerta apresenta a sala, localização, horário e quantitativos.
- É possível salvar uma sala sem preencher as demais do andar.
- O coordenador acompanha o progresso de preenchimento.

**Envio ao representante da banca**

- Continua manual e disponível somente após o preenchimento de todas as salas do evento.

✅ 207 testes aprovados.
```
