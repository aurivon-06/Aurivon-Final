-- AURIVON Seed Data: 11 Core Categories & Configurable Settings

insert into public.categories (name, slug, image_url, description, sort_order) values
  ('Earrings', 'earrings', 'https://images.unsplash.com/photo-1535632066927-ab7c9ab60908?auto=format&fit=crop&w=800&q=80', 'Jhumkas, chandbalis, studs, drops and fashion earrings.', 1),
  ('Necklaces', 'necklaces', 'https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?auto=format&fit=crop&w=800&q=80', 'Layered sets, chokers, pendant chains and statement necklaces.', 2),
  ('Bangles', 'bangles', 'https://images.unsplash.com/photo-1611591437281-460bfbe1220a?auto=format&fit=crop&w=800&q=80', 'Traditional kadas, glass-finish sets, American diamond and gold-plated bangles.', 3),
  ('Bracelets', 'bracelets', 'https://images.unsplash.com/photo-1573408301185-9146fe634ad0?auto=format&fit=crop&w=800&q=80', 'Cuffs, charm bracelets and sleek everyday wristwear.', 4),
  ('Rings', 'rings', 'https://images.unsplash.com/photo-1605100804763-247f67b3557e?auto=format&fit=crop&w=800&q=80', 'Adjustable cocktail rings, minimalist bands and stone rings.', 5),
  ('Anklets', 'anklets', 'https://images.unsplash.com/photo-1630019852942-f89202989a59?auto=format&fit=crop&w=800&q=80', 'Payals, ghungroo anklets and modern chain anklets.', 6),
  ('Mangalsutras', 'mangalsutras', 'https://images.unsplash.com/photo-1602173574767-37ac01994b2a?auto=format&fit=crop&w=800&q=80', 'Short modern mangalsutras and traditional imitation designs.', 7),
  ('Oxidised Jewellery', 'oxidised-jewellery', 'https://images.unsplash.com/photo-1617038220319-276d3cfab638?auto=format&fit=crop&w=800&q=80', 'Silver-look tribal chokers, afghani jhumkas and boho pieces.', 8),
  ('Bridal Jewellery', 'bridal-jewellery', 'https://images.unsplash.com/photo-1610694955371-d4a3e0ce4b52?auto=format&fit=crop&w=800&q=80', 'Kundan, polki-finish, matha patti and complete bridal imitation sets.', 9),
  ('Festive Jewellery', 'festive-jewellery', 'https://images.unsplash.com/photo-1515562141207-7a88fb7ce338?auto=format&fit=crop&w=800&q=80', 'Vibrant temple-inspired and celebration jewellery sets.', 10),
  ('Other Fashion Jewellery', 'other-fashion-jewellery', 'https://images.unsplash.com/photo-1588444837495-c6cfeb53f32d?auto=format&fit=crop&w=800&q=80', 'Hair accessories, maang tikkas, brooches and nose pins.', 11)
on conflict (slug) do nothing;

insert into public.marketplace_settings (key, value) values
  (
    'recommendation_weights',
    '{"delivery_cost": 0.40, "proximity": 0.30, "delivery_time": 0.15, "relevance": 0.10, "seller_reliability": 0.05}'::jsonb
  ),
  (
    'return_policy',
    '{"return_window_hours": 3, "statutory_remedies_protected": true}'::jsonb
  ),
  (
    'moderation',
    '{"require_product_approval": false}'::jsonb
  )
on conflict (key) do nothing;
