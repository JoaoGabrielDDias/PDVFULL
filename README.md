# FUNDO DE TROCO 360 — V2.8 Retirada Express

Sistema responsivo de conciliação do fechamento X com contagem física do fundo de troco. Código fonte em HTML, CSS e JavaScript, API Node.js, MongoDB Atlas, Vercel, Chart.js, jsPDF, ExcelJS e PWA.

## 1. Testar no computador (sem MongoDB)

Instale Node.js 20 ou superior. Extraia o ZIP, abra a pasta `fundo-troco-360` no VS Code, abra o terminal:

```powershell
npm ci
npm run build
$env:APP_DEMO="1"
npm run dev
```

Abra http://localhost:3000. Usuário de **demonstração local**: `demo`; senha: `demo123`. No Linux/macOS: `APP_DEMO=1 npm run dev`. Esse modo é temporário, os dados são apagados ao reiniciar o servidor e ele não é habilitado na Vercel nem em NODE_ENV=production. Não use para informações reais. Para encerrar pressione Ctrl+C.

## 2. Configurar MongoDB

1. Crie no Atlas um banco exclusivo (`fundo_troco_360`), um usuário do banco com permissões apenas de leitura e escrita nesse banco e permita conexões compatíveis com seu ambiente. Não reutilize a senha de outros projetos.
2. Copie `.env.example` para `.env` (ou configure variáveis diretamente na Vercel). Nunca envie o .env ao GitHub.
3. Preencha:

| Variável | Valor |
|---|---|
| MONGODB_URI | String de conexão privada do Atlas |
| MONGODB_DB | fundo_troco_360 |
| APP_USER | Matrícula/login escolhido |
| APP_PASSWORD | Senha exclusiva, pelo menos 12 caracteres |
| SESSION_SECRET | Segredo aleatório, pelo menos 32 caracteres |
| STORE_CODE | 0254 (ou código alfanumérico da loja) |

Para gerar um segredo: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.
Em ambiente local com MongoDB, use `Remove-Item Env:APP_DEMO -ErrorAction SilentlyContinue` no PowerShell (ou `unset APP_DEMO` no Linux/macOS) e reinicie o servidor.
Verifique autorização interna para guardar informações financeiras e imagens históricas.

## 3. GitHub + Vercel

Crie um repositório privado e vazio no GitHub. Na pasta do projeto execute:

```bash
git init
git add .
git commit -m "Fundo de Troco 360 V2.3"
git branch -M main
git remote add origin https://github.com/SEU_USUARIO/SEU_REPOSITORIO.git
git push -u origin main
```

Na Vercel: New Project → importe o repositório → Framework Preset Other → adicione as 6 variáveis de ambiente acima → Deploy. A configuração está em `vercel.json`: build `npm run build`, saída `public`, função `/api/index`. Dependências de gráficos e relatórios são copiadas durante o build; não versionar `node_modules`, `public/vendor`, nem `.env`. Depois de mudar as variáveis, faça novo deploy. O aplicativo exige HTTPS para a experiência de instalação/PWA no celular.

## 4. Operação V2.3

