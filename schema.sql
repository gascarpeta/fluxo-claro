CREATE TABLE IF NOT EXISTS entries (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    request_key uuid UNIQUE,
    day date NOT NULL,
    memo varchar(120) NOT NULL,
    cents integer NOT NULL CHECK (cents <> 0 AND cents BETWEEN -100000000 AND 100000000),
    reversal_of bigint UNIQUE REFERENCES entries(id),
    CHECK ((request_key IS NULL) <> (reversal_of IS NULL))
);
CREATE INDEX IF NOT EXISTS entries_day_id ON entries(day, id DESC);
