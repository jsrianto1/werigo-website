-- Never assume physical units exist. Existing stock remains untouched.
INSERT INTO public.vehicle_stock(model,total_units) VALUES ('bees-pro',0),('tank',0) ON CONFLICT (model) DO NOTHING;
