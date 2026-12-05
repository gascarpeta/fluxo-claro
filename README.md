# Fluxo Claro

Controle de caixa para acompanhar entradas, saídas e ajustes em reais.

**Stack** · HTML, CSS, JavaScript, ASP.NET Core 10, PostgreSQL e Docker Compose

## Execute localmente

Com Docker e Docker Compose, rode `docker compose up --build` na raiz. Abra [localhost:8081](http://localhost:8081). O Compose inicializa o banco e executa o script SQL antes da API. Os dados persistem no volume do PostgreSQL entre reinícios.

1. Registre uma entrada de R$ 150,00 e uma saída de R$ 40,00.
2. Filtre o mês escolhido para ver saldo de R$ 110,00 em um banco vazio.
3. Estorne a saída. O extrato registra o movimento de compensação e o saldo passa para R$ 150,00.

## Como funciona

O navegador faz requisições JSON à API na mesma origem. A API mantém o estado no PostgreSQL, usa conexões agrupadas pelo Npgsql e entrega o histórico em páginas de 25 registros com cursor por ID.

- O banco guarda valores em centavos inteiros. O total usa aritmética exata e a interface formata em BRL.
- A chave de requisição permite repetir um envio com os mesmos dados sem duplicar o lançamento. O banco garante um único estorno por registro.
- O estorno é um movimento compensatório com a data do original. O extrato e os totais de cada resposta são consultados no mesmo snapshot.

## API

| Método | Caminho |
| --- | --- |
| GET | `/api/entries?from=2026-12-01&to=2026-12-31&before=26` |
| POST | `/api/entries` com `key`, `day`, `memo` e `cents` |
| POST | `/api/entries/{id}/reverse` para estornar |

O parâmetro `before` é opcional. O valor retornado em `next` aponta para a próxima página. A rota `GET /health` verifica a conexão e a disponibilidade da tabela principal.

## Teste de integração

Com a aplicação no ar e Node.js 22 ou superior, rode `node --test tests/smoke.mjs`. O teste usa um banco de demonstração e valida HTTP, arquivos da interface e reenvio sem duplicação, validação e estorno simultâneo. O GitHub Actions sobe um banco novo a cada execução.

## Caminho para escalar

Os processos da API não guardam sessão nem estado de negócio em memória. Em ambiente compartilhado, execute a migração uma vez, use um PostgreSQL comum e ajuste o limite de conexões por réplica. A demo é local e de usuário único. Para exposição pública, inclua autenticação, autorização por conta, HTTPS e configuração de segredos.

Com mais volume, acompanhe o custo da agregação por período e considere totais diários pré-agregados.
