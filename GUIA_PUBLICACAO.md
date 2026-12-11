# Guia de Publicação — AimMetrics 3D (GitHub Pages + Google Sheets & Drive)

Com este passo a passo (~3 minutos), seus conhecidos vão abrir **apenas um link no navegador**, fazer o questionário + os 8 modos, e **todos os dados vão cair automaticamente** na sua Planilha Google e na sua pasta do Google Drive (sem ninguém precisar baixar nem enviar arquivo!).

---

## Passo 1 — Configurar o recebimento automático (Google Sheets + Drive)

1. Abra [https://sheets.new](https://sheets.new) para criar uma Planilha Google nova (ex.: dê o nome **`AimMetrics 3D — Dados`**).
2. No menu superior, clique em **Extensões → Apps Script**.
3. Apague o código padrão e cole todo o conteúdo do arquivo **`google-apps-script/Code.gs`** deste projeto.
4. Clique no ícone de **Salvar** (`Ctrl + S`).
5. No canto superior direito, clique em **Implantar → Nova implantação**.
   - Clique na engrenagem ao lado de "Selecionar tipo" e escolha **App da Web**.
   - **Executar como:** `Eu`
   - **Quem pode acessar:** `Qualquer pessoa`
   - Clique em **Implantar** e autorize o acesso à sua conta Google.
6. **Copie a URL do App da Web** gerada (ela termina com `/exec`).

> Sempre que alguém terminar os 8 modos, o script vai criar automaticamente:
> - Aba **`Participantes`**: 1 linha por pessoa + link direto para o JSON completo no seu Drive.
> - Aba **`Resumo_Por_Modo`**: 8 linhas por pessoa (1 por modo, com todas as 73 métricas prontas para Excel/Pandas).
> - Pasta **`AimMetrics_3D_Datasets`** no seu Google Drive com o JSON bruto de cada participante (todos os tiros e trajetórias do mouse).

---

## Passo 2 — Conectar a URL no projeto

Escolha **uma** das duas formas:
- **Forma rápida (direto no código):** abra `src/config.ts` e cole a URL `/exec` na constante `DEFAULT_CLOUD_ENDPOINT_URL`.
- **Forma via GitHub Secret (opcional):** no seu repositório do GitHub, vá em **Settings → Secrets and variables → Actions → New repository secret**, crie `VITE_CLOUD_ENDPOINT_URL` com a URL `/exec`.

---

## Passo 3 — Publicar de graça no GitHub Pages

1. Crie um repositório público novo no GitHub chamado **`aimmetrics-3d`** (sem README inicial).
2. No terminal, dentro da pasta do projeto (`C:\Users\R2\Desktop\projetos\aim-trainer-3d`), rode:
   ```bash
   git init
   git branch -M main
   git add .
   git commit -m "AimMetrics 3D: coleta de dados de mira e mouse"
   git remote add origin https://github.com/SEU_USUARIO/aimmetrics-3d.git
   git push -u origin main
   ```
3. No repositório do GitHub, vá em **Settings → Pages**:
   - Em **Build and deployment → Source**, selecione **GitHub Actions**.
4. Aguarde ~1 minuto na aba **Actions** — o workflow `Deploy AimMetrics 3D to GitHub Pages` já está pronto e vai publicar automaticamente!
5. Seu link público estará pronto em:
   `https://SEU_USUARIO.github.io/aimmetrics-3d/`

Agora é só mandar o link para seus conhecidos no WhatsApp ou Discord!
