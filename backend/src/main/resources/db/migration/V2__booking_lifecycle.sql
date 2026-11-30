ALTER TABLE bookings
  ADD COLUMN state text NOT NULL DEFAULT 'confirmed',
  ADD COLUMN checked_in_at timestamptz,
  ADD CONSTRAINT booking_state_valid CHECK (
    state IN ('confirmed', 'waiting', 'called', 'in_service', 'completed', 'cancelled')
  );

ALTER TABLE bookings DROP CONSTRAINT bookings_slot_id_key;
CREATE UNIQUE INDEX bookings_one_reservation_per_slot ON bookings(slot_id)
  WHERE state <> 'cancelled';
