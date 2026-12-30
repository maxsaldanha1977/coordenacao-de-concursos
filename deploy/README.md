# Implantação e recuperação em produção

Use este roteiro para publicar uma instalação nova do **Coordenação de Concursos**. Ele assume Ubuntu Server 24.04 LTS, Bash, Docker Compose, Firebase Hosting no site padrão e armazenamento externo compatível com S3. Os nomes e endereços são exemplos. Se já existe uma base com dados, leia a [recuperação](#recuperacao) antes de iniciar o backend.

| Objetivo | Onde começar |
|---|---|
| Primeira instalação | [1. Planejamento](#planejamento) |
| Preparar o servidor | [2. VPS e SSH](#vps) |
| Configurar senhas e armazenamento | [3. Configuração](#config) |
| Autorizar o GitHub | [4. Google e GitHub](#github) |
| Publicar ou atualizar | [5. Publicação](#publicacao) |
| Ativar e conferir backups | [6. Rotina diária](#backup) |
| Simular uma restauração | [7. Ensaio isolado](#ensaio) |
| Recuperar o serviço | [8. Recuperação](#recuperacao) |
| Investigar uma falha | [9. Diagnóstico](#diagnostico) |

<a id="planejamento"></a>
## 1. Planejar a instalação

O navegador baixa o Angular do Firebase e chama a API diretamente por HTTPS. O Caddy encaminha as requisições ao NestJS na porta interna 3000. O backend usa o PostgreSQL da aplicação e a Evolution API. A Evolution tem PostgreSQL e Redis próprios. Mantenha uma réplica do backend para as rotinas de lembretes.

| Valor de exemplo | Onde será usado |
|---|---|
| `meu-projeto` | ID do projeto Firebase, diferente do nome de exibição e do número do projeto |
| `https://meu-projeto.web.app` | Origem permitida pelo CORS e endereço dos convites |
| `api.exemplo.com` | Registro DNS, certificado do Caddy e compilação Angular |
| `203.0.113.10` | Substitua pelo IPv4 público da VPS |
| `concursos` | Conta Linux de implantação, também usada pelo cron |
| `production` | Ambiente do GitHub Actions |

1. No [console Firebase](https://console.firebase.google.com/), crie ou selecione o projeto. Abra Hosting, inicie a configuração e confirme o site padrão e seu domínio. O repositório já contém [firebase.json](../firebase.json). O fluxo usa Hosting clássico e dispensa executar firebase init. [Guia do Firebase](https://firebase.google.com/docs/hosting/quickstart).
2. No provedor DNS, crie um registro A para `api` apontando ao IPv4 da VPS. Configure AAAA somente com IPv6 funcional. Comece com DNS direto para o Caddy.
3. No firewall do provedor permita TCP 80 e 443 para a internet e TCP 22 para administração e o executor do GitHub. Se usar lista restrita de IPs, confirme a conectividade do executor antes de fechar a sessão administrativa. Mantenha 3000, 5432, 6379 e 8080 sem exposição pública.
4. No computador local, confira o DNS com `getent ahosts api.exemplo.com`. O endereço deve corresponder à VPS. O HTTPS só ficará disponível após a primeira implantação.
5. Reserve espaço para imagens Docker, volumes e dois dumps temporários. Confira `df -h / /tmp` na VPS. Garanta saída HTTPS para registros de imagens, npm, WhatsApp e S3 e acesso à porta SMTP utilizada.

**Antes de expor a aplicação**, revise as dependências com `cd backend && npm audit --omit=dev`. A auditoria durante a preparação da infraestrutura apontou alertas altos e crítico. Verifique a situação na versão que pretende publicar.

<a id="vps"></a>
## 2. Preparar a VPS e a chave de implantação

### 2.1 Na VPS, com a conta administrativa

Use uma instalação limpa. Se já houver Docker, confira as versões e os serviços existentes antes de alterar pacotes. Para instalar pelo [repositório oficial do Docker](https://docs.docker.com/engine/install/ubuntu/), execute os blocos em ordem e interrompa se houver erro.

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl rsync util-linux cron restic openssl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
sudo tee /etc/apt/sources.list.d/docker.sources >/dev/null <<DOCKER
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $(. /etc/os-release && echo "$VERSION_CODENAME")
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
DOCKER
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker cron
docker compose version
restic version
timedatectl
```

Crie a conta uma única vez. O grupo docker concede poderes equivalentes aos de administrador. Reserve a conta para implantação.

```bash
sudo adduser --disabled-password --gecos "" concursos
sudo usermod -aG docker concursos
sudo install -d -o concursos -g concursos -m 700 /opt/concursos /home/concursos/.ssh
sudo -iu concursos docker ps
sudo ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub
```

O comando docker ps deve exibir a tabela de contêineres sem erro de permissão. Guarde a impressão digital SHA256 da chave **do servidor** obtida pelo console confiável da VPS.

### 2.2 No computador local, fora do repositório

Crie uma chave exclusiva para o fluxo. O comando usa senha vazia porque o workflow conecta sem interação. Escolha outro nome se o arquivo já existir.

```bash
umask 077
mkdir -p ~/.ssh
ssh-keygen -t ed25519 -N '' -f ~/.ssh/concursos_actions -C github-concursos
cat ~/.ssh/concursos_actions.pub
ssh-keyscan -t ed25519 api.exemplo.com > ~/.ssh/concursos_hosts
ssh-keygen -lf ~/.ssh/concursos_hosts
```

Compare a impressão digital com a obtida no console. Se forem diferentes, pare e verifique DNS e identidade da VPS. O ssh-keyscan sozinho não autentica o servidor.

Na VPS, abra `sudo -u concursos nano /home/concursos/.ssh/authorized_keys` e acrescente a linha pública completa, preservando as existentes. Execute `sudo chmod 600 /home/concursos/.ssh/authorized_keys`. Nunca cole a chave privada na VPS.

No computador local, teste o mesmo acesso usado pelo GitHub.

```bash
ssh -i ~/.ssh/concursos_actions -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes \
  -o UserKnownHostsFile="$HOME/.ssh/concursos_hosts" concursos@api.exemplo.com \
  'cd /opt/concursos && test -w . && docker compose version && docker ps'
```

<a id="config"></a>
## 3. Configurar a aplicação e o armazenamento externo

### 3.1 Criar os arquivos da VPS

Na raiz do checkout local, copie os modelos **somente na primeira instalação**. Repetir o comando sobre arquivos preenchidos substituiria as credenciais.

```bash
scp -i ~/.ssh/concursos_actions -o StrictHostKeyChecking=yes \
  -o UserKnownHostsFile="$HOME/.ssh/concursos_hosts" \
  deploy/production.env.example deploy/backup.env.example concursos@api.exemplo.com:/opt/concursos/
```

Na VPS, entre com `sudo -iu concursos` e execute os próximos blocos como esse usuário.

```bash
cd /opt/concursos
umask 077
cp -n production.env.example production.env
cp -n backup.env.example backup.env
chmod 600 production.env backup.env
nano production.env
```

| Campo | Como preencher |
|---|---|
| API_HOST | `api.exemplo.com`, sem https, porta ou caminho |
| WEB_ORIGIN | `https://meu-projeto.web.app`, sem barra final. Use exatamente essa origem para entrar no sistema |
| POSTGRES_PASSWORD e EVOLUTION_DATABASE_PASSWORD | Duas senhas hexadecimais distintas. São inseridas nas URLs PostgreSQL |
| JWT_SECRET e EVOLUTION_API_KEY | Dois segredos independentes. Preserve-os para recuperação |
| MASTER_EMAIL e MASTER_PASSWORD | Conta inicial com e-mail exclusivo e senha temporária forte. O backend só cria o master se ainda não existir um |
| SMTP_HOST, SMTP_PORT, SMTP_SECURE | Valores do provedor. Em geral 587 com false para STARTTLS ou 465 com true para TLS imediato |
| SMTP_USER, SMTP_PASS, SMTP_FROM | Credencial SMTP e remetente autorizado pelo provedor |

Use `openssl rand -hex 32` separadamente para cada segredo. Guarde os valores em cofre fora da VPS. Para valores literais com cifrão no Compose, use aspas simples. Alterar a variável de senha de um PostgreSQL já inicializado não altera a senha no banco. Planeje a rotação separadamente.

### 3.2 Criar o repositório Restic

1. Crie um bucket privado fora da VPS. Reserve um prefixo exclusivo, por exemplo `concursos-prod/`. Bloqueie acesso público e evite políticas que apaguem objetos individuais do Restic por idade.
2. Crie uma credencial de serviço com listagem do prefixo e leitura, gravação e exclusão dos objetos necessários ao Restic. A limpeza usa exclusão. Considere uma segunda cópia protegida contra exclusão por essa credencial.
3. Em `nano backup.env`, preencha o endereço do provedor, as chaves e uma senha Restic independente. O script carrega esse arquivo como Bash. Use apenas atribuições confiáveis. Exemplo para AWS S3 em São Paulo:

```dotenv
RESTIC_REPOSITORY='s3:https://s3.sa-east-1.amazonaws.com/meu-bucket/concursos-prod'
RESTIC_PASSWORD='substitua-por-uma-senha-aleatoria'
AWS_ACCESS_KEY_ID='substitua'
AWS_SECRET_ACCESS_KEY='substitua'
AWS_DEFAULT_REGION='sa-east-1'
```

O script exige o prefixo `s3:https://`. A perda da senha Restic pode impedir a recuperação mesmo com acesso ao bucket. Guarde também os arquivos de configuração fora do servidor.

Na mesma sessão Bash, carregue as variáveis. Repita este bloco em cada nova sessão antes de executar comandos restic diretamente.

```bash
cd /opt/concursos
set -a
source ./backup.env
set +a
restic snapshots
```

Se a listagem funcionar, reutilize o repositório. Se for um prefixo novo e vazio, confirme o endereço e execute `restic init` uma única vez, seguido de `restic snapshots`. Corrija erros de credencial, região ou senha antes de prosseguir. O primeiro deploy depende desse acesso.

<a id="github"></a>
## 4. Autorizar o GitHub Actions

### 4.1 No Google Cloud Shell

Use o mesmo projeto do Firebase e uma conta autorizada a ativar APIs e gerenciar IAM. A federação OIDC permite que o GitHub obtenha credenciais temporárias. Os comandos abaixo criam recursos novos. Se já existirem, confira os vínculos antes de reutilizá-los. Consulte o [guia de federação para pipelines](https://cloud.google.com/iam/docs/workload-identity-federation-with-deployment-pipelines).

Substitua o ID do projeto e confirme o proprietário do repositório. Mantenha a mesma sessão do Cloud Shell durante esta seção.

```bash
PROJECT_ID='meu-projeto'
REPO='maxsaldanha1977/coordenacao-de-concursos'
POOL='concursos-github'
PROVIDER='github-main'
SA="concursos-hosting@${PROJECT_ID}.iam.gserviceaccount.com"
gcloud config set project "$PROJECT_ID"
NUMBER=$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')
echo "$NUMBER"
gcloud services enable iam.googleapis.com iamcredentials.googleapis.com \
  sts.googleapis.com firebase.googleapis.com firebasehosting.googleapis.com
gcloud iam service-accounts create concursos-hosting --display-name="Publicação do Hosting"
for role in roles/firebasehosting.admin roles/serviceusage.serviceUsageConsumer; do
  gcloud projects add-iam-policy-binding "$PROJECT_ID" \
    --member="serviceAccount:$SA" --role="$role" --condition=None
done
```

Confirme que NUMBER é numérico. Crie um pool exclusivo e limite a confiança ao repositório, branch, ambiente e arquivo de workflow esperados. A condição verifica o ambiente e os IDs imutáveis deste repositório e do proprietário. Se usar outro repositório, atualize ambos os IDs. O formato do subject pode variar conforme a data de criação do repositório.

```bash
gcloud iam workload-identity-pools create "$POOL" --location=global
gcloud iam workload-identity-pools providers create-oidc "$PROVIDER" \
  --location=global --workload-identity-pool="$POOL" \
  --issuer-uri="https://token.actions.githubusercontent.com" \
  --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository" \
  --attribute-condition="assertion.repository=='$REPO' && assertion.ref=='refs/heads/main' && assertion.environment=='production' && assertion.repository_id=='1475639725' && assertion.repository_owner_id=='132025953' && assertion.workflow_ref=='$REPO/.github/workflows/production.yml@refs/heads/main'"
gcloud iam service-accounts add-iam-policy-binding "$SA" \
  --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$NUMBER/locations/global/workloadIdentityPools/$POOL/attribute.repository/$REPO"
gcloud iam workload-identity-pools providers describe "$PROVIDER" \
  --location=global --workload-identity-pool="$POOL" --format='value(name)'
echo "$SA"
```

Copie os dois últimos resultados para GCP_PROVIDER e GCP_SERVICE_ACCOUNT. Para diagnosticar rejeições, confira as [declarações do GitHub](https://docs.github.com/en/actions/reference/security/oidc) e ajuste a condição preservando as restrições de origem.

### Migrar o provedor após renomear o repositório

Para o projeto coordenacaodeconcursos-bd4be com o provedor github-main já configurado, execute o bloco abaixo no Cloud Shell. Ele atualiza a condição OIDC e concede o vínculo da conta de serviço ao novo nome. Os IDs do repositório e do proprietário permanecem os mesmos.

```bash
(
  set -e
  repo='maxsaldanha1977/coordenacao-de-concursos'
  conta='concursos-hosting@coordenacaodeconcursos-bd4be.iam.gserviceaccount.com'
  grupo='principalSet://iam.googleapis.com/projects/121230532678/locations/global/workloadIdentityPools/concursos-github/attribute.repository'
  gcloud iam workload-identity-pools providers update-oidc github-main \
    --project=coordenacaodeconcursos-bd4be --location=global \
    --workload-identity-pool=concursos-github \
    --attribute-condition="assertion.repository=='$repo' && assertion.repository_id=='1475639725' && assertion.repository_owner_id=='132025953' && assertion.ref=='refs/heads/main' && assertion.environment=='production' && assertion.workflow_ref=='$repo/.github/workflows/production.yml@refs/heads/main'"
  gcloud iam service-accounts add-iam-policy-binding "$conta" \
    --project=coordenacaodeconcursos-bd4be --role=roles/iam.workloadIdentityUser \
    --member="$grupo/$repo" --condition=None
)
```

Após a propagação, abra [Frontend Firebase](https://github.com/maxsaldanha1977/coordenacao-de-concursos/actions/workflows/production.yml), selecione Run workflow em main e confirme o sucesso da autenticação e da publicação. Só então remova o vínculo anterior no Cloud Shell.

```bash
gcloud iam service-accounts remove-iam-policy-binding concursos-hosting@coordenacaodeconcursos-bd4be.iam.gserviceaccount.com \
  --project=coordenacaodeconcursos-bd4be --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/121230532678/locations/global/workloadIdentityPools/concursos-github/attribute.repository/maxsaldanha1977/gestao-de-concursos" --condition=None
```

### 4.2 No repositório GitHub

Em **Settings → Environments**, crie o ambiente **production**. Restrinja os branches de implantação a main. Proteja main por meio de regras de revisão, especialmente para mudanças em .github/workflows e deploy. Uma aprovação obrigatória no ambiente pausa o fluxo até a aprovação.

Em **Environment variables** e **Environment secrets**, cadastre os valores abaixo. Preserve as quebras de linha da chave privada.

| Tipo | Nome | Conteúdo |
|---|---|---|
| Variável | FIREBASE_PROJECT | ID do projeto, por exemplo `meu-projeto` |
| Variável | API_HOST | Mesmo domínio do production.env |
| Variável | VPS_TARGET | `concursos@api.exemplo.com` na porta padrão 22 |
| Variável | GCP_PROVIDER | Caminho completo começando por `projects/NUMERO/locations/global/workloadIdentityPools/` |
| Variável | GCP_SERVICE_ACCOUNT | Endereço da conta de serviço |
| Segredo | VPS_SSH_KEY | Conteúdo integral de ~/.ssh/concursos_actions, incluindo linhas BEGIN e END |
| Segredo | VPS_KNOWN_HOSTS | Conteúdo verificado de ~/.ssh/concursos_hosts |

As senhas dos bancos, do SMTP e do Restic permanecem na VPS e no cofre. O workflow envia arquivos rastreados pelo Git e substitui o conteúdo de /opt/concursos/backend e /opt/concursos/deploy. Guarde production.env e backup.env diretamente em /opt/concursos.

<a id="publicacao"></a>
## 5. Primeira publicação e atualizações

### Frontend Firebase

Para publicar antes de contratar a VPS, configure apenas FIREBASE_PROJECT, GCP_PROVIDER e GCP_SERVICE_ACCOUNT no ambiente production. Em **Actions → Frontend Firebase → Run workflow**, escolha main. Mudanças em frontend/, firebase.json ou [production.yml](../.github/workflows/production.yml) na main também iniciam a publicação. Preserve o nome desse arquivo porque a condição OIDC verifica seu caminho.

Sem API_HOST, a compilação publica uma prévia com aviso e bloqueia as chamadas Angular à API. Confira o aviso em https://SEU-PROJETO.web.app. O acesso às funções do sistema depende da VPS. Quando o backend estiver saudável, defina API_HOST com o domínio sem protocolo e execute **Frontend Firebase** novamente. Alterar variáveis no GitHub não dispara uma compilação. O deploy incorpora a URL HTTPS ao Angular. O build local mantém /api/v1.

### Backend VPS

O [workflow Backend VPS](../.github/workflows/backend.yml) executa testes ao mudar backend/, compose.production.yml, scripts de deploy ou o próprio workflow na main. Sem VPS_TARGET ele encerra após os testes. Para ativar a implantação, configure API_HOST, VPS_TARGET e os dois segredos SSH. Execute **Actions → Backend VPS → Run workflow** em main.

O passo Atualizar VPS adquire o bloqueio compartilhado com o backup e executa [release.sh](release.sh). Ele valida Compose, constrói a imagem, inicia bancos e Redis, salva os dois bancos externamente, aplica o esquema Prisma e aguarda os serviços. Se o backup falhar, a atualização do esquema é interrompida. A verificação final consulta a raiz HTTPS da API.

Os fluxos são independentes e podem rodar simultaneamente. Para mudanças incompatíveis, publique primeiro uma API retrocompatível e depois o frontend. Registre o commit de cada versão. Não há reversão automática.

**Atenção ao banco.** O histórico SQL começa com alterações em tabelas existentes. O script para o backend, faz backup e executa `prisma/sync-schema.sh` para normalizar os dados antes do push, sem aceitar perda de dados. Em caso de falha, confira o esquema e o backup antes de reiniciar o serviço. Isso não executa os scripts históricos de transformação nem importa a base local. Teste alterações em uma cópia restaurada. Para mudanças incompatíveis, interrompa os escritores e planeje uma migração antes do push. O primeiro backup pode conter apenas bancos vazios.

### Conferência na VPS

Como concursos, defina esta função em cada nova sessão Bash para usar sempre o Compose de produção. Os comandos seguintes com `concursos_compose` dependem dela.

```bash
cd /opt/concursos
concursos_compose() {
  docker compose --env-file /opt/concursos/production.env \
    -f /opt/concursos/compose.production.yml "$@"
}
concursos_compose config --quiet
concursos_compose ps
concursos_compose logs --tail 60 backend proxy
curl -fsS https://api.exemplo.com/
curl -sS -D - -o /dev/null -X OPTIONS https://api.exemplo.com/api/v1/auth/login \
  -H 'Origin: https://meu-projeto.web.app' -H 'Access-Control-Request-Method: POST'
```

Espere seis serviços em execução. Confira os healthchecks disponíveis e o cabeçalho Access-Control-Allow-Origin com a origem exata do Firebase. Somente o proxy publica portas. Evite compartilhar logs com dados pessoais e a saída completa de docker compose config, que expande segredos.

### Aceite no navegador

- [ ] Abra a URL canônica, entre como master e troque a senha inicial. Retire MASTER_PASSWORD de production.env e reaplique o backend com `concursos_compose up -d --no-deps backend` em uma janela sem deploy.
- [ ] Verifique o endereço público de convites no perfil master. Atualize uma rota interna com F5 e abra links reais de convite e presença em janela privada.
- [ ] Confira no painel de rede que as chamadas usam HTTPS no domínio da API. Teste recuperação de senha com uma conta controlada.
- [ ] Conecte a instância do coordenador e teste uma mensagem com destinatário autorizado. Evite disparos reais durante ensaios.
- [ ] Faça um backup após o cadastro inicial e execute o ensaio da seção 7. Registre data, commit, snapshot e responsável.

<a id="backup"></a>
## 6. Ativar e acompanhar os backups

O deploy executa o backup prévio. **A execução diária depende da instalação do cron**. Após a primeira publicação, como administrador, revise a tarefa e instale uma cópia de propriedade do root.

```bash
sudo cat /opt/concursos/deploy/concursos-backup
sudo install -o root -g root -m 644 /opt/concursos/deploy/concursos-backup /etc/cron.d/concursos-backup
sudo systemctl is-active cron
timedatectl
```

A agenda roda às 03h15 **no fuso da VPS**. Em UTC, corresponde a 00h15 em São Paulo quando o deslocamento é UTC−3. Para alterar o horário, ajuste [concursos-backup](concursos-backup) e reinstale a cópia após o deploy. O arquivo em /etc/cron.d usa a coluna de usuário e não deve ser importado com crontab -e.

Como concursos, execute manualmente o mesmo backup e confira o repositório.

```bash
cd /opt/concursos
flock -w 1800 .deploy.lock /bin/bash deploy/backup.sh
set -a
source ./backup.env
set +a
restic snapshots --tag concursos
restic check
```

O [script](backup.sh) exporta concursos.dump e evolution.dump em formato personalizado do PostgreSQL, testa a listagem dos arquivos, envia ambos criptografados e remove os dumps temporários. A retenção combina os três últimos snapshots, 14 diários, oito semanais e seis mensais. Um mesmo snapshot pode atender a várias regras.

- O backup não inclui Redis, arquivos de sessão da Evolution, certificados, chaves SSH ou arquivos de configuração. Pode ser necessário reconectar o WhatsApp.
- Os dumps são sequenciais. Para um ponto de recuperação coordenado, pause os escritores antes do backup. Uma restauração anterior descarta as alterações posteriores se elas não forem reconciliadas.
- Confira o primeiro agendamento com `sudo journalctl -u cron --since yesterday` e confirme o horário do snapshot no Restic. O registro do cron comprova o início, não o sucesso.
- Configure um alerta externo se o último snapshot tiver mais de 26 horas e faça ensaios regulares. O projeto não instala monitoramento. Se a VPS ficar fora do ar no horário, execute uma cópia manual ao retornar.

<a id="ensaio"></a>
## 7. Ensaiar a restauração sem tocar na produção

Use uma máquina confiável com Docker, Restic, espaço livre e acesso protegido a backup.env. O exemplo usa a VPS como concursos. Os dois bancos de teste ficam em um PostgreSQL temporário sem rede e sem portas publicadas. Nenhum backend é iniciado. Use somente backups confiáveis, pois a restauração executa SQL.

### 7.1 Escolher uma cópia

```bash
cd /opt/concursos
umask 077
set -a
source ./backup.env
set +a
restic snapshots --tag concursos
```

Escolha pelo horário e pelo conteúdo. Em caso de exclusão acidental, procure uma cópia **anterior** ao incidente. Substitua o ID abaixo. Use a mesma sessão até concluir a limpeza.

```bash
snapshot='SUBSTITUA_PELO_ID'
restic ls "$snapshot"
dest=$(mktemp -d)
restic restore "$snapshot" --target "$dest"
find "$dest" -type f -name '*.dump' -ls
```

Confirme os caminhos de concursos.dump e evolution.dump. Se a listagem mostrar subdiretórios, ajuste as duas variáveis abaixo. Os arquivos extraídos contêm dados pessoais em claro.

```bash
app_dump="$dest/concursos.dump"
evo_dump="$dest/evolution.dump"
test -s "$app_dump" && test -s "$evo_dump" && echo "Dois dumps disponíveis"
```

### 7.2 Restaurar e validar

Prossiga somente se os dois arquivos estiverem disponíveis. O bloco roda em um subshell que interrompe o ensaio ao primeiro erro. O ID do contêiner é gerado pelo Docker e o ensaio o remove ao sair.

```bash
(
  set -eu
  teste=$(docker run -d --rm --network none -e POSTGRES_PASSWORD="$(openssl rand -hex 24)" postgres:16-alpine)
  trap 'docker stop "$teste" >/dev/null' EXIT
  for tentativa in {1..60}; do
    if docker exec "$teste" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then
      break
    fi
    sleep 1
  done
  docker exec "$teste" pg_isready -h 127.0.0.1 -U postgres
  docker exec "$teste" createdb -U postgres app_teste
  docker exec "$teste" createdb -U postgres evo_teste
  docker exec -i "$teste" pg_restore --exit-on-error --no-owner --no-privileges \
    -U postgres -d app_teste < "$app_dump"
  docker exec -i "$teste" pg_restore --exit-on-error --no-owner --no-privileges \
    -U postgres -d evo_teste < "$evo_dump"
  docker exec "$teste" psql -U postgres -d app_teste -v ON_ERROR_STOP=1 \
    -c 'SELECT count(*) AS eventos FROM "Event";' \
    -c 'SELECT count(*) AS vinculos FROM "Participation";'
  docker exec "$teste" psql -U postgres -d evo_teste -v ON_ERROR_STOP=1 -c '\dt'
)
```

Compare os totais com os registros esperados naquela data e confira as tabelas da Evolution. Uma cópia prévia à primeira instalação pode não ter tabelas e não serve como recuperação de uma base povoada. Registre o tempo gasto e o ID validado. Consulte os manuais de [restauração Restic](https://restic.readthedocs.io/en/stable/050_restore.html) e [pg_restore](https://www.postgresql.org/docs/16/app-pgrestore.html).

Se foi somente um ensaio, apague os arquivos extraídos com os caminhos conferidos. Se vai recuperar uma VPS nova, mantenha-os protegidos até concluir a seção 8.

```bash
rm -- "${app_dump:?}" "${evo_dump:?}"
rmdir -- "${dest:?}"
unset app_dump evo_dump dest
```

<a id="recuperacao"></a>
## 8. Recuperar o serviço

### 8.1 Escolher a intervenção

| Situação | Ação inicial |
|---|---|
| Falha somente no Angular | No Hosting, selecione a versão anterior compatível no histórico e reverta. Corrija main antes do próximo deploy |
| Falha de código com banco íntegro | Reverta o commit problemático por revisão em main e confirme compatibilidade com o esquema já aplicado |
| Falha de um contêiner | Confira logs, disco e configuração. Preserve os volumes e reinicie só o serviço afetado |
| Perda da VPS ou corrupção | Restaure em infraestrutura nova, valide e só então direcione o tráfego |

**Nunca use docker compose down -v para solucionar uma falha de produção.** A opção remove os volumes do projeto. Uma reversão de código não desfaz mudanças de banco.

### 8.2 Conter o incidente

1. Anote o horário, a versão em execução e o último snapshot íntegro. Pause os dois workflows em Actions e confira se não há deploy em andamento. Evite pushes de produção até o fim da recuperação.
2. Se a VPS antiga responder, retire temporariamente a tarefa do cron com `sudo mv /etc/cron.d/concursos-backup /root/concursos-backup.pausado`. Confirme que o destino não existe. A mudança não encerra tarefas já iniciadas.
3. Como concursos, defina a função da seção 5. Confira `flock -n .deploy.lock true` em /opt/concursos. Se falhar, aguarde a rotina em curso. Pare os escritores com `concursos_compose stop proxy backend evolution-api`. Quando possível, preserve uma cópia separada do estado atual para reconciliação. Evite executar a limpeza de retenção antes de proteger a cópia escolhida.
4. Se a máquina antiga estiver inacessível, isole-a no provedor para que não volte a enviar mensagens ao reiniciar. A troca de DNS por si só não interrompe as rotinas de lembrete.

### 8.3 Restaurar em uma VPS nova e vazia

Refaça a seção 2 sem trocar o DNS ainda. Para acessar a nova VPS, use o endereço temporário e valide sua própria chave de host. Recupere os dois arquivos .env do cofre com modo 600. **Não inicialize outro repositório Restic e não execute o deploy automático ainda.**

No computador local, use um checkout confiável da versão compatível com o snapshot. Substitua a revisão e o endereço. Use uma chave já autorizada na nova VPS.

```bash
set -o pipefail
REVISAO='SUBSTITUA_PELO_COMMIT_VALIDADO'
git archive "$REVISAO" backend compose.production.yml deploy |
  ssh -o StrictHostKeyChecking=yes concursos@HOST_NOVO 'cd /opt/concursos && tar -xf -'
```

Na nova VPS, como concursos, defina a função da seção 5 e execute a seção 7 com o snapshot escolhido. Mantenha os dumps e as variáveis na mesma sessão. Antes de iniciar qualquer serviço, confira se não existem volumes anteriores do projeto.

```bash
docker volume ls --filter label=com.docker.compose.project=concursos-prod
concursos_compose config --quiet
```

Se houver volumes, pare e investigue. Com o destino confirmado como novo, inicie apenas a camada de dados. Os nomes dos bancos e usuários abaixo correspondem ao [Compose de produção](../compose.production.yml).

```bash
concursos_compose up -d --wait database evolution-postgres evolution-redis
concursos_compose exec -T database psql -U concursos -d concursos -c '\dt'
concursos_compose exec -T evolution-postgres psql -U evolution -d evolution -c '\dt'
```

Espere bancos sem tabelas de aplicação. Se aparecerem tabelas, não sobreponha os dados. Execute cada restauração uma vez. Se alguma falhar, mantenha os escritores parados e investigue antes de repetir.

```bash
concursos_compose exec -T database pg_restore --single-transaction --no-owner --no-privileges \
  -U concursos -d concursos < "${app_dump:?}"
concursos_compose exec -T evolution-postgres pg_restore --single-transaction --no-owner --no-privileges \
  -U evolution -d evolution < "${evo_dump:?}"
concursos_compose exec -T database psql -U concursos -d concursos -v ON_ERROR_STOP=1 \
  -c 'SELECT count(*) FROM "Event";' -c 'SELECT count(*) FROM "Participation";'
concursos_compose exec -T evolution-postgres psql -U evolution -d evolution -c '\dt'
```

Compare com o ensaio. Valide alterações ocorridas entre o snapshot e a parada. Em especial, mensagens enviadas depois da cópia podem voltar a aparecer como pendentes. Reconcilie os envios antes de iniciar o backend, que verifica lembretes na inicialização.

### 8.4 Retomar a operação

1. Confirme que a versão restaurada corresponde ao esquema e que a VPS antiga está isolada. Execute `concursos_compose build backend`. Se o esquema exigir migração, teste-a primeiro em cópia isolada.
2. Aponte o DNS da API para a nova VPS e confira a resolução. Execute `concursos_compose up -d --wait --wait-timeout 240`. O Caddy precisa receber as conexões para emitir o certificado.
3. Repita o aceite da seção 5. Verifique a instância da Evolution e refaça o pareamento se necessário. Confira o domínio dos convites e os lembretes recuperados.
4. Atualize VPS_KNOWN_HOSTS após conferir a nova impressão digital. Reinstale o cron na nova VPS, valide um backup e reative os workflows após confirmar que main é compatível com a versão restaurada.
5. Remova os dumps temporários conforme a seção 7. Registre as alterações que precisaram ser refeitas. Mantenha o servidor anterior isolado até o aceite da recuperação.

<a id="diagnostico"></a>
## 9. Diagnóstico rápido

| Sintoma | Verificação e ação |
|---|---|
| Workflow ignorado ou aguardando | Verifique branch main, ambiente production, revisores e permissões do Actions |
| Google recusa o token | Confira projeto numérico, provider, ambiente, workflow_ref, subject e vínculo Workload Identity User. Não registre tokens no log |
| Host key verification failed | Compare a chave no console da VPS antes de atualizar VPS_KNOWN_HOSTS. Preserve a verificação estrita |
| Permission denied (publickey) | Confira VPS_TARGET, a chave privada completa e o arquivo authorized_keys do usuário concursos |
| Falha antes do Prisma | Rode restic snapshots com backup.env carregado, confira espaço em /tmp, acesso ao bucket e integridade dos dois PostgreSQL |
| Prisma aponta perda de dados | Interrompa a atualização e prepare uma migração testada. Não acrescente --accept-data-loss ao fluxo |
| HTTPS falha ou retorna 502 | Confira DNS A e AAAA, portas 80 e 443, status do backend e logs do proxy. Se mudou o Caddyfile, recrie o proxy para recarregar o arquivo |
| Login bloqueado por CORS | Compare a origem exibida no navegador com WEB_ORIGIN e o destino com API_HOST. Após editar a VPS, reaplique o serviço. Após editar o domínio compilado, publique novamente o Angular |
| WhatsApp desconectado | Confira os logs de evolution-api, evolution-postgres e evolution-redis e o pareamento do coordenador |
| Backup ausente | Confira o fuso, o serviço cron, o arquivo em /etc/cron.d e a data em restic snapshots. Investigue o bloqueio antes de interromper qualquer processo |

Em incidentes, registre o passo que falhou, o horário com fuso e a versão do código. Oculte dados pessoais, URLs com credenciais, chaves e tokens antes de compartilhar evidências.
