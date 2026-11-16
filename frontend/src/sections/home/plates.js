/** Christmas homepage background plates (Figma Christmas 01-Home, decor only — text, buttons and bottles stay live). */
import hero from '../../assets/figma/plates/christmas/home-hero.jpg';
import heroM from '../../assets/figma/plates/christmas/m-home-hero.jpg';
import intro from '../../assets/figma/plates/christmas/home-intro.jpg';
import introM from '../../assets/figma/plates/christmas/m-home-intro.jpg';
import maison from '../../assets/figma/plates/christmas/home-maison.jpg';
import maisonM from '../../assets/figma/plates/christmas/m-home-maison.jpg';
import col1 from '../../assets/figma/plates/christmas/home-collection-tile-1.jpg';
import col2 from '../../assets/figma/plates/christmas/home-collection-tile-2.jpg';
import col3 from '../../assets/figma/plates/christmas/home-collection-tile-3.jpg';
import col1M from '../../assets/figma/plates/christmas/m-home-collection-tile-1.jpg';
import col2M from '../../assets/figma/plates/christmas/m-home-collection-tile-2.jpg';
import col3M from '../../assets/figma/plates/christmas/m-home-collection-tile-3.jpg';
import featured from '../../assets/figma/plates/christmas/home-featured.jpg';
import offers from '../../assets/figma/plates/christmas/home-offers.jpg';
import offersM from '../../assets/figma/plates/christmas/m-home-offers.jpg';
import lab from '../../assets/figma/plates/christmas/home-laboratory.jpg';
import labM from '../../assets/figma/plates/christmas/m-home-laboratory.jpg';
import custom from '../../assets/figma/plates/christmas/home-custom-scent.jpg';
import customM from '../../assets/figma/plates/christmas/m-home-custom-scent.jpg';
import giftCards from '../../assets/figma/plates/christmas/home-gift-cards.jpg';
import giftCardsM from '../../assets/figma/plates/christmas/m-home-gift-cards.jpg';
import story from '../../assets/figma/plates/christmas/home-brand-story.jpg';
import partners from '../../assets/figma/plates/christmas/home-partners.jpg';
import partnersM from '../../assets/figma/plates/christmas/m-home-partners.jpg';

export const PLATES = {
  hero: [hero, heroM], intro: [intro, introM], maison: [maison, maisonM], featured: [featured, null], holiday_offers: [offers, offersM], laboratory: [lab, labM], custom_scent: [custom, customM],
  gift_cards: [giftCards, giftCardsM], brand_story: [story, null], partners: [partners, partnersM],
};

/** Christmas collection tile backgrounds (bokeh + snow + gift boxes), desktop / mobile, by tile position. */
export const COLLECTION_TILES = [[col1, col1M], [col2, col2M], [col3, col3M]];
