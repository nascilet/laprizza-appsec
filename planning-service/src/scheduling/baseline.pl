:- module(baseline, [baseline_sequence/2]).

% AI07 - Baseline reproduzivel.
%
% As pizzas por iniciar sao entregues ao decoder pela hora de confirmacao
% da encomenda e, em empate, pela sequencia de aceitacao (BCK12). A
% instancia ja as guarda nesta ordem.

baseline_sequence(Instance, Instance.pending).