- O registro é manual: informe data, PDV numérico e valor (zero também é válido). O horário é preenchido automaticamente e pode ser ajustado. Não há scanner, câmera ou Tesseract.
- **Ciclo automático**: inicia no dia seguinte ao último encerramento e termina na data atual de São Paulo. Sem encerramento anterior, inicia na primeira data aberta existente ou hoje. Ao encerrar, a interface abre o próximo ciclo; o último movimento permanece no dashboard. O dia final atualiza na virada do dia. O período personalizado continua disponível (até 366 dias). Registros de ciclos encerrados ficam fora das consultas abertas; não se pode conferir/encerrar períodos sobrepostos. Lançamentos anteriores não encerrados continuam acessíveis em datas personalizadas.
- **Fundo permanente**: começa com R$ 480,00, editável. A última conferência permanece independente do intervalo, inclusive após fechamento. Mudar a meta mantém a contagem anterior e compara ao novo alvo; cada nova conferência grava data, responsável, composição, meta na data e justificativa. O histórico reúne os registros globais novos e as últimas conferências antigas com data disponível.
- **Conferências independentes**: conte apenas o dinheiro a enviar no movimento; saldo esperado = total das X + ajuste autorizado (se houver). Em outra central conte apenas a reserva do fundo; saldo esperado = fundo configurado. Não há soma ou subtração cruzada. Sobra é verde, falta vermelha. As duas contagens exigem justificativa se divergentes.
- Soma diária: soma todos os fechamentos independentes. Progressivo: soma apenas o último X de cada PDV dentro do intervalo; use somente se os valores do caixa acumularem desde o início desse intervalo sem reinício.
- Pode editar um lançamento com justificativa, ou cancelá-lo. O mesmo PDV + data + horário é bloqueado; o mesmo valor no mesmo PDV e dia em horário diferente exige confirmação.
- Alterações de registros invalidam as conferências abertas dos intervalos que abrangem as datas afetadas. Fechamentos de movimento encerrados bloqueiam alterações nas suas datas, inclusive por outro intervalo. Não é possível encerrar dois períodos sobrepostos; reabra o anterior com justificativa.
- Ranking de PDVs usa a modalidade ativa (soma diária ou último acumulado), exclui cancelados e fundo. Histórico, PDF e Excel incluem fundo físico, movimento físico e divergências; relatórios incluem denominações e ranking. Modo escuro, PWA e auditoria continuam disponíveis. A API exige conexão; não existe fila offline.

## 5. Atualização e dados existentes

Mantenha o mesmo MongoDB, código da loja e variáveis de ambiente. A primeira chamada autenticada cria a coleção `movement_ledger_v2` com os registros e metadados da coleção antiga `weeks`. A original permanece intacta, incluindo as imagens históricas. Não há novas imagens. Os fechamentos antigos encerrados mantêm a regra original (fundo 0), pois o fundo não fazia parte dos cálculos anteriores; as contagens conjuntas antigas em aberto não são reutilizadas como movimento. Ajustes e modalidades antigas são mantidos no intervalo semanal original; ao consultar um intervalo personalizado, configure seus ajustes próprios, evitando duplicidade de saldo. A API antiga de escrita fica desativada após a atualização: feche abas/PWA antigas e carregue a V2.3.

O armazenamento usa um documento de movimento por loja, com controle de versão otimista, limite de 25.000 registros e limite preventivo de 13 MiB. Para volumes maiores, arquive períodos e migre para coleções separadas. Faça backup do banco antes da atualização. A auditoria é da aplicação, não inviolável pelo administrador do banco.

`npm test`: testes de centavos, períodos, fundo, importação de registros, duplicidade, edição, concorrência, fechamento e invalidação de conferências sobrepostas. O modo de demonstração não testa o MongoDB de produção.

## 6. Imagens

Imagens oficiais de referência, usadas como miniaturas de identificação visual, do Banco Central do Brasil:
- Cédulas: https://www.bcb.gov.br/content/cedulasemoedas/cedulas_moedas_docs/material_apoio/folder_cedula_200_reais.pdf
- Moedas: https://www.bcb.gov.br/dinheirobrasileiro/segunda-familia-moedas.html
- Sprite: https://www.bcb.gov.br/dinheirobrasileiro/img/2_familia_moedas.png

Não se destinam a impressão ou reprodução física de dinheiro. Não autenticam cédulas/moedas.

## Estrutura

- public/index.html, style.css, app.js: interface.
- public/assets/: miniaturas e ícones.
- public/sw.js, manifest.webmanifest: PWA.
- lib/core.js: regras verificáveis; public/core.js é sua cópia para o navegador.
- api/index.js: API autenticada, validações, persistência e auditoria.
- server.mjs: execução local, build.mjs: bibliotecas locais.
- tests/: testes Node.


A V2.3 usa a mesma coleção movement_ledger_v2. O fundo global usa fundEntries; as contagens antigas dos períodos permanecem intactas. O histórico de movimento possui cartões com filtros e detalhes. Os campos antigos de contagem conjunta são preservados; períodos abertos requerem nova contagem exclusiva do movimento. Em períodos históricos encerrados V2.1 com as duas contagens compatíveis, o movimento histórico é apresentado pela diferença já validada entre elas, sem alterar dados antigos. Sem divisão confiável, mostra apenas a contagem histórica. Fechar movimento não exige contagem do fundo; a retirada é registro manual posterior ao encerramento, não transferência. Cancelar registro de retirada não estorna dinheiro físico. A sugestão de troco escala uma composição de referência e não altera quantidades reais.


