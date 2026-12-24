-- Optional Demo Seed Script for Supabase SQL Editor
-- Populates 3 approved local jewellery shops and 8 artificial/fashion jewellery items for testing.
-- Run AFTER 001 through 004 migrations.

do $$
declare
  v_user1 uuid := '11111111-1111-1111-1111-111111111101';
  v_user2 uuid := '11111111-1111-1111-1111-111111111102';
  v_user3 uuid := '11111111-1111-1111-1111-111111111103';
  v_shop1 uuid := '22222222-2222-2222-2222-222222222201';
  v_shop2 uuid := '22222222-2222-2222-2222-222222222202';
  v_shop3 uuid := '22222222-2222-2222-2222-222222222203';
  c_earrings uuid;
  c_necklaces uuid;
  c_bangles uuid;
  c_oxidised uuid;
  c_bridal uuid;
  c_festive uuid;
  c_rings uuid;
  c_anklets uuid;
begin
  -- Create demo auth users (password: DemoPass123!)
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
  values
    (v_user1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'demo.shop1@aurivon.test', crypt('DemoPass123!', gen_salt('bf')), now(), '{"full_name":"Meera Creations","role":"JEWELLER"}'::jsonb, now(), now()),
    (v_user2, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'demo.shop2@aurivon.test', crypt('DemoPass123!', gen_salt('bf')), now(), '{"full_name":"KalaBazar Jewels","role":"JEWELLER"}'::jsonb, now(), now()),
    (v_user3, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'demo.shop3@aurivon.test', crypt('DemoPass123!', gen_salt('bf')), now(), '{"full_name":"Noor Bridal Studio","role":"JEWELLER"}'::jsonb, now(), now())
  on conflict (id) do nothing;

  insert into public.jeweller_profiles (id, user_id, shop_name, slug, profile_image, cover_image, description, locality, city, pincode, latitude, longitude, business_type, verification_status, delivery_enabled, collection_enabled)
  values
    (v_shop1, v_user1, 'Meera Fashion Jewels', 'meera-fashion-jewels', 'https://images.unsplash.com/photo-1535632066927-ab7c9ab60908?auto=format&fit=crop&w=400&q=80', 'https://images.unsplash.com/photo-1515562141207-7a88fb7ce338?auto=format&fit=crop&w=1200&q=80', 'Everyday oxidised, temple-finish and gold-plated artificial jewellery in Dighori.', 'Dighori', 'Nagpur', '440034', 21.1145, 79.1332, 'physical_shop', 'approved', true, true),
    (v_shop2, v_user2, 'KalaBazar Oxidised Studio', 'kalabazar-oxidised-studio', 'https://images.unsplash.com/photo-1617038220319-276d3cfab638?auto=format&fit=crop&w=400&q=80', 'https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?auto=format&fit=crop&w=1200&q=80', 'Handpicked Afghan chokers, boho jhumkas and silver-look bracelets.', 'Manewada', 'Nagpur', '440024', 21.1065, 79.1045, 'home_based', 'approved', true, false),
    (v_shop3, v_user3, 'Noor Bridal Imitations', 'noor-bridal-imitations', 'https://images.unsplash.com/photo-1610694955371-d4a3e0ce4b52?auto=format&fit=crop&w=400&q=80', 'https://images.unsplash.com/photo-1611591437281-460bfbe1220a?auto=format&fit=crop&w=1200&q=80', 'Kundan bridal sets, festive bangles and American diamond collections.', 'Mahal', 'Nagpur', '440032', 21.1458, 79.1064, 'physical_shop', 'approved', true, true)
  on conflict (id) do nothing;

  insert into public.jeweller_private_contacts (seller_id, phone, email)
  values
    (v_shop1, '+919000000001', 'demo.shop1@aurivon.test'),
    (v_shop2, '+919000000002', 'demo.shop2@aurivon.test'),
    (v_shop3, '+919000000003', 'demo.shop3@aurivon.test')
  on conflict (seller_id) do nothing;

  select id into c_earrings from public.categories where slug = 'earrings';
  select id into c_necklaces from public.categories where slug = 'necklaces';
  select id into c_bangles from public.categories where slug = 'bangles';
  select id into c_oxidised from public.categories where slug = 'oxidised-jewellery';
  select id into c_bridal from public.categories where slug = 'bridal-jewellery';
  select id into c_festive from public.categories where slug = 'festive-jewellery';
  select id into c_rings from public.categories where slug = 'rings';
  select id into c_anklets from public.categories where slug = 'anklets';

  insert into public.products (seller_id, name, slug, description, category_id, price, quantity, primary_image, availability_status, is_trending)
  values
    (v_shop1, 'Gold-Plated Temple Jhumka Earrings', 'gold-plated-temple-jhumka-demo', 'Lightweight matte gold-plated bell jhumkas with pearl drops for festive wear.', c_earrings, 449, 14, 'https://images.unsplash.com/photo-1535632066927-ab7c9ab60908?auto=format&fit=crop&w=800&q=80', 'available', true),
    (v_shop1, 'Layered Pearl & Kundan Choker', 'layered-pearl-kundan-choker-demo', 'Adjustable dori choker set with matching stud earrings.', c_necklaces, 899, 8, 'https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?auto=format&fit=crop&w=800&q=80', 'available', true),
    (v_shop2, 'Afghani Oxidised Mirror Choker Set', 'afghani-oxidised-mirror-choker-demo', 'Silver-look tribal choker with mirror work and matching earrings.', c_oxidised, 599, 10, 'https://images.unsplash.com/photo-1617038220319-276d3cfab638?auto=format&fit=crop&w=800&q=80', 'available', true),
    (v_shop2, 'Boho Ghungroo Silver-Look Anklets', 'boho-ghungroo-anklets-demo', 'Pair of oxidised brass anklets with soft chime bells.', c_anklets, 349, 12, 'https://images.unsplash.com/photo-1630019852942-f89202989a59?auto=format&fit=crop&w=800&q=80', 'available', false),
    (v_shop3, 'Royal Kundan Bridal Necklace Set', 'royal-kundan-bridal-set-demo', 'Complete bridal artificial necklace, earrings and maang tikka set.', c_bridal, 2499, 3, 'https://images.unsplash.com/photo-1610694955371-d4a3e0ce4b52?auto=format&fit=crop&w=800&q=80', 'low_stock', true),
    (v_shop3, 'Meenakari Festive Kada Bangles (Pair)', 'meenakari-festive-kada-pair-demo', 'Hand-enamelled gold-plated fashion kadas in burgundy & ivory accents.', c_bangles, 699, 9, 'https://images.unsplash.com/photo-1611591437281-460bfbe1220a?auto=format&fit=crop&w=800&q=80', 'available', false),
    (v_shop1, 'American Diamond Adjustable Cocktail Ring', 'ad-adjustable-cocktail-ring-demo', 'Sparkling cubic zirconia stone ring with rhodium finish.', c_rings, 399, 16, 'https://images.unsplash.com/photo-1605100804763-247f67b3557e?auto=format&fit=crop&w=800&q=80', 'available', false),
    (v_shop3, 'Festive Pearl Matha Patti & Earrings', 'festive-pearl-matha-patti-demo', 'Traditional imitation hair accessory and matching jhumkas.', c_festive, 1199, 6, 'https://images.unsplash.com/photo-1515562141207-7a88fb7ce338?auto=format&fit=crop&w=800&q=80', 'available', true)
  on conflict (slug) do nothing;
end $$;
