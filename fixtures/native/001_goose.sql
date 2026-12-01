-- +goose Up
CREATE TABLE goose_example (id integer);
-- +goose Down
DROP TABLE goose_example;