## V2.4 — Smart Control Edition
- Menu por blocos, vidro translúcido, fechamento ao tocar fora no celular, Escape e recolhimento no desktop.
- Acompanhamento diário até a data atual: presença de X, inclusive zeradas; não presume que um dia sem X seja dia de operação. Clique para filtrar por data.
- Lote de até 30 X no mesmo dia/horário, validação atômica pelo servidor e trilha de auditoria individual. Nenhum registro é persistido se houver erro.
- Rascunhos de conferência na sessão do navegador (sobrevivem ao recarregamento da mesma aba, não são sincronizados nem confirmados). Descartados se a versão do banco mudar; logout limpa os rascunhos.
- Alertas de conciliação, checklist antes do fechamento, comparação de ciclos encerrados pelo total das X, avisos orientativos de composição do fundo.
- Backup JSON autenticado do ledger da loja; não inclui variáveis de ambiente, senhas ou fotos legadas da coleção antiga. Não há restauração automática. Guarde de forma privada.
- Login único e coleção MongoDB existentes preservados. Sem migração destrutiva. PWA atualiza o cache para 2.4.

## V2.5 — Premium Experience Edition
- Visão geral simplificada; registros recentes, ranking de PDV e controle diário em seções expansíveis.
- Central de notificações no sino: reflete o período selecionado, o fundo permanente e o último movimento encerrado. Leitura local por navegador/usuário; marcar como lida não resolve a pendência nem altera o MongoDB.
- Confirmações e justificativas em diálogos acessíveis, com resumo de valores, ESC, botão de voltar e toque externo para cancelar sem executar.
- Feedback visual de gravação e mensagens de sucesso/erro, bloqueio de interações durante mutações, suporte a tema escuro e preferência de movimento reduzido.
- As regras de negócio, banco, login único e registros anteriores são mantidos. O navegador ainda gerencia o aviso nativo de sair com rascunhos e a instalação PWA.

## V2.6 — Mobile Experience Edition
- Seletor de período recolhido por padrão; expandir para alterar início/fim e aplicar ou voltar ao ciclo automático.
- Registro rápido de X em janela inferior no celular e central no desktop, com data e hora editáveis, zero válido, confirmação de possível repetição e opção de salvar e continuar. Usa a mesma API, auditoria e validações existentes.
- Contadores com abas de cédulas/moedas, quantidades compactas e total/diferença fixos no rodapé mobile (movimento e fundo independentes).
- Busca instantânea por PDV e filtros por data, hoje, zerados e cancelados. A soma filtrada é informativa; não substitui a regra financeira do ciclo.
- Atalhos flutuantes, gesto de atualização da visão geral, restauração de rolagem ao voltar, indicador da última disponibilidade do servidor e vibração breve após registro rápido quando compatível.
- Mantém o login, a coleção MongoDB e as regras de cálculo da V2.5; não modifica registros anteriores. O registro rápido não é salvo até confirmação do servidor.

## V2.7 — Smart Operation Edition
- Sessão rápida de X: resumo dos lançamentos confirmados nessa sessão, soma informativa, opção de limpar apenas o resumo.
- Modo foco na contagem, com total e resultado em cabeçalho fixo; saída e acesso ao resumo da conferência.
- Assistente de fechamento em quatro etapas, validação da contagem salva e da justificativa, confirmação de separação do fundo e encerramento explícito pela API.
- Comprovante de ciclo encerrado em PNG e PDF; compartilhamento nativo de imagem quando suportado, download como alternativa. A retirada só aparece como confirmada se registrada.
- Modo privacidade visual (não é bloqueio de acesso), preferências de dashboard, oito PDVs favoritos e tema automático local.
- Histórico de malotes e filtro de auditoria do período selecionado, preservando registro anterior.
- Rascunhos de movimento e fundo na coleção separada cash_drafts_v1: salvar/restaurar explicitamente, um rascunho por tipo, loja e login. Validação de versão do ledger e revisão do rascunho evita sobreposição ou restauração de dados desatualizados. Nenhuma alteração de saldo até salvar conferência. A coleção é criada no primeiro uso.
- Login único, coleção movement_ledger_v2 e dados existentes preservados.


