-- inji: machine-readable extras on a coach message (additive).
-- The mini-test keeps each question's expected answer and each answer's
-- result here, so the score is counted by the server, not guessed by the AI.
alter table public.ai_messages add column if not exists meta jsonb;
