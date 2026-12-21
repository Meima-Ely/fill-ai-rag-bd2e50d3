-- Version autonome (sans Stripe) : tous les comptes ont le plan Pro.
-- Sans cette migration, l'envoi en signature et les tokens MCP seraient bloqués,
-- car ils exigent un abonnement Stripe actif.
-- Pour revenir au fonctionnement avec abonnements, supprime ce fichier
-- et réapplique la définition d'origine de get_user_plan.
CREATE OR REPLACE FUNCTION public.get_user_plan(_user_id uuid, _env text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT 'pro'::text;
$$;