## V2.8 — Retirada Express
- Retirado o botão redundante de registrar X abaixo do saldo inicial. O menu e o atalho flutuante preservam o lançamento rápido.
- No movimento encerrado, duas ações de comprovantes: WhatsApp (imagem via compartilhamento nativo, texto como alternativa) e Formulário Prosegur (liberado após registrar a retirada física).
- Preparação opcional de PDFs a partir das fotos JPEG/PNG dos comprovantes originais e dos fechamentos X, separados, com nome do período e loja. Um PDF original pode ser baixado com nome padronizado sem alteração. Para PDFs múltiplos ou mistos, use os originais no formulário. Arquivos tratados no navegador; não são armazenados ou enviados à API.
- O formulário corporativo abre em nova aba, com login do Google e anexos escolhidos pelo responsável. Não preenche ou envia automaticamente o formulário, nem armazena credenciais corporativas ou afirma que a submissão foi feita. O resumo interno compartilhado não substitui o recibo original da transportadora.
- Sem alterações no banco de dados ou nas regras financeiras.

## V2.8.1 — Acesso direto Prosegur
- Removida a janela intermediária de preparação de documentos. O botão Formulário Prosegur abre diretamente o Google Forms em nova aba, após registrar a retirada. Anexos e envio são feitos no formulário corporativo. WhatsApp e regras financeiras preservados.

## V2.9 — Smart Reminder & Visual Experience
- Pendências de comprovante por retirada ativa, inclusive registros antigos. A confirmação manual é persistida junto à retirada, com data, usuário e auditoria; cancelar a retirada remove a pendência e uma nova retirada recebe identidade própria. Não confirma envio real ao Google.
- Lembrete a partir da primeira segunda-feira da retirada, repetido de cinco em cinco horas no dispositivo enquanto houver pendência e o app estiver acessível. Adiamento local; confirmação sincronizada entre dispositivos mediante consulta ao servidor. Sem notificações push com app fechado. 
- Linha do tempo do último fechamento, alerta no dashboard, nova disposição responsiva, menu compacto para desktop e feedback visual. Nenhuma mudança nos cálculos ou valores. A versão do ledger avança após confirmação, como nas demais ações auditadas.

## V3.0 — Smart Interaction Edition
- Central de ações rápidas em grade, painel inferior no mobile e popover no desktop. A ação Comprovantes abre a pendência manual mais antiga, ou os detalhes do último ciclo encerrado.
- Registro contínuo por padrão, prévia de zero/possível duplicidade, resumo de sessão e confirmação pela API. Não salva automaticamente.
- Histórico expansível com saldo físico, esperado, status de envio e retirada. Pesquisa global de funções e, por número de PDV ou data completa (DD/MM/AAAA ou AAAA-MM-DD), consulta autenticada à loja, limitada a 30 registros recentes e 10 ciclos correspondentes. Nenhuma alteração de saldos.
- Atalhos Ctrl/Cmd+K (busca), Alt+X (registro rápido), Alt+V (voltar); não interrompem campos de edição, diálogos ou privacidade. Indicador de processamento, animação de carregamento, ajustes de contraste e responsividade com redução de movimento.
- Dados, login, confirmação Prosegur, auditoria e lógica financeira preservados.

