:- module(planning_summary, [planning_summary/4]).

% AI02 / AI06 - Identificacao dos dados usados e conclusao do plano.
%
% planning_summary(+Plan, +SnapshotId, +Source, -Result)
%
% Acrescenta ao plano:
%   snapshotId, source   dados do backend usados no calculo
%   simulation           true se algum dado de entrada e simulado
%   planStatus           COMPLETE | NEEDS_CONFIRMATION | INCOMPLETE
%   warnings             [_{code, message}]
%
% Um plano com faltas, ou dependente de capacidade por confirmar, nunca
% e apresentado como completo.

planning_summary(Plan, SnapshotId, Source, Result) :-
    ( Source == "ACTUAL" -> Simulation = false ; Simulation = true ),
    plan_status(Plan, Status),
    findall(_{code: Code, message: Message},
            warning(Plan, Simulation, Code, Message),
            Warnings),
    Result = Plan.put(_{
        snapshotId: SnapshotId,
        source: Source,
        simulation: Simulation,
        planStatus: Status,
        warnings: Warnings
    }).

plan_status(Plan, "INCOMPLETE") :-
    Plan.shortages \== [],
    !.
plan_status(Plan, "NEEDS_CONFIRMATION") :-
    Plan.capacityConfirmationRequired == true,
    !.
plan_status(_, "COMPLETE").


warning(_, true, "SIMULATED_INPUTS",
        "Cálculo com dados simulados: o resultado é uma simulação.").
warning(Plan, _, "UNMET_REQUIREMENTS", Message) :-
    length(Plan.shortages, Count),
    Count > 0,
    format(string(Message),
           "O plano está incompleto: ~d necessidade(s) por satisfazer.",
           [Count]).
warning(Plan, _, "CAPACITY_UNCONFIRMED", Message) :-
    length(Plan.unconfirmedRequirements, Count),
    Count > 0,
    format(string(Message),
           "~d compra(s) dependem de fornecedores que não indicaram limite de fornecimento: assume-se que conseguem entregar, mas a capacidade tem de ser confirmada.",
           [Count]).
