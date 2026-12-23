:- module(plan_requirements, [plan_requirements/4]).

:- use_module(library(apply), [partition/4]).
:- use_module('../knowledge/knowledge_base', [build_knowledge_base/2]).
:- use_module('../rules/planning_diagnostics', [planning_problems/2, invalid_problem/1]).
:- use_module('../rules/planning_summary', [planning_summary/4]).
:- use_module('../rules/offer_identity', [plan_with_offer_ids/7]).

:- meta_predicate plan_requirements(2, +, +, -).

% FetchSnapshot(+InputId, -Snapshot) fornece um snapshot normalizado e coerente.
plan_requirements(FetchSnapshot, InputId, ReferenceDate, Result) :-
    call(FetchSnapshot, InputId, Snapshot),
    build_knowledge_base(Snapshot, KB),
    check_knowledge_base(KB),
    ( plan_with_offer_ids(
          KB.forecasts, KB.bom, KB.stock, KB.deliveries, KB.offers,
          ReferenceDate, Plan
      )
    -> planning_summary(Plan, Snapshot.snapshotId, Snapshot.source, Summary),
       % AI06: versao e instante de leitura dos dados usados.
       Result = Summary.put(_{
           dataVersion: Snapshot.get(version, null),
           retrievedAt: Snapshot.get(retrievedAt, null)
       })
    ;  throw(missing_planning_information([]))
    ).

check_knowledge_base(KB) :-
    planning_problems(KB, Problems),
    ( Problems == []
    -> true
    ; partition(invalid_problem, Problems, [], _)
    -> throw(missing_planning_information(Problems))
    ;  throw(invalid_planning_data(Problems))
    ).