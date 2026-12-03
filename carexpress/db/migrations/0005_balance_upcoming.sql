-- Solde « à venir » : le net négatif des réservations en espèces (commission due par le propriétaire)
-- s'affichait comme un revenu négatif. On sépare désormais :
--   upcoming                 : revenus nets à venir du propriétaire (total - commission), quel que soit le moyen de paiement ;
--   upcoming_payout          : part qui lui sera versée par CarExpress (paiements en ligne) ;
--   upcoming_commission_due  : commission qu'il devra reverser (paiements en espèces).
create or replace function cx.owner_balance(p_owner uuid) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'available', coalesce(sum(balance) filter (where eligible and balance > 0), 0),
    'commission_due', coalesce(-sum(balance) filter (where eligible and balance < 0), 0),
    'net', coalesce(sum(balance) filter (where eligible), 0),
    'upcoming', coalesce(sum(total_amount - commission_amount) filter (where not eligible and status in ('confirmed', 'in_progress')), 0),
    'upcoming_payout', coalesce(sum(greatest(owner_net, 0)) filter (where not eligible and status in ('confirmed', 'in_progress')), 0),
    'upcoming_commission_due', coalesce(sum(greatest(-owner_net, 0)) filter (where not eligible and status in ('confirmed', 'in_progress')), 0),
    'gross_revenue', coalesce(sum(total_amount) filter (where status in ('confirmed', 'in_progress', 'completed')), 0),
    'commissions', coalesce(sum(commission_amount), 0),
    'paid_out', coalesce((select sum(amount) from cx.settlements where owner_id = p_owner and direction = 'to_owner'), 0),
    'commission_paid_by_owner', coalesce((select sum(amount) from cx.settlements where owner_id = p_owner and direction = 'from_owner'), 0)
  ) from cx.owner_ledger where owner_id = p_owner
$$;
