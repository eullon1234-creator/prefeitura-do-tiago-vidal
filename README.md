# 🏗️ Prefeitura de Canteiro — Gestão Integrada de Alojamentos e Campo (v6.18)

> 🌐 **Sistema Online (GitHub Pages):**  
> 👉 **[https://eullon1234-creator.github.io/prefeitura-do-tiago-vidal/](https://eullon1234-creator.github.io/prefeitura-do-tiago-vidal/)**
>
> 📺 **Apresentação Interativa & Vídeo de Integração (Telão):**  
> 👉 **[apresentacao.html](https://eullon1234-creator.github.io/prefeitura-do-tiago-vidal/apresentacao.html)**

Sistema web progressivo (**PWA Offline-First**) para gestão completa de alojamentos, casas na cidade, equipes de campo, manutenção por QR Code, fábrica de gelo, vigilância noturna e portal do colaborador.

---

## 📱 6 Aplicativos PWA Independentes (Android, iPhone e PC)

Cada frente possui seu próprio `manifest-*.json`, ícones dedicados, botão de instalação em 1 clique e suporte a tela cheia (incluindo *safe-area* para iOS Dynamic Island):

| Aplicativo | Arquivo | Público / Função | Autenticação |
| :--- | :--- | :--- | :--- |
| **Painel de Gestão (Prefeito)** | `index.html` | Administração completa em 18 módulos | Firebase Auth + RBAC (`auth.js`) |
| **App de Campo (Hub)** | `campo.html` | Hub operacional liberado por frente | Firebase Auth + RBAC (`campo_auth.js`) |
| **Limpeza, Ar & QR 3-em-1** | `limpeza.html` | Faxina, ar-condicionado, chamado sem senha e plaquinha de auditoria | Híbrido (`campo_auth.js` + QR público) |
| **Ronda Sanitários & Gelo** | `ronda.html` | Banheiros, bebedouros e Máquina de Gelo | Firebase Auth + RBAC (`campo_auth.js`) |
| **Vigilância Noturna** | `guarda.html` | Ronda patrimonial (18h–06h) com QR, GPS e trava anti-fraude | Firebase Auth + RBAC (`campo_auth.js`) |
| **Portal Meu Canteiro** | `alojado.html` | Meu Quarto, crachá digital, cardápio, mural, chamados e sorteio ao vivo | Acesso por nome/matrícula ou quarto |

---

## 🔐 Segurança, Autenticação & RBAC (18 Módulos)

* **Login individual via Firebase Auth** (`auth.js` no painel administrativo e `campo_auth.js` em todos os apps de campo, incluindo `guarda.html`).
* **Aprovação pelo administrador:** novos usuários solicitam acesso e ficam em status `pendente` até aprovação.
* **Matriz granular em 18 módulos:** `bloqueado`, `ver` ou `editar`, mais permissões extras (`podeExcluir`, `podeExportar`, `gerenciarUsuarios`).
* **Regras de segurança endurecidas ([`firestore.rules`](firestore.rules)):**
  * Escritas operacionais (`ronda_registros`, `casas_limpezas`, `ronda_vigilancia_registros`, `auditoria_logs`) exigem usuário autenticado ativo com permissão RBAC.
  * `ronda_config` restrito a usuários ativos; `casas_cidade` bloqueia listagem pública (`list`) mantendo `get` individual por QR.
  * Portais públicos legítimos (`alojado.html`, `chamado.html`, plaquinha digital de auditoria e avaliações de refeição) preservados com validação estrita de schema.

---

## 🛠️ Principais Funcionalidades

1. **Dashboard Executivo & Mapa Visual de Quartos:**
   * Controle cama a cama (880 vagas / 220 quartos / 10 blocos), deduplicação e ordenação automática de quartos, busca rápida na realocação e agrupamento de camas no cadastro de novo alojado.
   * Semáforo diário de faxina e ciclo preventivo de 30 dias do ar-condicionado (NR-18 / NR-24).
2. **QR Code Único 3-em-1 por Quarto + Placas A4:**
   * Uma placa na porta atende: **(1) Manutenção** (com login), **(2) Alojado Reclamar** (sem senha) e **(3) Plaquinha Digital de Auditoria**.
3. **Alojados, Móveis, Vistoria & Termos A4:**
   * Check-in individual e em lote, foto 1:1 com recorte (Cropper.js + cache local), vistoria de patrimônio e Termo de Responsabilidade oficial (horário de silêncio atualizado para **20h às 06h**).
4. **Casas na Cidade & ERP Urbano:**
   * Busca de endereço por CEP, moradores, controle de internet, faxinas por QR e gestão de despesas (aluguel, água, energia, manutenção).
5. **Operações de Campo & Hidratação:**
   * Ronda de banheiros/bebedouros, módulo exclusivo da **Máquina de Gelo** (produção, expedição por frente, saldo real do freezer e Excel executivo) e **Vigilância Noturna** com GPS e trava anti-fraude de 10 minutos.
6. **Portal do Alojado & Sorteio Motivacional Ao Vivo:**
   * Documento único enxuto (`config_sistema/portal_morador`) para economia máxima de cota Firestore, cardápio com avaliação, mural de avisos, crachá digital e globo de sorteio em tempo real.
7. **Apresentação Interativa & Vídeo de Integração (`apresentacao.html`):**
   * **Tour Completo (14 Prints Reais):** holofote interativo destacando botões e painéis, narração via voz Google PT-BR e troca automática para MP3s do Fish Audio (`audios_apresentacao/slide-01.mp3` a `slide-14.mp3` — roteiro em `audios_apresentacao/ROTEIRO_FISH_AUDIO.txt`).
   * **Vídeo Cinema 3D (HD 16:9):** guia de integração **Pode ✅ / Não Pode ❌** (silêncio 20h–06h), legendas sincronizadas, trilha com *sidechain ducking* e Quiz Relâmpago 3-2-1 pronto para telão.
8. **Performance 4G/3G & Offline-First (`sw.js` v6.18):**
   * Pré-cache enxuto (imagens pesadas otimizadas em -87% e mídia de apresentação em cache sob demanda), estratégia *Network-First* para todos os apps e fila offline com reenvio automático.

---

## 💻 Execução Local (PC) & Deploy

### Servidor Local (Windows — 1 clique)
Execute **`iniciar_sistema.bat`** ou via terminal:
```bash
python -m uvicorn app:app --host 0.0.0.0 --port 8000 --reload
```
Acesse em `http://localhost:8000` (o backend `app.py` serve a pasta `frontend/`, mantida em paridade 100% com a raiz).

### Deploy Web
* **GitHub Pages** e **Netlify** (`netlify.toml`) publicam diretamente a raiz do repositório (`main`).
* **Regras do Firestore:** publicar `firestore.rules` no projeto Firebase `prefeitura-cc71b` via `firebase deploy --only firestore:rules` ou Firebase Console.

### Suíte de Testes Automatizados
```bash
node auto_teste.js
```
Valida sintaxe, integridade estrutural, regras de negócio, segurança (`firestore.rules` + `CampoAuth`) e paridade 100% entre raiz e `frontend/` (**870 testes**).

---

## 📁 Estrutura Principal do Repositório

```text
prefeitura-do-tiago-vidal/
├── index.html                  # Painel Administrativo Principal (18 módulos)
├── app.js                      # Lógica principal do painel, sync Firebase e relatórios
├── auth.js                     # Autenticação Firebase + RBAC do painel
├── campo_auth.js               # Autenticação compartilhada + RBAC dos apps de campo
├── campo.html                  # App de Campo (hub por frente)
├── limpeza.html                # App QR 3-em-1 (Manutenção, Alojado e Auditoria)
├── ronda.html                  # App Ronda de Sanitários, Bebedouros e Gelo
├── guarda.html                 # App Vigilância Noturna (QR + GPS + RBAC)
├── alojado.html                # Portal do Alojado (Meu Canteiro)
├── chamado.html                # Formulário público de abertura de chamados
├── apresentacao.html           # Apresentação com 14 prints + Vídeo HD de Integração
├── sw.js                       # Service Worker PWA Offline-First (v6.18)
├── firestore.rules             # Regras de segurança RBAC do Cloud Firestore
├── auto_teste.js               # Suíte automatizada (870 verificações)
├── app.py                      # Backend FastAPI / SQLite local
├── export_oficial.py           # Exportação da planilha Excel oficial (4 abas)
├── prints_apresentacao/        # 14 prints reais + coordenadas de destaque
├── videos_apresentacao/        # Vídeo Cinema 3D HD 16:9 de integração
├── audios_apresentacao/        # Áudios MP3 + roteiros (ROTEIRO_FISH_AUDIO.txt)
└── frontend/                   # Espelho sincronizado para o servidor local app.py
```
