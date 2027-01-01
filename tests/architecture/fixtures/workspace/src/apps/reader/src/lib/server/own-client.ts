// Violates server-database-client-in-one-factory: server code builds its own client.
export { createClient } from "@supabase/supabase-js";
