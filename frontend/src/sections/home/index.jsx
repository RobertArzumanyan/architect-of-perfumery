/** 01 Home — sections come from /content/homepage in the admin-defined order (A4) for the active theme. */
import { useRef } from 'react';
import s from './home.module.css';
import { useDesignZoom } from './layout';
import Hero from './Hero';
import { Intro, Maison } from './IntroMaison';
import { NewCollections, Featured } from './CollectionsFeatured';
import { HolidayOffers, GiftWrapping } from './HolidaySections';
import { Laboratory, CustomScent, BrandStory, Partners } from './LowerSections';
import GiftCards from './GiftCards';

const SECTIONS = {
  hero: Hero, intro: Intro, maison: Maison, new_collections: NewCollections, featured: Featured,
  holiday_offers: HolidayOffers, gift_wrapping: GiftWrapping, laboratory: Laboratory, custom_scent: CustomScent,
  gift_cards: GiftCards, brand_story: BrandStory, partners: Partners,
};

export default function HomeSections({ sections, christmas }) {
  const ref = useRef(null);
  useDesignZoom(ref);
  return (
    <div ref={ref} className={s.home}>
      {sections.map((section) => {
        const C = SECTIONS[section.key];
        // display:contents wrapper = stable section id for the website editor, no effect on layout
        return C ? <div key={section.key} className="cms-contents" data-cms-section={`home.${section.key}`}><C section={section} christmas={christmas} /></div> : null;
      })}
    </div>
  );
}
