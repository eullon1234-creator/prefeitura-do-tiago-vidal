# Instruções de Deploy do `firestore.rules` (v6.17) — Antigravity PC

> **Contexto:** Na versão **v6.17** (commit `044311a`), integramos a autenticação Firebase + RBAC (`campo_auth.js`) no aplicativo da Vigilância Noturna (`guarda.html`) e endurecemos as regras de segurança em `firestore.rules` (exigindo usuário autenticado ativo com permissão RBAC na escrita de `ronda_registros`, `casas_limpezas`, `ronda_vigilancia_registros` e `auditoria_logs`, e restringindo leitura/listagem pública em `ronda_config` e `casas_cidade`).

## Tarefa para o Antigravity no PC

1. **Garantir repositório atualizado:**
   ```bash
   git pull origin main
   ```
2. **Validar a suíte de testes local:**
   ```bash
   node auto_teste.js
   ```
   *(Esperado: 870/870 aprovados, 0 falhas.)*
3. **Publicar `firestore.rules` no projeto Firebase `prefeitura-cc71b`:**
   - **Opção A (via Firebase CLI, se autenticado no PC):**
     ```bash
     firebase deploy --only firestore:rules --project prefeitura-cc71b
     ```
   - **Opção B (via Firebase Console):**
     - Copiar o conteúdo completo de `firestore.rules` para a área de transferência do Windows (`clip < firestore.rules` ou `Get-Content firestore.rules | Set-Clipboard`).
     - Abrir o Firebase Console em: `https://console.firebase.google.com/project/prefeitura-cc71b/firestore/rules`
     - Colar o conteúdo e clicar em **Publicar**.

## Checklist Obrigatório Antes & Depois de Publicar

- [ ] **Antes de publicar:** confirmar no Painel de Usuários (`index.html` → Usuários) que todos os vigilantes já possuem conta ativa com permissão **`ronda_vigilancia = editar`**.
- [ ] **Depois de publicar — testar:**
  1. Login e registro de ponto em `guarda.html` (Vigilância Noturna).
  2. Login e registro em `limpeza.html` e `ronda.html`.
  3. Abertura de chamado **sem login** em `chamado.html` e na aba "Alojado Reclamar" de `limpeza.html`.
  4. Carregamento do Portal do Alojado (`alojado.html`).
- [ ] **Limpeza opcional:** após concluir e validar o deploy, este arquivo (`INSTRUCOES_DEPLOY_FIREBASE_PC.md`) pode ser removido.
