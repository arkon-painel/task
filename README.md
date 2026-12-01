# TaskFlow Cloud — Vercel + Supabase

O TaskFlow Cloud mantém o visual e os recursos do TaskFlow e adiciona autenticação por e-mail/senha e sincronização dos dados na nuvem.

## Arquitetura

- **Vercel:** hospeda a interface e a função `/api/config`.
- **Supabase Auth:** cria e autentica contas.
- **Supabase Database:** armazena as tarefas em `public.taskflow_data`.
- **RLS:** cada conta só pode consultar e alterar a própria linha.
- O navegador mantém um cache local, mas a nuvem é a fonte de dados após o login.

> Não use a chave `service_role` no navegador ou no projeto. O TaskFlow usa somente a chave pública `anon` e políticas RLS.

## 1. Criar o projeto Supabase

1. Acesse https://supabase.com e crie um projeto.
2. Guarde a senha do banco em local seguro.
3. No painel, abra **SQL Editor**.
4. Abra o arquivo `supabase-schema.sql`, copie todo o conteúdo e execute.
5. Em **Project Settings → API** (ou **Data API**, conforme a versão do painel), copie:
   - Project URL
   - Project API key pública `anon` / `publishable`

## 2. Configurar autenticação

1. No Supabase, abra **Authentication → URL Configuration**.
2. Depois de publicar no Vercel, defina **Site URL** como o endereço de produção do TaskFlow, por exemplo `https://seu-projeto.vercel.app`.
3. Adicione esse mesmo endereço à lista de **Redirect URLs**.
4. Em **Authentication → Providers → Email**, mantenha o login por e-mail habilitado.
5. A confirmação de e-mail pode ficar habilitada. Nesse caso, o usuário deverá confirmar o cadastro antes do primeiro login.

## 3. Publicar no Vercel

1. Crie uma conta em https://vercel.com, se ainda não tiver.
2. Crie um repositório no GitHub e envie todos os arquivos desta pasta para a raiz do repositório.
3. No Vercel, selecione **Add New → Project** e importe o repositório.
4. Não é necessário escolher framework nem comando de build. O projeto é estático e usa a função nativa da pasta `api`.
5. Antes de concluir, abra **Environment Variables** e cadastre:

| Nome | Valor |
|---|---|
| `SUPABASE_URL` | Project URL do Supabase |
| `SUPABASE_ANON_KEY` | Chave pública `anon` / `publishable` do Supabase |

6. Selecione os ambientes **Production**, **Preview** e **Development**, conforme desejar.
7. Clique em **Deploy**.

A função `/api/config` entrega ao navegador apenas a URL do projeto e a chave pública. A proteção dos registros é feita pelas políticas RLS do Supabase.

## 4. Configurar URL de retorno

Após o primeiro deploy:

1. Copie o endereço `https://...vercel.app`.
2. No Supabase, atualize **Authentication → URL Configuration**:
   - Site URL: endereço do Vercel.
   - Redirect URLs: adicione o endereço do Vercel.
3. Faça um novo deploy no Vercel se tiver alterado variáveis de ambiente.

## 5. Primeiro acesso e migração

1. Abra o endereço do TaskFlow no Vercel.
2. Clique em **Criar conta** e informe e-mail e senha.
3. Confirme o e-mail, se a confirmação estiver habilitada.
4. Entre com a conta criada.

Se o navegador tiver dados locais antigos do TaskFlow no mesmo domínio, o primeiro login sem dados na nuvem tenta migrá-los automaticamente. Se os dados estiverem no arquivo aberto localmente ou em outro endereço, use **Exportar** na versão antiga e **Importar** na versão Cloud após entrar.

## 6. Teste de sincronização

1. Crie uma tarefa no primeiro dispositivo.
2. Aguarde o indicador mostrar **Salvo na nuvem**.
3. Abra o mesmo endereço do Vercel em outro navegador ou celular.
4. Entre com a mesma conta. As tarefas deverão aparecer.

## Observações

- A sincronização ocorre após alterações, com pequeno intervalo para agrupar gravações; o aplicativo também verifica atualizações na nuvem periodicamente e ao voltar para a aba.
- A recorrência continua sendo gerada pelo aplicativo quando ele está aberto ou quando é aberto novamente; não é um agendador de servidor executando com o navegador fechado.
- Cada conta tem seu próprio conjunto de tarefas.
- O arquivo JSON exportado é uma cópia de segurança.
- Não compartilhe sua senha do Supabase nem credenciais privadas. Nunca cadastre a chave `service_role` nas variáveis usadas pelo navegador.

## Desenvolvimento local

Para testar a função `/api/config`, use a CLI do Vercel:

```bash
npm install -g vercel
vercel dev
```

Configure `SUPABASE_URL` e `SUPABASE_ANON_KEY` no projeto Vercel e use `vercel env pull` para obter as variáveis de desenvolvimento.
