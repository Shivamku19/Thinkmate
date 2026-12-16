const rtf =
  typeof Intl !== 'undefined' && Intl.RelativeTimeFormat
    ? new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
    : null;

const DIVISIONS = [
  { amount: 60, name: 'seconds' },
  { amount: 60, name: 'minutes' },
  { amount: 24, name: 'hours' },
  { amount: 7, name: 'days' },
  { amount: 4.34524, name: 'weeks' },
  { amount: 12, name: 'months' },
  { amount: Number.POSITIVE_INFINITY, name: 'years' },
];

export function formatRelativeTime(dateInput) {
  if (!dateInput) return '';
  const timestamp =
    typeof dateInput === 'number' ? dateInput : new Date(dateInput).getTime();
  if (Number.isNaN(timestamp)) return '';

  let duration = (timestamp - Date.now()) / 1000;
  if (Math.abs(duration) < 45) return 'a few seconds ago';

  for (const division of DIVISIONS) {
    if (Math.abs(duration) < division.amount) {
      const rounded = Math.round(duration);
      if (rtf) return rtf.format(rounded, division.name);
      const abs = Math.abs(rounded);
      const unit = abs === 1 ? division.name.slice(0, -1) : division.name;
      return rounded < 0 ? `${abs} ${unit} ago` : `in ${abs} ${unit}`;
    }
    duration /= division.amount;
  }

  return '';
}
