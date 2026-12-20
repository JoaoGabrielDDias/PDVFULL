# FUNDO DE TROCO 360 — V1.3 Smart OCR Edition

Sistema responsivo de conciliação do fechamento X com contagem física do fundo de troco. Código fonte em HTML, CSS e JavaScript, API Node.js, MongoDB Atlas, Vercel, Tesseract.js, Chart.js, jsPDF, ExcelJS e PWA.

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
Não inclua dados de clientes nos documentos fotografados. Verifique autorização interna para guardar comprovantes, imagens e informações financeiras.

## 3. GitHub + Vercel

Crie um repositório privado e vazio no GitHub. Na pasta do projeto execute:

```bash
git init
git add .
git commit -m "Fundo de Troco 360 V1.1"
git branch -M main
git remote add origin https://github.com/SEU_USUARIO/SEU_REPOSITORIO.git
git push -u origin main
```

Na Vercel: New Project → importe o repositório → Framework Preset Other → adicione as 6 variáveis de ambiente acima → Deploy. A configuração está em `vercel.json`: build `npm run build`, saída `public`, função `/api/index`. Dependências e recursos OCR são copiados durante o build; não versionar `node_modules`, `public/vendor`, nem `.env`. Depois de mudar as variáveis, faça novo deploy. O aplicativo exige HTTPS para a experiência de instalação/PWA no celular.

## 4. Operação e regras

