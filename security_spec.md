# Especificação de Segurança — REIS GÁS PRO (Phase 0 TDD)

## 1. Invariantes de Dados e Segurança
1. Nenhum usuário não autenticado ou com e-mail não verificado (`email_verified == false`) pode ler ou gravar documentos.
2. Nenhum usuário pode elevar o próprio perfil (`role`) para `OWNER`, `MANAGER`, `CASHIER`, `STOCK`, `SALESPERSON` ou `DRIVER` durante o auto-cadastro; apenas o `OWNER` (ou proprietário inicial verificado) pode atribuir cargos e ativar contas.
3. Entregadores (`DRIVER`) só podem listar e ler entregas onde `driverId == request.auth.uid`, e só podem alterar campos de andamento/comprovante da entrega (`status`, `locationConsent`, `lat`, `lng`, `proofNote`, `receiverName`, `updatedAt`).
4. Registros imutáveis (`stock_movements`, `cash_movements`, `delivery_events`, `audit_logs`) jamais podem ser editados ou excluídos por nenhum perfil, nem pelo `OWNER`.
5. Vendas (`sales`), lançamentos financeiros (`financial_entries`) e documentos fiscais (`fiscal_documents`) não podem ser excluídos; cancelamentos exigem justificativa (`cancelReason`) e travam alterações posteriores ao estado terminal (`CANCELADA`).
6. Todos os documentos exigem IDs alfanuméricos válidos (`^[a-zA-Z0-9_-]+$`, `<= 128` chars), timestamps de servidor (`request.time`) na criação/atualização e verificação estrita de chaves (`hasAll` + `hasOnly` na criação e `affectedKeys().hasOnly(...)` na atualização).
7. Caixas fechados (`status == 'FECHADO'`) não podem sofrer alterações comuns.
8. Emissão fiscal em produção (`environment == 'PRODUCAO'`) permanece bloqueada enquanto a configuração fiscal da unidade não estiver validada (`fiscalValidated == true`).

## 2. "Dirty Dozen" Payloads Adversariais (Todos devem receber `PERMISSION_DENIED`)
1. **Escalada de Privilégio no Cadastro**: `POST /users/{uid}` por usuário comum com `role: "OWNER", active: true`.
2. **Auto-Promoção em Atualização**: `PATCH /users/{uid}` pelo próprio `CASHIER` alterando `role: "OWNER"`.
3. **Spoofing de E-mail Não Verificado**: Escrita com `email == "diegofrritas.1@gmail.com"` e `email_verified: false`.
4. **Campo Fantasma (Shadow Update)**: `POST /products/{id}` incluindo campo extra `adminOverride: true`.
5. **Poisoning de ID**: `PUT /products/invalid..path..1500chars` violando `isValidId()`.
6. **Exclusão de Venda**: `DELETE /sales/{saleId}` mesmo por `OWNER`.
7. **Cancelamento Sem Justificativa**: `PATCH /sales/{saleId}` para `status: "CANCELADA"` sem `cancelReason` válido (`>= 5` chars).
8. **Alteração Pós-Cancelamento**: `PATCH /sales/{saleId}` quando `existing().status == "CANCELADA"`.
9. **Leitura Global Sem Filtro / Acesso Cruzado de Entregador**: `LIST /delivery_orders` por `DRIVER` tentando ler entrega de outro motorista.
10. **Falsificação de Timestamp**: `POST /sales/{saleId}` com `createdAt` retroativo diferente de `request.time`.
11. **Adulteração de Log de Auditoria**: `PATCH` ou `DELETE /audit_logs/{logId}` pelo autor ou por `OWNER`.
12. **Movimentação de Estoque Negativa ou Sem Autor**: `POST /stock_movements/{id}` com `quantity: -50` ou `userId != request.auth.uid`.
