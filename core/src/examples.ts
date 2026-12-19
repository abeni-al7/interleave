// Made-up scenarios, each built around one way that overlapping requests go wrong.

export interface Example {
  id: string
  title: string
  story: string
  text: string
}

export const EXAMPLES: Example[] = [
  {
    id: 'withdraw',
    title: 'Two withdrawals',
    story: 'Two requests each read a balance of 100, see enough, and withdraw 80.',
    text: `setup:
  create table accounts (id int primary key, balance int);
  insert into accounts values (1, 100);

transaction phone:
  bal = select balance from accounts where id = 1;
  require :bal >= 80;
  update accounts set balance = :bal - 80 where id = 1;

transaction laptop:
  bal = select balance from accounts where id = 1;
  require :bal >= 80;
  update accounts set balance = :bal - 80 where id = 1;
`,
  },
  {
    id: 'oncall',
    title: 'Two doctors go off call',
    story: 'Someone must stay on call. Each doctor checks that two are on, then signs off.',
    text: `setup:
  create table doctors (name text primary key, on_call boolean);
  insert into doctors values ('ana', true), ('ben', true);

transaction ana:
  others = select count(*) from doctors where on_call = true;
  require :others >= 2;
  update doctors set on_call = false where name = 'ana';

transaction ben:
  others = select count(*) from doctors where on_call = true;
  require :others >= 2;
  update doctors set on_call = false where name = 'ben';
`,
  },
  {
    id: 'booking',
    title: 'The last seat',
    story: 'A class has two seats and one booking. Two people check for a free seat and both book it.',
    text: `setup:
  create table bookings (person text, class int);
  insert into bookings values ('kim', 7);

transaction lee:
  taken = select count(*) from bookings where class = 7;
  require :taken < 2;
  insert into bookings values ('lee', 7);

transaction mia:
  taken = select count(*) from bookings where class = 7;
  require :taken < 2;
  insert into bookings values ('mia', 7);
`,
  },
  {
    id: 'transfer',
    title: 'Transfers that cross',
    story: 'Two transfers go opposite ways between the same accounts. The totals stay right, but some orders deadlock.',
    text: `setup:
  create table accounts (id int primary key, balance int);
  insert into accounts values (1, 100), (2, 100);

transaction rent:
  update accounts set balance = balance - 10 where id = 1;
  update accounts set balance = balance + 10 where id = 2;

transaction refund:
  update accounts set balance = balance - 30 where id = 2;
  update accounts set balance = balance + 30 where id = 1;
`,
  },
  {
    id: 'report',
    title: 'A report during a transfer',
    story: 'A report adds up two accounts with two queries while money moves between them.',
    text: `setup:
  create table accounts (id int primary key, balance int);
  insert into accounts values (1, 100), (2, 100);

transaction transfer:
  update accounts set balance = balance - 50 where id = 1;
  update accounts set balance = balance + 50 where id = 2;

transaction report:
  select balance from accounts where id = 1;
  select balance from accounts where id = 2;
`,
  },
]
