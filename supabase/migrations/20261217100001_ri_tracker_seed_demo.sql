-- Yi RI tracker: made-up demo people for the open demo at /rural/demo (Director's box 17 Dec 2026).
-- ADD-ONLY and marked is_demo = true; real screens never show them.
-- To start real use: delete from yi_connect.ri_entrepreneurs where is_demo;  (help + income rows cascade)
-- and, only if no real person is signed up yet, alter sequence yi_connect.ri_code_seq restart 1;
do $$
declare
  rec record; eid uuid; ch uuid; i int; m int; n int := 0;
  kinds text[] := array['session','mentoring','training','market','finance','scaleup'];
  titles text[] := array['Packaging and labelling session at the chapter meet','One-to-one pricing review with a Yi member','FSSAI licence and food safety training','Linked to a buyer at the district trade fair','Helped apply for a MUDRA loan','Set up WhatsApp catalogue and UPI payments'];
begin
  if exists (select 1 from yi_connect.ri_entrepreneurs where is_demo) then return; end if;
  for rec in select * from (values
    -- chapter, name, business, type, village, district, start income, months of growth, stage, helps, last help days ago
    ('Erode','Kamala Subramaniam','Kamala Murukku','Food and snacks','Perundurai','Erode',6000,5,'growing',5,6),
    ('Erode','Revathi Kandasamy','Revathi Tailoring','Tailoring and garments','Bhavani','Erode',4000,3,'learning',3,18),
    ('Erode','Murugan Palanisamy','Murugan Milk','Dairy and cattle','Chennimalai','Erode',9000,0,'onboarded',0,0),
    ('Erode','Selvi Ramasamy','Selvi Handloom Sarees','Handloom and weaving','Chennimalai','Erode',8000,6,'scaling',7,3),
    ('Trichy','Anitha Rajendran','Anitha Millet Snacks','Food and snacks','Manapparai','Tiruchirappalli',5000,4,'growing',4,10),
    ('Trichy','Saravanan Muthu','Saravanan Mobile Repairs','Repair and services','Lalgudi','Tiruchirappalli',7000,2,'learning',2,41),
    ('Madurai','Meenakshi Sundaram','Meenakshi Jasmine Garlands','Farming and produce','Thirumangalam','Madurai',3500,4,'growing',4,12),
    ('Madurai','Pandi Velu','Velu Country Chicken','Poultry and goats','Melur','Madurai',6000,1,'learning',2,35),
    ('Karur','Lakshmi Natarajan','Lakshmi Home Textiles','Handloom and weaving','Kulithalai','Karur',7500,5,'growing',5,8),
    ('Salem','Priya Senthil','Priya Beauty Parlour','Beauty and wellness','Attur','Salem',5000,3,'learning',3,20),
    ('Coimbatore','Valli Arumugam','Valli Coir Crafts','Handicrafts','Pollachi','Coimbatore',4500,4,'growing',4,9),
    ('Coimbatore','Karthik Mani','Karthik Organic Vegetables','Farming and produce','Mettupalayam','Coimbatore',10000,0,'onboarded',0,0)
  ) as t(chap, nm, biz, btype, vill, dist, inc, grow, stg, nhelp, lastago)
  loop
    select id into ch from yi.chapters where name = rec.chap limit 1;
    if ch is null then continue; end if;
    n := n + 1;
    insert into yi_connect.ri_entrepreneurs (chapter_id, full_name, phone, whatsapp, business_name, business_type, village, district, state,
      stage, start_monthly_income, consent_at, is_demo, created_at)
    values (ch, rec.nm, '90000' || lpad(n::text, 5, '0'), null, rec.biz, rec.btype, rec.vill, rec.dist, 'Tamil Nadu',
      rec.stg, rec.inc, now() - interval '200 days', true, now() - interval '200 days')
    returning id into eid;
    update yi_connect.ri_entrepreneurs set whatsapp = phone where id = eid;
    for i in 1..rec.nhelp loop
      insert into yi_connect.ri_help_logs (entrepreneur_id, kind, title, happened_on, people_count, logged_by_name)
      values (eid, kinds[1 + (i - 1) % 6], titles[1 + (i - 1) % 6],
        current_date - (rec.lastago + (rec.nhelp - i) * 25), case when i % 2 = 1 then 10 + i * 4 else null end,
        'Demo ' || rec.chap || ' RI Chair');
    end loop;
    for m in 1..rec.grow loop
      insert into yi_connect.ri_income_entries (entrepreneur_id, month, amount)
      values (eid, (date_trunc('month', current_date) - make_interval(months => rec.grow - m))::date,
        round(rec.inc * (1 + 0.18 * m) / 100) * 100);
    end loop;
  end loop;
end $$;
