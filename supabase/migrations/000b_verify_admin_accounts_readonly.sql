-- AURIVON Pre-Migration Read-Only Account Verification
-- Pure SELECT query only. Does NOT modify any user, role, or table.
-- Verifies that each authorised admin email (and excluded account) exists in auth.users
-- with an authenticated identity before any migration is approved.

select
  u.id as auth_user_id,
  u.email,
  u.email_confirmed_at is not null as email_verified,
  u.last_sign_in_at,
  array_agg(distinct i.provider) filter (where i.provider is not null) as auth_providers,
  case
    when lower(u.email) in (
      'prasangborkute12@gmail.com',
      'aryagurav2006@gmail.com',
      'vedantgaykwad008@gmail.com',
      'pathrabearya@gmail.com',
      'harshlokhandeshorts@gmail.com'
    ) then 'AUTHORISED_ADMIN_CANDIDATE'
    when lower(u.email) = 'connectaurivon@gmail.com' then 'EXCLUDED_DO_NOT_GRANT_ADMIN'
    else 'OTHER'
  end as migration_classification
from auth.users u
left join auth.identities i on i.user_id = u.id
where lower(u.email) in (
  'prasangborkute12@gmail.com',
  'aryagurav2006@gmail.com',
  'vedantgaykwad008@gmail.com',
  'pathrabearya@gmail.com',
  'harshlokhandeshorts@gmail.com',
  'connectaurivon@gmail.com'
)
group by u.id, u.email, u.email_confirmed_at, u.last_sign_in_at
order by u.email;
