# 🍻 Bar Fefê — Cardápio Digital & Comanda em Tempo Real

Aplicação web completa para substituir a comanda de papel no bar: os convidados escaneiam o QR Code, digitam o nome (salvo automaticamente no navegador), fazem pedidos pelo celular e acompanham a conta parcial em tempo real, enquanto o balcão recebe alertas sonoros instantâneos e gerencia todas as contas.

---

## 📁 Estrutura do Repositório

- `/backend` — API em **Node.js + TypeScript + Fastify + Prisma + PostgreSQL**, com **Server-Sent Events (SSE)** para tempo real, upload de fotos e `docker-compose.yml` pronto para VPS.
- `/frontend` — Aplicação **Next.js + Tailwind CSS** (tema *Boteco Moderno*), pronta para deploy na **Vercel** (`/` para Convidados e `/admin` para o Balcão).

---

## 🚀 Passo 1: Deploy do Backend na sua VPS (Docker Compose)

1. Na sua VPS, clone este repositório e entre na pasta `backend`:
   ```bash
   git clone <URL_DO_SEU_REPOSITORIO> bar-fefe
   cd bar-fefe/backend
   ```

2. Crie o arquivo `.env` na pasta `backend` definindo a sua senha de Admin (`ADMIN_PIN`) e um segredo JWT:
   ```bash
   cat <<EOF > .env
   PORT=3333
   POSTGRES_USER=barfefe
   POSTGRES_PASSWORD=troque_essa_senha_do_banco
   POSTGRES_DB=barfefe
   ADMIN_PIN=2026
   JWT_SECRET=segredo_muito_forte_aniversario_bar_fefe
   CORS_ORIGIN=*
   EOF
   ```

3. Suba o banco PostgreSQL + API em background:
   ```bash
   docker compose up -d --build
   ```
   *(O container da API já cria todas as tabelas automaticamente com `prisma db push` ao iniciar!)*

4. **(Opcional)** Se quiser pré-popular o cardápio com categorias e bebidas de exemplo para só editar os preços depois:
   ```bash
   docker exec -it bar-fefe-api npx tsx prisma/seed.ts
   ```

5. **HTTPS no Proxy Reverso da VPS (Importante!):**
   Como o frontend na Vercel roda em `https://`, aponte um subdomínio em HTTPS (ex: `https://api-bar.seudominio.com`) para `http://127.0.0.1:3333`:
   - **Se usar Caddy:**
     ```caddyfile
     api-bar.seudominio.com {
         reverse_proxy localhost:3333
     }
     ```
   - **Se usar Nginx (adicione `proxy_buffering off;` para o tempo real SSE fluir na hora):**
     ```nginx
     location / {
         proxy_pass http://127.0.0.1:3333;
         proxy_http_version 1.1;
         proxy_set_header Connection '';
         proxy_set_header Host $host;
         proxy_buffering off;
         proxy_cache off;
     }
     ```

---

## 🌐 Passo 2: Deploy do Frontend na Vercel

1. Importe este repositório na **Vercel**.
2. Em **Root Directory**, selecione `frontend`.
3. Em **Environment Variables**, adicione:
   - `NEXT_PUBLIC_API_URL` = `https://api-bar.seudominio.com` *(sem `/` no final)*
4. Clique em **Deploy**!

---

## 🎉 Passo 3: Preparando o Bar na Sexta/Sábado

1. Acesse `https://seu-app.vercel.app/admin` e digite o seu `ADMIN_PIN`.
2. Vá na aba **Pix & QR Code**:
   - Configure o **Nome do Bar / Festa** e a **Chave Pix** do seu vô.
   - Clique em **"Imprimir Plaquinha de QR Code"** para imprimir os códigos e colar nas mesas/balcão.
3. Vá na aba **Cardápio & Produtos**:
   - Cadastre as bebidas e porções (e se alguma cerveja acabar durante a festa, basta 1 toque em **Disponível / Esgotado**).
4. No sábado, deixe a aba **Fila do Balcão** aberta num celular/tablet/notebook atrás do balcão com **Som Ativo** — cada pedido novo apita na hora!

---

## 💻 Rodando Localmente (Desenvolvimento)

1. **Backend:**
   ```bash
   cd backend
   cp .env.example .env
   # Aponte DATABASE_URL no .env para um PostgreSQL local
   npm install
   npx prisma db push
   npm run prisma:seed
   npm run dev
   ```
2. **Frontend:**
   ```bash
   cd frontend
   cp .env.example .env.local
   npm install
   npm run dev
   ```
   - Cardápio do Convidado: `http://localhost:3000`
   - Painel do Balcão / Admin: `http://localhost:3000/admin`
