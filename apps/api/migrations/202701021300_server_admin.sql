-- The administrator of the server is a mark on an account, apart from the role in the home: homes on one server may be
-- strangers, and an administrator of a home invited later must not run the server.
ALTER TABLE users
  ADD COLUMN server_admin boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT users_server_admin_adult CHECK (NOT (server_admin AND role = 'child'));

-- A server with people: the oldest account with access that is not a child.
UPDATE users SET server_admin = true
WHERE id = (SELECT id FROM users WHERE disabled_at IS NULL AND role <> 'child' ORDER BY created_at, id LIMIT 1);

-- The first account of an empty server gets the mark, whichever way it is made. The lock lets one of several accounts
-- made at the same moment be the first; the others wait and see it.
CREATE FUNCTION first_account_runs_server() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(4403);
  IF NOT EXISTS (SELECT 1 FROM users) THEN
    NEW.server_admin := NEW.role <> 'child';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER users_first_runs_server BEFORE INSERT ON users
  FOR EACH ROW EXECUTE FUNCTION first_account_runs_server();
