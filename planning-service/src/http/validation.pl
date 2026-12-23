% Validation of the request bodies of the AI Planning Service (AI05).
% Each predicate succeeds when the request is valid, or throws
%   planning_error(invalid_input, Message, Details)
% where Details is a list of strings, one per problem found.

:- module(validation, [
    validate_bom_request/1
]).

% POST /bom: every field is optional.
validate_bom_request(Request) :-
    findall(Problem, bom_problem(Request, Problem), Problems),
    check(Problems).

bom_problem(Request, Problem) :-
    optional_string(Request, calculationId, Problem).
bom_problem(Request, Problem) :-
    optional_string(Request, scenarioId, Problem).
bom_problem(Request, Problem) :-
    get_dict(orderIds, Request, Value),
    ( Value == [] ; \+ list_of_strings(Value) ),
    Problem = "\"orderIds\" must be a list of strings.".

% Helpers

check([]) :- !.
check(Problems) :-
    throw(planning_error(invalid_input, "Dados do pedido inválidos.", Problems)).

optional_string(Request, Key, Problem) :-
    get_dict(Key, Request, Value),
    Value \== null,
    \+ non_empty_string(Value),
    format(string(Problem), "\"~w\" must be a non-empty string.", [Key]).

non_empty_string(Value) :-
    string(Value),
    Value \== "".

list_of_strings(Value) :-
    is_list(Value),
    forall(member(Item, Value), non_empty_string(Item)).
