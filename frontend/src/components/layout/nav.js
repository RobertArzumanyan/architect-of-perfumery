/** Navigation model shared by header, mobile menu and footer (Figma header + footer components). */
export const MAIN_NAV = [
  { key: 'nav.home', to: '/' },
  { key: 'nav.maison', to: '/maison-de-parfum' },
  { key: 'nav.architect', to: '/architect-of-perfumery' },
  { key: 'nav.laboratory', to: '/laboratory' },
  { key: 'nav.iaapf', to: '/iaapf' },
  { key: 'nav.arsenyan', to: '/arsenyan' },
];
export const FOOTER_SITE = [
  { key: 'footer.maison', to: '/maison-de-parfum' },
  { key: 'nav.architect', to: '/architect-of-perfumery' },
  { key: 'nav.laboratory', to: '/laboratory' },
  { key: 'nav.iaapf', to: '/iaapf' },
  { key: 'nav.arsenyan', to: '/arsenyan' },
];
/** Legal policies, in footer order (the footer lists only the published ones — Admin → Legal). */
export const POLICIES = ['terms', 'privacy', 'personal-data', 'cancellation', 'returns', 'delivery'];
