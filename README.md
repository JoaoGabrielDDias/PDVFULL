# FUNDO DE TROCO 360 — V2.2 Controle de Caixa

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
git commit -m "Fundo de Troco 360 V2.2"
git branch -M main
git remote add origin https://github.com/SEU_USUARIO/SEU_REPOSITORIO.git
git push -u origin main
```

Na Vercel: New Project → importe o repositório → Framework Preset Other → adicione as 6 variáveis de ambiente acima → Deploy. A configuração está em `vercel.json`: build `npm run build`, saída `public`, função `/api/index`. Dependências de gráficos e relatórios são copiadas durante o build; não versionar `node_modules`, `public/vendor`, nem `.env`. Depois de mudar as variáveis, faça novo deploy. O aplicativo exige HTTPS para a experiência de instalação/PWA no celular.

## 4. Operação V2.2

- O registro é manual: informe data, PDV numérico e valor (zero também é válido). O horário é preenchido automaticamente e pode ser ajustado. Não há scanner, câmera ou Tesseract.
- **Períodos personalizados**: selecione início e fim (até 366 dias), inclusive entre semanas, por exemplo 06/12 a 19/12. A data do movimento deve estar dentro do intervalo. Um mesmo lançamento aparece em todos os intervalos que contêm sua data, sem cópia ou duplicação. O histórico lista os últimos 150 períodos em que houve alguma operação.
- **Fundo de caixa**: inicia em R$ 480,00, configurável para a loja, separado do movimento. A alteração afeta períodos abertos, invalida somente as conferências abertas do fundo e é auditada. Períodos encerrados preservam o fundo utilizado ao fechar.
- **Conferências independentes**: conte apenas o dinheiro a enviar no movimento; saldo esperado = total das X + ajuste autorizado (se houver). Em outra central conte apenas a reserva do fundo; saldo esperado = fundo configurado. Não há soma ou subtração cruzada. Sobra é verde, falta vermelha. As duas contagens exigem justificativa se divergentes.
- Soma diária: soma todos os fechamentos independentes. Progressivo: soma apenas o último X de cada PDV dentro do intervalo; use somente se os valores do caixa acumularem desde o início desse intervalo sem reinício.
- Pode editar um lançamento com justificativa, ou cancelá-lo. O mesmo PDV + data + horário é bloqueado; o mesmo valor no mesmo PDV e dia em horário diferente exige confirmação.
- Alterações de registros invalidam as conferências abertas dos intervalos que abrangem as datas afetadas. Fechamentos de movimento encerrados bloqueiam alterações nas suas datas, inclusive por outro intervalo. Não é possível encerrar dois períodos sobrepostos; reabra o anterior com justificativa.
- Ranking de PDVs usa a modalidade ativa (soma diária ou último acumulado), exclui cancelados e fundo. Histórico, PDF e Excel incluem fundo físico, movimento físico e divergências; relatórios incluem denominações e ranking. Modo escuro, PWA e auditoria continuam disponíveis. A API exige conexão; não existe fila offline.

## 5. Atualização e dados existentes

Mantenha o mesmo MongoDB, código da loja e variáveis de ambiente. A primeira chamada autenticada cria a coleção `movement_ledger_v2` com os registros e metadados da coleção antiga `weeks`. A original permanece intacta, incluindo as imagens históricas. Não há novas imagens. Os fechamentos antigos encerrados mantêm a regra original (fundo 0), pois o fundo não fazia parte dos cálculos anteriores; as contagens conjuntas antigas em aberto não são reutilizadas como movimento. Ajustes e modalidades antigas são mantidos no intervalo semanal original; ao consultar um intervalo personalizado, configure seus ajustes próprios, evitando duplicidade de saldo. A API antiga de escrita fica desativada após a atualização: feche abas/PWA antigas e carregue a V2.2.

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


A V2.2 usa a mesma coleção movement_ledger_v2. Os campos antigos de contagem conjunta são preservados; períodos abertos requerem nova contagem exclusiva do movimento. Em períodos históricos encerrados V2.1 com as duas contagens compatíveis, o movimento histórico é apresentado pela diferença já validada entre elas, sem alterar dados antigos. Sem divisão confiável, mostra apenas a contagem histórica. Fechar movimento não exige contagem do fundo; a retirada é registro manual posterior ao encerramento, não transferência. Cancelar registro de retirada não estorna dinheiro físico. A sugestão de troco escala uma composição de referência e não altera quantidades reais.
