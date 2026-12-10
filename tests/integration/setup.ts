// Integration tests use a separate database so they never touch development data.
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://postgres@localhost:5432/salon_test";
process.env.APP_URL = "http://localhost:3000";
