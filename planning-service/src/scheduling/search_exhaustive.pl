:- module(search_exhaustive, [best_sequence/4, exhaustive_max_items/1]).

% AI07 - Pesquisa exaustiva sobre sequencias de pizzas.
%
% best_sequence(+Instance, +Budget, -Best, -Stats) avalia todas as
% permutacoes das pizzas por iniciar com o decoder partilhado e devolve a
% de menor par (espera total, intervalo total). Em empate fica a primeira
% encontrada, pela ordem das permutacoes da baseline.
%
% As permutacoes sao geradas e avaliadas uma a uma (aggregate_all/3 so
% guarda a melhor ate ao momento); nunca sao recolhidas numa lista, o que
% esgota a stack por volta de 10 elementos.
%
% O resultado e o melhor no espaco de procura do decoder, nao o otimo
% global do problema com varios recursos.
%
% Budget = budget(MaxItems, MaxMillis). Mais pizzas do que MaxItems, ou
% uma pesquisa que nao acaba em MaxMillis, dao SEARCH_BUDGET_EXCEEDED:
% uma pesquisa parcial nunca e apresentada como completa.

:- use_module(library(lists)).
:- use_module(library(aggregate)).
:- use_module(library(time)).
:- use_module(decoder, [decode/3]).
:- use_module(objective, [table_metrics/3, objective_key/2, key_value/2]).

exhaustive_max_items(10).

best_sequence(Instance, budget(MaxItems0, MaxMillis), Best, Stats) :-
    exhaustive_max_items(Cap),
    MaxItems is min(MaxItems0, Cap),
    Pending = Instance.pending,
    length(Pending, N),
    (   N =< MaxItems
    ->  true
    ;   format(string(Message),
               "A pesquisa exaustiva aceita no máximo ~w pizzas por iniciar; o pedido tem ~w.",
               [MaxItems, N]),
        budget_exceeded(Message)
    ),
    Seconds is MaxMillis / 1000,
    catch(call_with_time_limit(Seconds, search(Instance, Pending, Best)),
          time_limit_exceeded,
          budget_exceeded("A pesquisa exaustiva não terminou dentro do orçamento de tempo.")),
    factorial(N, Total),
    Stats = stats(Total, Total).

search(Instance, Pending, Best) :-
    aggregate_all(min(Value, Sequence),
                  ( permutation(Pending, Sequence),
                    evaluate(Instance, Sequence, Value) ),
                  min(_, Best)).

evaluate(Instance, Sequence, Value) :-
    decode(Instance, Sequence, Schedule),
    table_metrics(Instance, Schedule, Tables),
    objective_key(Tables, Key),
    blocked_penalty(Schedule, Penalty),
    key_value(Key, Value0),
    Value is Value0 + Penalty.

% Sequencias com pizzas bloqueadas ficam sempre atras das viaveis.
blocked_penalty(Schedule, Penalty) :-
    length(Schedule.blocked, Blocked),
    Penalty is Blocked * 10 ** 30.

factorial(0, 1) :- !.
factorial(N, F) :- N1 is N - 1, factorial(N1, F1), F is N * F1.

budget_exceeded(Message) :-
    throw(planning_error(missing_information, Message,
                         [_{code: 'SEARCH_BUDGET_EXCEEDED', message: Message}])).
