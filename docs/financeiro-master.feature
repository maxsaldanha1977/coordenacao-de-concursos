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
