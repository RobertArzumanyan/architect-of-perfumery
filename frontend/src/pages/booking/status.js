/**
 * Booking statuses (migration 0005): pending → confirmed → completed / no-show, or cancelled.
 * Booking labels live under "bookingStatus.*" because "status.confirmed" is the order wording ("Preparing").
 */
export const BOOKING_STATUSES = ['pending', 'confirmed', 'completed', 'cancelled', 'no_show'];

export const BOOKING_TONE = { pending: 'warning', held: 'warning', confirmed: 'success', completed: 'neutral', cancelled: 'danger', no_show: 'danger', expired: 'neutral' };

/** Statuses a customer may still cancel (seats are held on the slot). */
export const isActiveBooking = (status) => ['pending', 'held', 'confirmed'].includes(status);
