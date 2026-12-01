CREATE TABLE businesses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES accounts(id),
  name text NOT NULL,
  category text NOT NULL CHECK (category IN ('restaurant','healthcare','salon_wellness','repair_services','other')),
  address text,
  city text,
  description text,
  phone text,
  UNIQUE (owner_id, id)
);

INSERT INTO businesses(owner_id, name, category)
SELECT DISTINCT owner_id, business_name, 'other' FROM services;

ALTER TABLE services ADD COLUMN business_id uuid;
UPDATE services s SET business_id=b.id
FROM businesses b WHERE b.owner_id=s.owner_id AND b.name=s.business_name;

ALTER TABLE services ALTER COLUMN business_id SET NOT NULL;
ALTER TABLE services ADD CONSTRAINT services_business_owner
  FOREIGN KEY (owner_id,business_id) REFERENCES businesses(owner_id,id);
CREATE INDEX services_business ON services(business_id);
