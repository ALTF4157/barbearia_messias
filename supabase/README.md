# Banco de dados da Barbearia Messias

Este primeiro passo prepara o banco no Supabase. A tabela de agendamentos fica privada: o site público não recebe permissão para ler ou gravar diretamente nela. O formulário usa funções SQL controladas para mostrar horários e registrar pedidos.

## Criar as tabelas

1. Crie um projeto no Supabase.
2. No painel do projeto, abra **SQL Editor** e crie uma consulta.
3. Copie e execute o conteúdo de `schema.sql`.

O script cria os serviços iniciais de Cabelo e Barba e o horário padrão de segunda a sábado, das 8h às 19h. Pedidos `pending` e horários `confirmed` impedem outro agendamento sobreposto; pedidos recusados ou cancelados liberam o horário.

## Habilitar o agendamento pelo site

Depois de executar `schema.sql`, crie outra consulta no **SQL Editor**, copie e execute `booking_functions.sql`. Essas funções permitem que o site mostre serviços e horários livres e registre pedidos pendentes. Os horários são oferecidos em intervalos de 15 minutos; o banco impede que dois pedidos ativos ocupem períodos sobrepostos.

Para conectar as páginas ao projeto, faça uma cópia de `client-config.example.js` chamada `client-config.js` e preencha:

- `url`: **Project URL** do Supabase.
- `publicKey`: a chave pública do projeto (**Publishable key** ou chave `anon`).

Esses valores ficam em **Project Settings > API Keys** (o nome da seção pode variar no painel). A chave pública pode estar no navegador porque as permissões são controladas pelo banco. **Nunca use a chave `service_role` ou uma chave `secret` nesse arquivo.**

## Configurar duração dos serviços

As durações começam vazias de propósito, para não inventar o tempo de cada atendimento. Depois de decidir os tempos, execute no SQL Editor, substituindo `MINUTOS` pelo valor real:

```sql
update public.services
set duration_minutes = MINUTOS
where name = 'Cabelo';

update public.services
set duration_minutes = MINUTOS
where name = 'Barba';
```

## Liberar acesso ao barbeiro

1. Crie a conta do barbeiro em **Authentication > Users**.
2. No SQL Editor, substitua o e-mail abaixo pelo e-mail dessa conta e execute:

```sql
insert into public.barber_access (user_id)
select id
from auth.users
where email = 'EMAIL_DA_CONTA_DO_BARBEIRO'
on conflict (user_id) do nothing;
```

Somente contas incluídas em `barber_access` poderão ver os agendamentos e administrar serviços e horários. O barbeiro também pode ajustar a duração dos serviços pelo painel em `painel.html`.

## Segurança

Não coloque a chave `service_role` do Supabase nem qualquer chave `secret` no HTML, JavaScript do navegador ou neste repositório. O fluxo atual não precisa dessas chaves no site. A chave pública (`anon` ou `publishable`) pode ficar no navegador porque as permissões são limitadas pelas políticas do banco.
