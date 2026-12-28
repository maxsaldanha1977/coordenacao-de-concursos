# Produção híbrida

O fluxo publica o Angular no site padrão do Firebase Hosting e usa HTTPS direto para a API na VPS. Os links públicos e as rotas Angular voltam ao index.html. Mantenha uma única réplica do NestJS para as rotinas periódicas. O Compose local continua independente.

## Preparação única

1. Ative Hosting no projeto Firebase. Escolha uma origem canônica, por exemplo `https://meu-projeto.web.app`. O CORS do NestJS usa só essa origem. Aponte o DNS de `api.exemplo.com` para a VPS e libere TCP 80 e 443 para o Caddy e SSH na porta 22 para administração e deploy.
2. Na VPS Linux, instale Docker com Compose v2 recente, rsync, util-linux, cron e Restic. Habilite Docker e cron no boot. Crie o usuário dedicado `concursos` com acesso ao Docker (equivalente a administrador) e autenticação SSH por chave exclusiva. Crie `/opt/concursos` com proprietário concursos e modo 700. O fluxo substitui o conteúdo de backend/ e deploy/ nessa pasta.
3. Copie os modelos deste diretório para `/opt/concursos/production.env` e `/opt/concursos/backup.env`, sem o sufixo .example. Use proprietário concursos e modo 600. Preencha API_HOST sem protocolo, WEB_ORIGIN sem barra final, SMTP e as credenciais iniciais do master. Gere cada senha de banco, JWT_SECRET e EVOLUTION_API_KEY separadamente com `openssl rand -hex 32`. Remova MASTER_PASSWORD depois do primeiro acesso. Configure o endereço público de convites no perfil master com a origem do Firebase.
4. Reserve um bucket ou prefixo S3 exclusivo fora da VPS. Restrinja as credenciais ao repositório de backup, incluindo leitura, gravação, listagem e exclusão para retenção. Use sintaxe Bash em backup.env, com valores entre aspas simples. Guarde RESTIC_PASSWORD e uma cópia dos arquivos de configuração em um cofre separado. Inicialize uma única vez como concursos, em Bash.

```bash
cd /opt/concursos
set -a
source ./backup.env
set +a
restic init
```

5. No GitHub, crie o ambiente `production`, restrito ao branch protegido main. Configure a federação de identidade do Google Cloud com OIDC do GitHub restrita a este repositório, ambiente e branch. Permita que essa identidade assuma a conta de serviço com Workload Identity User. Conceda à conta acesso ao Hosting do projeto (Firebase Hosting Admin e Service Usage Consumer). Cadastre os valores abaixo no ambiente.

| Tipo | Nome | Valor |
|---|---|---|
| Variável | FIREBASE_PROJECT | ID do projeto |
| Variável | API_HOST | Mesmo domínio do production.env |
| Variável | VPS_TARGET | concursos@api.exemplo.com |
| Variável | GCP_PROVIDER | Nome completo projects/NUMERO/locations/global/workloadIdentityPools/POOL/providers/PROVIDER |
| Variável | GCP_SERVICE_ACCOUNT | E-mail da conta de serviço |
| Segredo | VPS_SSH_KEY | Chave privada do deploy |
| Segredo | VPS_KNOWN_HOSTS | Linha known_hosts para o host SSH, com impressão digital conferida no console da VPS |

6. Publique os arquivos no branch main. Cada push dispara o fluxo Produção, também disponível manualmente em Actions. Ele testa o backend, compila o Angular com a URL da API, envia os arquivos rastreados da VPS por SSH, cria backup antes do Prisma, atualiza os contêineres, verifica HTTPS e publica o Hosting. Use uma base nova ou compatível com o esquema atual. O histórico SQL começa com alterações em tabelas existentes. Por isso o script usa prisma db push sem autorizar perda de dados. Revise mudanças de esquema e conversões de dados antes do push. Bases antigas exigem planejamento de migração próprio. O fluxo não copia dados locais nem faz rollback automático.
7. Após a primeira publicação, instale a agenda como administrador na VPS a partir de uma cópia revisada de deploy/concursos-backup. Execute `sudo install -o root -g root -m 644 deploy/concursos-backup /etc/cron.d/concursos-backup`. A tarefa roda às 03h15 no fuso da VPS. Configure o envio de erros do cron e monitore a idade do último snapshot fora da VPS.

## Conferência e recuperação

Como concursos em /opt/concursos, confira `docker compose --env-file production.env -f compose.production.yml ps`. Teste login, convite, presença e conexão do WhatsApp. O backup diário inclui os bancos concursos e evolution. Redis, arquivos de sessão e configurações ficam fora. Pode ser necessário reconectar o WhatsApp. A retenção preserva os três últimos snapshots, 14 diários, oito semanais e seis mensais.

Para testar uma restauração, carregue backup.env como acima e use um PostgreSQL 16 isolado com dois bancos vazios. Defina TEST_CONCURSOS_URL e TEST_EVOLUTION_URL para esses bancos. Confira os caminhos com restic ls.

```bash
restic snapshots --tag concursos
restic check
restic ls latest --tag concursos
dest=$(mktemp -d)
restic restore latest --tag concursos --target "$dest"
pg_restore --exit-on-error --no-owner --no-privileges -d "${TEST_CONCURSOS_URL:?}" "$dest/concursos.dump"
pg_restore --exit-on-error --no-owner --no-privileges -d "${TEST_EVOLUTION_URL:?}" "$dest/evolution.dump"
```

Valide eventos, vínculos e instâncias antes de substituir qualquer base. Apague os dumps extraídos após a conferência. Para recuperar produção, suspenda os escritores e a agenda, restaure em bases novas, valide os dados e só então altere as conexões e reative os serviços.
