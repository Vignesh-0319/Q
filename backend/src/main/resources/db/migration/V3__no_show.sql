ALTER TABLE services ADD COLUMN grace_minutes integer NOT NULL DEFAULT 10
  CHECK (grace_minutes BETWEEN 0 AND 120);
ALTER TABLE bookings ADD COLUMN grace_minutes integer NOT NULL DEFAULT 10
  CHECK (grace_minutes BETWEEN 0 AND 120);

ALTER TABLE bookings DROP CONSTRAINT booking_state_valid;
ALTER TABLE bookings ADD CONSTRAINT booking_state_valid CHECK (
  state IN ('confirmed', 'waiting', 'called', 'in_service', 'completed', 'cancelled', 'no_show')
);
