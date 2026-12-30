# language: pt
Funcionalidade: Financeiro mensal da administração
  Cenário: Consultar o resultado da competência
    Dado que o administrador selecionou dezembro de 2026
    E há R$ 100,00 recebidos e R$ 50,00 a receber em mensalidades de dezembro
    E há R$ 40,00 pagos e R$ 20,00 em aberto com vencimento em dezembro
    Quando consultar o financeiro
    Então o saldo da competência será R$ 60,00
    E a previsão será R$ 90,00
    E mensalidades ainda não geradas não serão somadas

  Cenário: Corrigir uma despesa paga
    Dado que o administrador registrou o pagamento da VPS
    Quando tentar excluir ou editar a despesa
    Então o sistema exigirá o estorno da baixa
    E registrará cada alteração concluída na auditoria

  Cenário: Restringir acesso
    Dado que o usuário é coordenador
    Quando consultar o financeiro administrativo
    Então o acesso será negado

  Cenário: Registrar domínio com vigência de dois anos
    Dado que o administrador consulta dezembro de 2025
    Quando registrar uma cobrança de domínio com vencimento em 05/01/2026
    E informar pagamento em 20/12/2025 e serviço válido até 05/01/2028
    Então a tela abrirá janeiro de 2026 com a despesa paga
    E em janeiro de 2028 o fim da vigência será exibido sem nova despesa

  Cenário: Avisar o coordenador sobre o vencimento da mensalidade
    Dado que um coordenador ativo sem VIP tem uma cobrança em aberto para 01/01/2027
    E possui WhatsApp válido e o WhatsApp administrativo está conectado
    Quando o sistema verificar os lembretes em 29/12/2026 e 01/01/2027 entre 9h e 18h de Brasília
    Então o coordenador receberá um aviso por data com competência, valor e vencimento
    E o financeiro exibirá o último envio confirmado

  Cenário: Evitar cobrança após o recebimento
    Dado que o aviso antecipado foi enviado em 29/12/2026
    E a mensalidade foi quitada em 30/12/2026
    Quando o sistema verificar os lembretes em 01/01/2027
    Então não enviará o aviso de vencimento
