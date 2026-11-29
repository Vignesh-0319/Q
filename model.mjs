export const statusLabels = {
  confirmed: 'Confirmed', waiting: 'Checked in', called: 'Called',
  serving: 'In service', completed: 'Completed', cancelled: 'Cancelled',
};
const zone = 'Asia/Kolkata';
export function dayLabel(day, options) {
  return new Intl.DateTimeFormat('en-IN', { timeZone: zone, ...options }).format(new Date(day + 'T12:00:00+05:30'));
}

export function timeLabel(time) {
  const [hour, minute] = time.split(':').map(Number);
  return (hour % 12 || 12) + ':' + String(minute).padStart(2, '0') + (hour < 12 ? ' AM' : ' PM');
}

export function available(state, day, time, providerId) {
  return !state.bookings.some(item => bookingProvider(item) === providerId && item.day === day && item.time === time && item.status !== 'cancelled');
}

export function bookingProvider(booking) {
  return booking.providerId;
}

export function waitingQueue(state, providerId) {
  return state.bookings.filter(item => bookingProvider(item) === providerId && item.status === 'waiting')
    .sort((a, b) => a.checkedInAt - b.checkedInAt || a.sequence - b.sequence);
}

export function activeCounter(state, counter, providerId) {
  return state.bookings.find(item => bookingProvider(item) === providerId && item.counter === counter && ['called', 'serving'].includes(item.status));
}