## V3.1 — Connected Edition
- WhatsApp: mensagens de movimento, parcial diária e fundo, compartilhamento manual. Documentos: upload explícito de PDF/JPG/PNG de 2 MB, índice por período (últimos 100 arquivos), relatórios locais. Não envia ao formulário Prosegur.
- Google: crie uma conta de serviço dedicada no projeto Google Cloud aprovado pela empresa, habilite Drive API e Sheets API, conceda acesso apenas à pasta de um **Drive compartilhado** e à planilha dedicada. Use variáveis privadas no Vercel: GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_PRIVATE_KEY (PEM com quebras de linha ou \n), GOOGLE_DRIVE_FOLDER_ID, GOOGLE_SHEET_ID. Não coloque chaves no GitHub. Verifique a conexão no sistema. A sincronização manual reescreve somente a aba FT360_Movimentos, até 150 ciclos. A pasta recebe arquivos com loja, período e tipo no nome. Permissões corporativas são pré-requisito; não há login Google individual nesta versão.
- Push: gere chaves com npx web-push generate-vapid-keys e configure VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto: do responsável). Configure CRON_SECRET com segredo aleatório longo. A inscrição exige permissão do navegador, por dispositivo; notificações não incluem valores nem dados de caixa na tela bloqueada. O teste é manual; a entrega depende do dispositivo. A execução padrão é diária, 02:30 UTC (23:30 em São Paulo no dia anterior, com janela de uma hora no Hobby). Intervalos 3/5/12h funcionam como frequência mínima se o agendamento for mais frequente, e controlam o lembrete em aplicativo. Para vários envios por dia, configure agendamento compatível com seu plano. Não é promessa de notificação exata de 5 em 5 horas com app fechado.
- Backup automático desativado por padrão, exige autorização explícita no app, Drive verificado e CRON_SECRET. O backup integral do ledger é enviado ao Drive, sem substituir a base MongoDB. Documentos e preferências em coleções separadas; não altera cálculos. Não há restauração automática ou exclusão de backups.
- Integrações falham de forma explícita quando não configuradas, não transferem dados em modo demo e não exigem novas credenciais para o login do aplicativo.


## V3.2 — Smart Alerts Edition

- Central de alertas com filtros, preferências por usuário/dispositivo e destino para as telas de resolução. Marcar como lida não resolve a pendência.
- Lembrete de X no horário definido (padrão 21:00 de São Paulo), lista opcional de PDVs esperados, alertas de dias sem X sem presumir operação, retirada pendente e ciclo aberto (padrão 14 dias).
- Possíveis repetições de X positivas com mesmo PDV, valor e dia; valores atípicos no modo diário com pelo menos cinco X anteriores em 28 dias, valor >= 2 vezes a mediana e diferença >= R$ 100. São sugestões de investigação, não bloqueiam nem alteram registros.
- Fundo: divergência em duas das últimas três conferências conhecidas; lembrete periódico opcional (desativado por padrão). Fundo segue independente do movimento.
- Saúde operacional calcula critérios aplicáveis do período e fundo, excluindo retirada/comprovante antes de encerrar e retiradas desnecessárias. Resumo da liderança para copiar ou compartilhar manualmente no WhatsApp.
- Push usa as preferências do dispositivo. Configure as chaves VAPID e CRON_SECRET no ambiente Vercel (nunca no repositório), autorize o navegador e teste em Integrações. O cron padrão é diário (23h30 em São Paulo, janela de uma hora); intervalos de 3/5/12/24 horas funcionam como mínimo entre tentativas, não como promessa de entrega nesse intervalo. Para verificações mais frequentes em segundo plano, use agendamento compatível com seu plano Vercel ou um agendador autorizado que chame o endpoint cron existente. Lembretes no app aberto seguem os horários e intervalos configurados. Push não inclui valores monetários na tela bloqueada.
- Dados existentes preservados. Não exige migração do ledger nem muda a autenticação.


### V3.2.1 — Acesso protegido
Login mais compacto, responsivo e com opção de mostrar senha e lembrar somente a matrícula no dispositivo. A senha continua obrigatória; nenhum token ou senha é salvo pela preferência. A detecção de valores atípicos está temporariamente desativada em todas as notificações (inclusive push e preferências antigas); os demais alertas continuam disponíveis.


### V3.2.2 — Auditoria em reais
Eventos em cartões por data de auditoria (São Paulo), valores em reais, comparativos e motivos, composição, busca, filtros, paginação de 50 e exportação PDF/Excel. O detalhe persistido é preservado; quando a estrutura histórica não é reconhecida, o sistema apresenta o original sem inferir valores. Limite existente de até 500 eventos por consulta, incluindo o fundo independente. Diferenças de correção representam o lançamento, não uma nova alteração financeira.
