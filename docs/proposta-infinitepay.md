# Mensalidades via InfinitePay

**Situação — proposta aprovada para implementação futura.** Retomar quando o sistema tiver um endereço público HTTPS para receber as notificações da InfinitePay. A integração ainda não está ativa.

## Fluxo previsto

1. Gerar automaticamente uma cobrança por coordenador e competência, respeitando as regras de isenção e as mensalidades já existentes.
2. Em **Pagar mensalidade**, abrir o Checkout Integrado da InfinitePay para Pix ou cartão de crédito, à vista ou parcelado conforme disponibilidade.
3. Ao receber o aviso de pagamento, consultar a InfinitePay pelo servidor usando `payment_check`. Conferir aprovação, cobrança, transação e valor antes da baixa. O redirecionamento do navegador ou o aviso isolado não comprovam pagamento.
4. Registrar o recebimento uma única vez, mesmo com avisos repetidos ou baixa manual anterior. Atualizar o acesso conforme a cobertura da mensalidade, disponibilizar o comprovante e registrar a operação na auditoria.
5. No **Financeiro** do master, mostrar coordenador, competência, valor, data, meio de pagamento, origem, situação e identificador da transação. Preservar a baixa manual.

## Ao retomar

- Confirmar o endereço HTTPS público, a conta recebedora e a InfiniteTag. Configurar a chave de API em segredo no servidor, sem incluí-la no repositório.
- Revisar a [documentação oficial do Checkout Integrado](https://ajuda.infinitepay.io/pt-BR/articles/10766888-como-usar-o-checkout-integrado-da-infinitepay) e os [cenários do financeiro](financeiro-master.feature).
- Validar o tratamento de cancelamentos e estornos de cartão. Prever conciliação das devoluções de Pix pelo aplicativo ou pela conta web.
- Avaliar separadamente o débito recorrente automático no cartão. Na primeira etapa, o coordenador inicia cada pagamento.
