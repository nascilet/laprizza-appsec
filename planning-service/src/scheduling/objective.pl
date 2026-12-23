:- module(objective, [table_metrics/3, objective_key/2, key_value/2, makespan/2]).

% AI07 - Objetivos ao nivel da mesa (grupo de encomenda).
%
% Para cada grupo g com confirmacao c(g) e fins de cozedura e(p):
%   espera     W(g) = max e(p) - c(g)
%   intervalo  G(g) = max e(p) - min e(p)   (0 para uma so pizza)
% Os grupos sao identificados pela encomenda, nunca pelo marcador.
% Pizzas concluidas contam com a hora real em que ficaram prontas; a
% espera conta sempre desde a confirmacao original.
%
% Um escalonamento e melhor do que outro se tiver menor espera total; o
% intervalo total so desempata quando as esperas totais sao iguais. Cada
% grupo conta igual. key_value/2 codifica o par (W, G) num inteiro com a
% mesma ordem, para usar com aggregate_all(min(...)).

:- use_module(library(lists)).
:- use_module(library(apply)).

% table_metrics(+Instance, +Schedule, -Tables)
% Grupos com pizzas bloqueadas ficam de fora: a sua espera nao e conhecida.
table_metrics(Instance, Schedule, Tables) :-
    findall(Table, group_table(Instance.groups, Schedule, Table), Tables).

group_table(Groups, Schedule, Table) :-
    member(Group, Groups),
    findall(Ready, ( member(E, Schedule.entries), get_dict(group, E, Group.id), get_dict(ready, E, Ready) ), Readies),
    length(Group.items, Count),
    length(Readies, Count),
    max_list(Readies, Last),
    min_list(Readies, First),
    Waiting is Last - Group.confirmed,
    Gap is Last - First,
    Table = table{groupId: Group.id, markerCode: Group.marker, pizzaCount: Count,
                  confirmedOffsetS: Group.confirmed,
                  firstReadyOffsetS: First, lastReadyOffsetS: Last,
                  waitingS: Waiting, readinessGapS: Gap}.

% objective_key(+Tables, -key(TotalWaiting, TotalGap))
objective_key(Tables, key(Waiting, Gap)) :-
    foldl(add_table, Tables, 0-0, Waiting-Gap).

add_table(Table, W0-G0, W-G) :-
    W is W0 + Table.waitingS,
    G is G0 + Table.readinessGapS.

% Ordem lexicografica de (W, G) num so inteiro (G < 10^12 em segundos).
key_value(key(Waiting, Gap), Value) :-
    Value is Waiting * 1000000000000 + Gap.

% Hora em que o plano acaba: o ultimo fim de cozedura.
makespan(Schedule, Makespan) :-
    findall(R, ( member(E, Schedule.entries), get_dict(ready, E, R) ), Readies),
    ( max_list(Readies, Makespan) -> true ; Makespan = 0 ).