- Semana: **segunda a domingo**, com data operacional confirmada pelo usuário.
- Scanner automático: escolha uma foto na galeria ou tire uma foto na câmera e confirme no aparelho. O OCR inicia sem botão adicional. A foto em resolução maior é lida inicialmente e com contraste reforçado; quando há baixa confiança, ausência ou conflito, tenta tratamento adaptativo de sombras e traços. A opção Leitura profunda força as três tentativas. A foto armazenada permanece separada dos filtros. Use Girar foto se o texto estiver de lado. 
- Comprovante de fechamento X: prioridade exclusiva para DINHEIRO CALCULADO; ignora DINHEIRO INFORMADO, MALOTE, VALE TROCA, ANULA VENDA ONLINE e DIVERGÊNCIA. Aceita PDV com pontilhado e repetição idêntica; prefere DATA MOV e HORA. Reconstrói linhas a partir das posições OCR para auxiliar leitura de colunas e, se possível, relê recortes dos números ampliados com caracteres limitados. Caso falte o campo ou haja divergência, preencha manualmente; as alternativas monetárias reconhecidas são exibidas quando disponíveis. Se a data pertencer a outra semana, abra a indicada sem perder a foto.
- Anotações e outros formatos sem marcadores de comprovante: PDV (números de até 8 dígitos) e VALOR CALCULADO / SOMA CALCULADA / TOTAL CALCULADO / outras expressões com CALCULADO ou CALCULADA. Não usa TOTAL ACUMULADO, TOTAL VENDAS ou outros valores sem rótulo calculado. O campo pode estar na mesma linha ou em uma linha exclusivamente numérica logo abaixo. Valor zero explícito é válido; ausência de informação não se torna zero. Uma anotação como CALCULADO 120 e PDV 7 pode ser interpretada como R$ 120,00, com aviso para revisão. Rótulos PDV/CALCULADO separados por espaços e alguns erros seguros nos rótulos são aceitos. Não se corrige automaticamente dígitos do valor. Se houver leituras conflitantes ou PDV com baixa confiança, revise manualmente. 
- Data e horário: permanecem no histórico e auditoria, preenchidos a partir de informações detectadas ou da data/horário do registro. Confira a seção de data e hora quando o fechamento foi emitido em outro momento. O sistema não exige número de documento/COO. A confirmação manual é necessária antes de salvar qualquer registro.
- Duplicidade: bloqueia a mesma foto comprimida e o mesmo PDV + data + horário dentro da semana. Zeros à esquerda do PDV são ignorados na comparação. Um valor igual no mesmo PDV e dia, mas horário diferente, exige confirmação explícita. Uma foto refeita pode não ter o mesmo hash; isso não comprova identidade do documento. Para corrigir, cancele o registro com justificativa e registre novamente. 
- Migração V1.0/V1.1 → V1.2: mantenha o mesmo MONGODB_DB e as demais variáveis da Vercel. Os registros anteriores com número de documento continuam no banco, sem exibição do número nas novas telas e relatórios. Não é necessária migração destrutiva. O preset Other foi explicitado por framework:null. Após publicar, feche as abas antigas/PWA e carregue a nova versão.
- A pasta exemplos/ contém três comprovantes fictícios PNG para testar o OCR (R$ 1.250,00; zero; R$ 250,50). Use uma semana de teste e não misture os exemplos aos registros reais.
- Soma diária: soma os valores dos documentos válidos, individuais e independentes; não use se o X já acumula valores.
- Acumulado progressivo: usa o último documento de cada PDV (data + horário) e soma esses últimos valores. Pressupõe que cada caixa acumula desde o início da semana, sem reinício. Se houver reinícios, sangrias ou subtotais diferentes, utilize o método correto e ajuste autorizado. Não se soma um acumulado com o acumulado anterior.
- Ajuste: valor líquido autorizado (positivo para entrada/saldo inicial, negativo para retirada) com justificativa. Não soma movimentações que já estejam incluídas no X.
- Conferência: cédulas de R$ 2 a R$ 200 e moedas de R$ 0,01 a R$ 1; cálculos em centavos inteiros. Divergência = físico − esperado. Justificativa obrigatória se diferente de zero. Alterações de documentos ou configurações invalidam a contagem anterior.
- Encerrar: somente após salvar a conferência; bloqueia registros/contagens/configurações. Reabertura exige justificativa. Auditoria informa responsável, data e ação, incluindo contagens. A auditoria é da aplicação, não um livro contábil inviolável; administrador do banco pode alterá-la.
- Histórico e relatórios: lista até 104 semanas; PDF e XLSX da semana selecionada incluem valores, fechamentos, contagem e auditoria. Fotos são consultadas separadamente. Não há envio automático para terceiros.
- PWA: instalar a partir do navegador compatível; cacheia somente recursos estáticos. Login, registros, histórico e conciliação exigem conexão, sem cache de API ou fila offline.
- Conta: esta V1.3 usa uma única conta administrativa por implantação/loja, configurada por variáveis de ambiente, com cookie HttpOnly assinado, sessão de 8 horas, rate limit de login e proteção de origem. Para vários responsáveis individuais, implemente cadastro, papéis e credenciais por matrícula numa próxima versão. Use senha forte e mantenha o repositório privado.
- Armazenamento: fotos são compactadas para JPEG (até 180 mil caracteres base64), e mantidas junto da semana por simplicidade; limite de 70 documentos (inclusive cancelados) e 1.000 eventos por semana para respeitar tamanho BSON. Para muitas lojas/PDVs, migre imagens para armazenamento de objetos e documentos para coleção separada.

## 5. Testes

`npm test`: testes automáticos de valores, semanas, modalidades, OCR, sessão, duplicidade, concorrência, fechamento, cancelamento e auditoria no modo de demonstração.
O layout real do comprovante X da loja não foi fornecido. Envie uma amostra sem dados pessoais para ajustar o parser e testar fotos reais de papel térmico. O MongoDB de produção, Vercel e permissões de câmera do aparelho devem ser validados após implantação.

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

### Leitura de anotações e papel térmico (V1.3)

Escreva em letra de forma, com duas linhas CALCULADO 120,50 e PDV 007, em caneta escura e sobre papel claro. O OCR local é treinado principalmente para texto impresso: caligrafia cursiva, tinta ausente, reflexos e forte borrão podem exigir preenchimento manual. Não há garantia de leitura de manuscritos. A concordância de leituras é usada como apoio; divergências são sinalizadas, nunca escolhidas automaticamente. O botão Voltar retorna à tela anterior e Visão geral abre o dashboard sem apagar o rascunho do scanner.
