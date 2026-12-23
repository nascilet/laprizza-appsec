
% Entry point for the AI Planning Service.
% Loads environment variables (optional .env file) and starts the HTTP server.

:- use_module(library(readutil)).

:- dynamic env_file_path/1.

% Locate the .env file relative to this source file.
:- prolog_load_context(directory, SrcDir),
   directory_file_path(SrcDir, '..', ProjectDir),
   directory_file_path(ProjectDir, '.env', EnvFile),
   assertz(env_file_path(EnvFile)).

:- initialization(main, main).


main :-
    catch(
        startup,
        Error,
        (
            print_message(error, Error),
            halt(1)
        )
    ).


startup :-
    load_env,

    % Load the HTTP server after loading .env.
    env_file_path(EnvFile),
    file_directory_name(EnvFile, ProjectDir),
    directory_file_path(
        ProjectDir,
        'src/http/server.pl',
        ServerFile
    ),

    load_files(
        ServerFile,
        [if(true), errors(error)]
    ),

    planning_port(Port),

    server:start_server(Port),

    format(
        'AI Planning Service listening on port ~d~n',
        [Port]
    ),

    % Keep the main thread alive.
    thread_get_message(_).


% The .env file is optional: in containers the configuration comes from the
% environment. Variables already defined in the environment take precedence
% over the values in the file.
load_env :-
    env_file_path(Path),

    ( exists_file(Path)
    ->
        setup_call_cleanup(
            open(Path, read, Stream),
            load_env_lines(Stream),
            close(Stream)
        )
    ;
        true
    ).


load_env_lines(Stream) :-
    read_line_to_string(Stream, Line),

    ( Line == end_of_file
    ->
        true
    ;
        process_env_line(Line),
        load_env_lines(Stream)
    ).


process_env_line(Line) :-
    normalize_space(string(Clean), Line),

    ( Clean == ""
    ->
        true
    ; sub_string(Clean, 0, 1, _, "#")
    ->
        true
    ; split_string(Clean, "=", "", [Name|ValueParts]),
      ValueParts \= []
    ->
        atomics_to_string(ValueParts, "=", RawValue),
        normalize_space(string(Value), RawValue),
        atom_string(Key, Name),
        ( getenv(Key, _)
        -> true
        ;  setenv(Key, Value)
        )
    ;
        throw(error(
            syntax_error(invalid_env_line(Line)),
            context(load_env/0, 'Invalid .env entry')
        ))
    ).


planning_port(Port) :-
    ( getenv('PLANNING_PORT', PortText)
    ->
        ( catch(atom_number(PortText, Port), _, fail),
          integer(Port),
          between(1, 65535, Port)
        ->
            true
        ;
            throw(error(
                domain_error(tcp_port, PortText),
                context(planning_port/1, 'Invalid PLANNING_PORT')
            ))
        )
    ;
        Port = 8000
    ).
