-- Runs only when the Postgres data volume is created for the first time.
-- Creates the API's runtime account: data access only, no schema changes (migrations use the owner account).
-- No secret is stored here: the password comes from the DB_APP_PASSWORD environment variable.
\set ON_ERROR_STOP on
\getenv app_password DB_APP_PASSWORD
\getenv db_name POSTGRES_DB
\getenv owner_name POSTGRES_USER

CREATE ROLE budgetwallet_app LOGIN PASSWORD :'app_password';
GRANT CONNECT ON DATABASE :"db_name" TO budgetwallet_app;
GRANT USAGE ON SCHEMA public TO budgetwallet_app;
ALTER DEFAULT PRIVILEGES FOR ROLE :"owner_name" IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO budgetwallet_app;
ALTER DEFAULT PRIVILEGES FOR ROLE :"owner_name" IN SCHEMA public
    GRANT USAGE, SELECT ON SEQUENCES TO budgetwallet_app;
