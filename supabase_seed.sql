-- =============================================================================
-- Imóveis de exemplo. Rode DEPOIS do supabase_schema.sql, só se quiser dados de
-- demonstração. Não duplica imóveis que já existem (mesmo id).
-- =============================================================================

insert into public.properties (
  id, code, name, type, location, agency_address, beach_distance,
  area, price, condominium, iptu, bedrooms, bathrooms, parking_spaces,
  status, image_url
)
values
  ('1', 'CSI-101', 'Residencial Alto Padrão Canto do Forte', 'Apartamento',
   'Canto do Forte, Praia Grande (Bairro)', 'Av. Pres. Kennedy, 1500 - Canto do Forte, Praia Grande/SP',
   0, 280, 2800000, 1000, 200, 4, 5, 3, 'Disponível',
   'https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?auto=format&fit=crop&w=800&q=80'),
  ('2', 'CSI-102', 'Apartamento Vista Mar Guilhermina', 'Apartamento',
   'Guilhermina, Praia Grande (Bairro)', 'Av. Pres. Kennedy, 1500 - Canto do Forte, Praia Grande/SP',
   50, 145, 950000, 850, 180, 3, 3, 2, 'Disponível',
   'https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&w=800&q=80'),
  ('3', 'CSI-103', 'Cobertura Duplex Vila Tupi', 'Cobertura',
   'Vila Tupi, Praia Grande (Bairro)', 'Av. Pres. Kennedy, 1500 - Canto do Forte, Praia Grande/SP',
   120, 320, 1850000, 1400, 350, 4, 4, 3, 'Disponível',
   'https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&w=800&q=80'),
  ('4', 'CSI-104', 'Casa Térrea em Condomínio Fechado', 'Casa',
   'Boqueirão, Praia Grande (Bairro)', 'Av. Pres. Kennedy, 1500 - Canto do Forte, Praia Grande/SP',
   350, 260, 1400000, 600, 220, 3, 3, 4, 'Reservado',
   'https://images.unsplash.com/photo-1580587771525-78b9dba3b914?auto=format&fit=crop&w=800&q=80'),
  ('5', 'CSI-105', 'Apartamento Compacto Perto da Praia', 'Apartamento',
   'Aviação, Praia Grande (Bairro)', 'Av. Pres. Kennedy, 1500 - Canto do Forte, Praia Grande/SP',
   180, 72, 520000, 490, 130, 2, 2, 1, 'Disponível',
   'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?auto=format&fit=crop&w=800&q=80'),
  ('6', 'CSI-106', 'Sobrado Moderno com Piscina', 'Casa',
   'Ocian, Praia Grande (Bairro)', 'Av. Pres. Kennedy, 1500 - Canto do Forte, Praia Grande/SP',
   450, 210, 890000, 0, 150, 3, 2, 2, 'Disponível',
   'https://images.unsplash.com/photo-1613490493576-7fde63acd811?auto=format&fit=crop&w=800&q=80')
on conflict (id) do nothing;

-- Dados internos (só administradores veem).
insert into private.property_private (property_id, notes, owner_contact)
values
  ('1', array[
     'Proprietário: Sr. Roberto - não divulgar contato ao cliente',
     'Chaves na recepção da imobiliária (cód. claviculário #14)',
     'Aceita proposta à vista até R$ 2.650.000',
     'Com elevador privativo e sacada gourmet frente mar'
   ], '(13) 99000-0001'),
  ('2', array[
     'Proprietária: Dona Helena',
     'Imóvel ocupado, agendar visita com 24h de antecedência',
     'Aceita financiamento bancário e permuta por menor valor',
     'Varanda envidraçada e piscina aquecida no lazer'
   ], '(13) 99000-0002'),
  ('3', array[
     'Proprietário: Marcos (mora em SP)',
     'Comissão de 6% autorizada em contrato de exclusividade',
     'Piscina privativa na cobertura e churrasqueira a carvão'
   ], '(11) 99000-0003'),
  ('4', array[
     'Proposta em análise jurídica — manter como Reservado',
     'Pé direito duplo na sala e sistema de energia solar'
   ], '(13) 99000-0004'),
  ('5', array[
     'Documentação 100% regularizada para financiamento Caixa',
     'Imóvel vazio, chaves na imobiliária'
   ], '(13) 99000-0005'),
  ('6', array[
     'Estuda carro como parte de pagamento',
     'Acabamento em porcelanato e cozinha com ilha'
   ], '(13) 99000-0006')
on conflict (property_id) do nothing;
