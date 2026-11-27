import { providers, defaultProvider } from './locations.mjs';

export const counters = ['1', '2'];
export const times = ['10:00', '10:30', '11:00', '11:30', '14:00', '14:30'];
export const statusLabels = {
  confirmed: 'Confirmed', waiting: 'Checked in', called: 'Called',
  serving: 'In service', completed: 'Completed', cancelled: 'Cancelled',
};
const zone = 'Asia/Kolkata';
const dateKey = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' });

export function days(now = Date.now()) {
  const today = new Date(dateKey.format(now) + 'T00:00:00+05:30').getTime();
  return Array.from({ length: 5 }, (_, index) => dateKey.format(today + (index + 1) * 86400000));
}

export function dayLabel(day, options) {
  return new Intl.DateTimeFormat('en-IN', { timeZone: zone, ...options }).format(new Date(day + 'T12:00:00+05:30'));
}

export function timeLabel(time) {
  const [hour, minute] = time.split(':').map(Number);
  return (hour % 12 || 12) + ':' + String(minute).padStart(2, '0') + (hour < 12 ? ' AM' : ' PM');
}

export function canCancel(booking, now = Date.now()) {
  return booking.status === 'confirmed' && now <= new Date(booking.day + 'T' + booking.time + ':00+05:30').getTime() - 3600000;
}

export function initialState() {
  return { bookings: [], nextTicket: 25 };
}

export function available(state, day, time, providerId = defaultProvider) {
  return !state.bookings.some(item => bookingProvider(item) === providerId && item.day === day && item.time === time && item.status !== 'cancelled');
}

export function bookingProvider(booking) {
  return booking.providerId || defaultProvider;
}

export function waitingQueue(state, providerId = defaultProvider) {
  return state.bookings.filter(item => bookingProvider(item) === providerId && item.status === 'waiting')
    .sort((a, b) => a.checkedInAt - b.checkedInAt || a.sequence - b.sequence);
}

export function activeCounter(state, counter, providerId = defaultProvider) {
  return state.bookings.find(item => bookingProvider(item) === providerId && item.counter === counter && ['called', 'serving'].includes(item.status));
}

export function applyAction(state, action, now = Date.now()) {
  const next = structuredClone(state);
  const error = message => ({ state, error: message });
  const providerId = action.providerId ?? defaultProvider;
  if (!Object.hasOwn(providers, providerId)) return error('Choose a listed provider.');
  if (action.type === 'book') {
    const name = typeof action.name === 'string' ? action.name.trim() : '';
    if (name.length < 2 || name.length > 55) return error('Enter a name between 2 and 55 characters.');
    if (!days(now).includes(action.day) || !times.includes(action.time)) return error('Choose an available date and time.');
    if (!available(next, action.day, action.time, providerId)) return error('That time is no longer available. Choose another time.');
    const sequence = next.nextTicket++;
    const booking = { id: 'Q–' + String(sequence).padStart(3, '0'), sequence, providerId, name, day: action.day, time: action.time, status: 'confirmed' };
    next.bookings.push(booking);
    return { state: next, booking, message: 'Appointment confirmed. Your ticket is ' + booking.id + '.' };
  }
  if (action.type === 'call') {
    if (!counters.includes(action.counter)) return error('Choose a counter first.');
    const active = activeCounter(next, action.counter, providerId);
    if (active) return error('This counter already has an active ticket.');
    const ticket = waitingQueue(next, providerId)[0];
    if (!ticket) return error('No checked-in customers are waiting.');
    ticket.counter = action.counter;
    ticket.status = 'called';
    return { state: next, booking: ticket, message: ticket.id + ' called to Counter ' + action.counter + '.' };
  }
  const booking = next.bookings.find(item => item.id === action.id);
  if (!booking || (action.type !== 'cancel' && bookingProvider(booking) !== providerId)) return error('This appointment is no longer available.');
  if (action.type === 'cancel') {
    if (!canCancel(booking, now)) return error('This appointment can no longer be cancelled here.');
    booking.status = 'cancelled';
  } else if (action.type === 'checkIn') {
    if (booking.status !== 'confirmed') return error('Only confirmed appointments can be checked in.');
    booking.checkedInAt = now;
    booking.status = 'waiting';
  } else {
    const transition = action.type === 'start' ? ['called', 'serving'] : action.type === 'complete' ? ['serving', 'completed'] : null;
    if (!transition || action.counter !== booking.counter || booking.status !== transition[0]) return error('The ticket changed. Check its current status before trying again.');
    booking.status = transition[1];
  }
  return { state: next, booking, message: booking.id + ' · ' + statusLabels[booking.status] };
}
