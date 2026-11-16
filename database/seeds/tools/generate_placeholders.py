#!/usr/bin/env python3
"""Generates 002_figma_placeholders.sql from the Figma texts below (exact Armenian strings from the
Figma file, layers listed in docs/design/CONTENT-REGISTER.md) and their English translations
(review sheet D21). Every row is flagged is_placeholder = true. Re-run after editing:  python3 generate_placeholders.py"""
import json, os

def lit(s): return "'" + s.replace("'", "''") + "'"
def js(o): return lit(json.dumps(o, ensure_ascii=False)) + '::jsonb'
T = lambda hy, en: {'hy': hy, 'en': en}
TEMP = T('Ժամանակավոր տեքստ, որը կփոխարինվի բրենդի տեքստով։', 'Temporary text, to be replaced with brand copy.')

# ---------------- Homepage sections (Figma 01-Home, both themes; order = Figma order) ----------------
def link(hy, en, href): return {'label': T(hy, en), 'href': href}
S = {}
S['hero'] = {'eyebrow': T('ARCHITECT OF PERFUMERY', 'ARCHITECT OF PERFUMERY'), 'title': T('Բույրը՝ որպես\nճարտարապետություն', 'Scent as\narchitecture'),
             'text': TEMP, 'cta': link('Բացահայտել', 'Discover', '/shop')}
S['intro'] = {'eyebrow': T('ՆԵՐԿԱՅԱՑՈՒՄ', 'INTRODUCTION'),
              'text': T('Կարճ ներկայացում բրենդի մասին՝ մեծ,\nհանգիստ տառերով և շատ օդով։ Տեքստը\nժամանակավոր է և ցույց է տալիս ծավալը։',
                        'A short introduction to the brand — large,\ncalm letters and plenty of air. This text\nis temporary and shows the volume.'),
              'link': link('Իմանալ ավելին →', 'Learn more →', '/architect-of-perfumery')}
S['maison'] = {'eyebrow': T('ARCHITECT MAISON DE PARFUM', 'ARCHITECT MAISON DE PARFUM'), 'title': T('Օծանելիքի տունը', 'The House of Perfume'),
               'text': T('Այստեղ կլինի տան փիլիսոփայության և արտադրանքի\nաշխարհի կարճ նկարագրությունը։ Ժամանակավոր տեքստ։',
                         'A short description of the house philosophy and the world\nof its creations will go here. Temporary text.'),
               'link': link('Այցելել Maison →', 'Visit the Maison →', '/maison-de-parfum')}
S['new_collections'] = {'eyebrow': T('ՆՈՐ ՀԱՎԱՔԱԾՈՒՆԵՐ', 'NEW COLLECTIONS'), 'title': T('Նոր հավաքածուներ', 'New collections'), 'link': link('Բոլորը →', 'View all →', '/shop')}
S['featured'] = {'title': T('Ընտրված օծանելիքներ', 'Selected perfumes')}
S['laboratory'] = {'eyebrow': T('PERFUME LABORATORY', 'PERFUME LABORATORY'), 'title': T('Լաբորատորիա', 'Laboratory'),
                   'text': T('Ներկայացում լաբորատորիայի և այն մասին,\nթե ինչպես է ստեղծվում բույրը։ Ժամանակավոր տեքստ։', 'An introduction to the laboratory and to how\na scent is created. Temporary text.'),
                   'steps': [T('01 Ծանոթացում', '01 Introduction'), T('02 Նոտաների ընտրություն', '02 Choosing the notes'), T('03 Ձեր բույրը', '03 Your scent')],
                   'href': '/laboratory'}
S['custom_scent'] = {'eyebrow': T('ԱՆՀԱՏԱԿԱՆ ԲՈՒՅՐ', 'BESPOKE SCENT'), 'title': T('Ստեղծեք ձեր սեփական բույրը', 'Create your own scent'),
                     'text': T('Առաջարկի կարճ նկարագրություն՝ ժամանակավոր տեքստ։', 'A short description of the offer — temporary text.'), 'cta': link('Ամրագրել այցը', 'Book a visit', '/booking')}
S['gift_cards'] = {'card_label': T('ARCHITECT · ՆՎԵՐ ՔԱՐՏ', 'ARCHITECT · GIFT CARD'), 'eyebrow': T('ՆՎԵՐ ՔԱՐՏԵՐ', 'GIFT CARDS'), 'title': T('Նվիրեք բույր', 'Give a scent'),
                   'text': T('Ընտրեք դիզայնը և գումարը, ավելացրեք\nանհատական հաղորդագրություն։', 'Choose the design and amount, and add\na personal message.'), 'cta': link('Ընտրել քարտը', 'Choose a card', '/gift-cards')}
S['brand_story'] = {'eyebrow': T('ԲՐԵՆԴԻ ՊԱՏՄՈՒԹՅՈՒՆ', 'BRAND STORY'), 'title': T('Պատմություն,\nորը դեռ կգրվի', 'A story\nyet to be written'),
                    'text': T('Բրենդի պատմության տեղը։ Ժամանակավոր տեքստ,\nորը կփոխարինվի հաստատված բովանդակությամբ։', 'Space for the brand story. Temporary text,\nto be replaced with approved content.')}
S['partners'] = {'items': [
    {'photo_label': T('ԼՈՒՍԱՆԿԱՐԻ ՏԵՂ · IAAPF', 'PHOTO PLACEHOLDER · IAAPF'), 'title': T('IAAPF', 'IAAPF'), 'link': link('Բացել էջը →', 'Open page →', '/iaapf')},
    {'photo_label': T('ԼՈՒՍԱՆԿԱՐԻ ՏԵՂ · Arsenyan', 'PHOTO PLACEHOLDER · Arsenyan'), 'title': T('Arsenyan', 'Arsenyan'), 'link': link('Բացել էջը →', 'Open page →', '/arsenyan')}]}

X = json.loads(json.dumps(S))  # Christmas variants (Figma Christmas 01-Home)
X['hero'] = {'eyebrow': T('ԱՄԱՆՈՐՅԱ ՀԱՎԱՔԱԾՈՒ', 'NEW YEAR COLLECTION'), 'title': T('Նվիրեք բույր\nայս Ամանորին', 'Give a scent\nthis New Year'), 'text': TEMP,
             'cta': link('Ընտրել նվեր', 'Choose a gift', '/shop?tag=gift'), 'cta2': link('Նվեր քարտեր', 'Gift cards', '/gift-cards')}
X['intro'] = {'eyebrow': T('ՏՈՆԱԿԱՆ ՆԵՐԿԱՅԱՑՈՒՄ', 'FESTIVE INTRODUCTION'),
              'text': T('Կարճ տոնական ուղերձ բրենդից՝ մեծ,\nհանգիստ տառերով։ Տեքստը ժամանակավոր է\nև ցույց է տալիս ծավալը։', 'A short festive message from the brand — large,\ncalm letters. This text is temporary\nand shows the volume.'),
              'link': link('Իմանալ ավելին →', 'Learn more →', '/architect-of-perfumery')}
X['new_collections'] = {'eyebrow': T('ՏՈՆԱԿԱՆ ՀԱՎԱՔԱԾՈՒՆԵՐ', 'FESTIVE COLLECTIONS'), 'title': T('Ամանորյա հավաքածուներ', 'New Year collections'), 'link': link('Բոլորը →', 'View all →', '/shop')}
X['featured'] = {'title': T('Նվերներ Ամանորին', 'Gifts for the New Year'), 'source': 'gift'}
X['holiday_offers'] = {'eyebrow': T('ՀԱՏՈՒԿ ԱՌԱՋԱՐԿՆԵՐ', 'SPECIAL OFFERS'), 'title': T('Ամանորյա առաջարկներ', 'New Year offers'), 'items': [
    {'title': T('Նվերային հավաքածու', 'Gift set'), 'terms': T('Պայմանները՝ ժամանակավոր տեքստ', 'Terms: temporary text')},
    {'title': T('2+1 նվեր', '2+1 gift'), 'terms': T('Պայմանները՝ ժամանակավոր տեքստ', 'Terms: temporary text'), 'decision': 'D12'},
    {'title': T('Անհատական բույր՝ նվեր', 'A bespoke scent as a gift'), 'terms': T('Պայմանները՝ ժամանակավոր տեքստ', 'Terms: temporary text')}]}
X['gift_wrapping'] = {'eyebrow': T('ՆՎԵՐԻ ՓԱԹԵԹԱՎՈՐՈՒՄ', 'GIFT WRAPPING'), 'title': T('Ընտրեք ձեր փաթեթը', 'Choose your wrapping'),
                      'item_description': T('Ժամանակավոր նկարագրություն', 'Temporary description')}
X['laboratory']['text'] = T('Ստեղծեք բույր որպես անհատական նվեր։\nՆկարագրությունը ժամանակավոր տեքստ է։', 'Create a scent as a personal gift.\nThe description is temporary text.')
X['laboratory']['steps'][2] = T('03 Ձեր ամանորյա բույրը', '03 Your New Year scent')
X['custom_scent']['title'] = T('Ձեր ամանորյա բույրը', 'Your New Year scent')
X['gift_cards'] = {'cards': [{'design': 'emerald', 'label': T('ՆՎԵՐ ՔԱՐՏ · ԶՄՐՈՒԽՏ', 'GIFT CARD · EMERALD')}, {'design': 'gold', 'label': T('ՆՎԵՐ ՔԱՐՏ · ՈՍԿԵ', 'GIFT CARD · GOLD')},
                             {'design': 'snow', 'label': T('ՆՎԵՐ ՔԱՐՏ · ՁՅՈՒՆ', 'GIFT CARD · SNOW')}], 'card_brand': 'ARCHITECT', 'card_amount': T('00 000 ֏', '00 000 ֏'),
                   'eyebrow': T('ՆՎԵՐ ՔԱՐՏԵՐ', 'GIFT CARDS'), 'title': T('Նվիրեք բույր', 'Give a scent'),
                   'text': T('Ընտրեք ամանորյա դիզայնը և գումարը, ավելացրեք\nանհատական հաղորդագրություն։', 'Choose a New Year design and amount, and add\na personal message.'), 'cta': link('Ընտրել քարտը', 'Choose a card', '/gift-cards')}

# Mobile (390) Figma frames carry shorter/rewrapped copy for some sections: stored as "<field>_mobile" next to the desktop field.
def mob(d, **kw):
    for k, v in kw.items(): d[k + '_mobile'] = v
INTRO_M = T('Կարճ ներկայացում բրենդի\nմասին՝ հանգիստ տառերով։\nՏեքստը ժամանակավոր է։', 'A short introduction to the brand —\nin calm letters.\nThis text is temporary.')
for D in (S, X):
    mob(D['intro'], text=INTRO_M)
    mob(D['maison'], text=T('Տան փիլիսոփայության և արտադրանքի\nաշխարհի կարճ նկարագրությունը։', 'A short description of the house philosophy\nand the world of its creations.'))
    mob(D['new_collections'], eyebrow=T('ՀԱՎԱՔԱԾՈՒՆԵՐ', 'COLLECTIONS'))
    mob(D['brand_story'], text=T('Բրենդի պատմության տեղը։ Ժամանակավոր\nտեքստ, որը կփոխարինվի։', 'Space for the brand story. Temporary\ntext, to be replaced.'))
mob(S['hero'], text=T('Ժամանակավոր տեքստ։', 'Temporary text.'))
mob(X['hero'], text='')
mob(X['new_collections'], title=T('Ամանորյա հավաքածու', 'New Year collection'))
mob(S['custom_scent'], title=T('Ստեղծեք ձեր\nսեփական բույրը', 'Create your\nown scent'), text='')
mob(X['custom_scent'], title=T('Ձեր ամանորյա\nբույրը', 'Your New Year\nscent'), text='')
mob(X['laboratory'], text=T('Ներկայացում լաբորատորիայի և այն մասին,\nթե ինչպես է ստեղծվում բույրը։', 'An introduction to the laboratory and to how\na scent is created.'),
    steps=[T('01 Ծանոթացում', '01 Introduction'), T('02 Նոտաների ընտրություն', '02 Choosing the notes'), T('03 Ձեր բույրը', '03 Your scent')])
mob(S['laboratory'], text=T('Ներկայացում լաբորատորիայի և այն մասին,\nթե ինչպես է ստեղծվում բույրը։', 'An introduction to the laboratory and to how\na scent is created.'))
mob(X['gift_cards'], text=T('Ընտրեք դիզայնը և գումարը, ավելացրեք\nանհատական հաղորդագրություն։', 'Choose the design and amount, and add\na personal message.'), card_label=T('ՆՎԵՐ ՔԱՐՏ', 'GIFT CARD'))

# Non-localised section config: the temporary Figma bottle images drawn in each section (placeholders, never AOP products)
B = lambda n: f'/assets/figma/bottles/p{n}.png'
CONFIG = {}
for th in ('regular', 'christmas'):
    CONFIG[(th, 'hero')] = {'images': [B(1), B(2), B(3)]}
    CONFIG[(th, 'brand_story')] = {'image': B(2)}
CONFIG[('christmas', 'featured')] = {'tag': 'gift'}
CONFIG[('christmas', 'holiday_offers')] = {'item_images': [B(2), None, B(1)]}

REG_ORDER = ['hero', 'intro', 'maison', 'new_collections', 'featured', 'laboratory', 'custom_scent', 'gift_cards', 'brand_story', 'partners']
XMAS_ORDER = ['hero', 'intro', 'maison', 'new_collections', 'featured', 'holiday_offers', 'gift_wrapping', 'laboratory', 'custom_scent', 'gift_cards', 'brand_story', 'partners']

def split(o, loc):
    if isinstance(o, dict):
        if set(o) == {'hy', 'en'}: return o[loc]
        return {k: split(v, loc) for k, v in o.items()}
    if isinstance(o, list): return [split(v, loc) for v in o]
    return o

out = ['-- 002 Figma placeholder content. GENERATED by seeds/tools/generate_placeholders.py — do not edit by hand.',
       '-- Every row is_placeholder = true: temporary Figma content to be replaced by the owner (docs/design/CONTENT-REGISTER.md).',
       '-- Product bottle images are the TEMPORARY Figma placeholders (third-party bottles), never to be presented as AOP products.', '']
for theme, order, data in [('regular', REG_ORDER, S), ('christmas', XMAS_ORDER, X)]:
    for i, key in enumerate(order, 1):
        cfg = js(CONFIG.get((theme, key), {}))
        out.append(f"INSERT INTO homepage_sections (theme, key, sort, is_placeholder, config) VALUES ('{theme}', '{key}', {i}, true, {cfg}) "
                   f"ON CONFLICT (theme, key) DO UPDATE SET config = EXCLUDED.config WHERE homepage_sections.config = '{{}}'::jsonb;")
        for loc in ('hy', 'en'):
            out.append(f"INSERT INTO homepage_section_translations (section_id, locale, content) SELECT id, '{loc}', {js(split(data[key], loc))} FROM homepage_sections WHERE theme = '{theme}' AND key = '{key}' ON CONFLICT DO NOTHING;")

# ---------------- CMS pages (Figma 10, 11, 14, 19, 20, 21, 60–65) ----------------
pages = {}
pages['maison-de-parfum'] = ('maison', T('Architect Maison de Parfum', 'Architect Maison de Parfum'), {
  'hero': {'images': [B(1), B(2), B(3)], 'eyebrow': T('ARCHITECT MAISON DE PARFUM', 'ARCHITECT MAISON DE PARFUM'), 'title': T('Օծանելիքի տունը', 'The House of Perfume'), 'text': T('Տան ներկայացման ժամանակավոր տեքստ, որը\nկփոխարինվի բրենդի տեքստով։', 'Temporary introduction of the house,\nto be replaced with brand copy.')},
  'philosophy': {'eyebrow': T('ՓԻԼԻՍՈՓԱՅՈՒԹՅՈՒՆ', 'PHILOSOPHY'), 'text': T('Տան փիլիսոփայությունն այստեղ կլինի\nմեծ, հանգիստ տառերով՝ ժամանակավոր\nտեքստով, մինչև հաստատված\nբովանդակությունը։', 'The philosophy of the house will be here\nin large, calm letters — temporary\ntext until the approved\ncontent arrives.')},
  'story': {'eyebrow': T('ԲՐԵՆԴԻ ՊԱՏՄՈՒԹՅՈՒՆ', 'BRAND STORY'), 'title': T('Ինչպես սկսվեց\nտունը', 'How the house\nbegan'), 'text': T('Պատմության ժամանակավոր տեքստ։ Չի պարունակում\nհաստատված փաստեր։', 'Temporary story text. Contains no\nconfirmed facts.')},
  'approach': {'eyebrow': T('ՍՏԵՂԾՄԱՆ ՄՈՏԵՑՈՒՄ', 'CREATIVE APPROACH'), 'title': T('Բույրի ստեղծումը', 'Creating a scent'), 'text': T('Օծանելիքի ստեղծման մոտեցման ժամանակավոր\nնկարագրություն։', 'Temporary description of the approach\nto creating perfume.'), 'link': link('Այցելել լաբորատորիա →', 'Visit the laboratory →', '/laboratory')},
  'featured': {'eyebrow': T('FEATURED COLLECTIONS', 'FEATURED COLLECTIONS'), 'title': T('Ընտրված հավաքածուներ', 'Selected collections')},
  'cta': {'eyebrow': T('Անցեք ապրանքներին', 'Go to the products'), 'button': link('Բոլոր օծանելիքները', 'All perfumes', '/shop')}})
pages['architect-of-perfumery'] = ('architect', T('Architect of Perfumery', 'Architect of Perfumery'), {
  'hero': {'eyebrow': T('ARCHITECT OF PERFUMERY', 'ARCHITECT OF PERFUMERY'), 'title': T('Բրենդը՝ մեկ\nնախադասությամբ', 'The brand in one\nsentence'), 'text': T('Բրենդի կարճ ներկայացում՝ ժամանակավոր տեքստ։', 'A short introduction to the brand — temporary text.')},
  'features': [{'n': f'0{i}', 'title': T(f'Առանձնահատկություն 0{i}', f'Feature 0{i}'), 'text': T('Կարճ տեքստ', 'Short text')} for i in range(1, 5)],
  'product': {'image': B(2), 'eyebrow': T('ԱՐՏԱԴՐԱՆՔ', 'PRODUCTS'), 'title': T('Արտադրանքի\nներկայացում', 'Introducing\nthe products'), 'text': T('Ժամանակավոր տեքստ արտադրանքի մասին։', 'Temporary text about the products.')},
  'visual': {'image': B(3), 'eyebrow': T('ՎԻԶՈՒԱԼ ՊԱՏՄՈՒԹՅՈՒՆ', 'VISUAL STORY'), 'title': T('Վիզուալ պատմություն', 'Visual story'), 'text': T('Պատմության կարճ\nպարբերություն՝\nժամանակավոր\nտեքստ։', 'A short paragraph\nof the story —\ntemporary\ntext.')},
  'preview': {'eyebrow': T('COLLECTION PREVIEW', 'COLLECTION PREVIEW'), 'title': T('Հավաքածուի նախադիտում', 'Collection preview')}})
pages['laboratory'] = ('laboratory_info', T('Լաբորատորիա', 'Laboratory'), {
  'hero': {'eyebrow': T('PERFUME LABORATORY', 'PERFUME LABORATORY'), 'title': T('Լաբորատորիա', 'Laboratory'), 'text': T('Լաբորատորիայի ներկայացում և անհատական բույրի\nհնարավորություն՝ ժամանակավոր տեքստ։', 'An introduction to the laboratory and the bespoke\nscent experience — temporary text.')},
  'process': {'image': B(3), 'eyebrow': T('ԳՈՐԾԸՆԹԱՑ', 'PROCESS'), 'title': T('Ինչպես է ստեղծվում բույրը', 'How a scent is created'), 'steps': [
     {'n': '01', 'title': T('Ծանոթացում', 'Introduction'), 'text': T('Կարճ նկարագրություն', 'Short description')},
     {'n': '02', 'title': T('Նոտաների ընտրություն', 'Choosing the notes'), 'text': T('Կարճ նկարագրություն', 'Short description')},
     {'n': '03', 'title': T('Փորձարկում', 'Testing'), 'text': T('Կարճ նկարագրություն', 'Short description')},
     {'n': '04', 'title': T('Ձեր բույրը', 'Your scent'), 'text': T('Կարճ նկարագրություն', 'Short description')}]},
  'booking': {'eyebrow': T('ԱՄՐԱԳՐՈՒՄ', 'BOOKING'), 'title': T('Ամրագրեք ձեր այցը', 'Book your visit')}})
pages['iaapf'] = ('iaapf', T('IAAPF', 'IAAPF'), {
  'hero': {'photo_label': T('ԼՈՒՍԱՆԿԱՐԻ ՏԵՂ · IAAPF', 'PHOTO PLACEHOLDER · IAAPF'), 'title': T('IAAPF', 'IAAPF')},
  'sections': [{'title': T('Ներկայացում', 'Introduction'), 'text': T('Ժամանակավոր տեքստ։ Պաշտոնական տեղեկությունը կփոխարինվի։', 'Temporary text. The official information will replace it.')},
               {'title': T('Գործունեություն', 'Activities'), 'text': T('Ժամանակավոր տեքստ գործունեության մասին։', 'Temporary text about the activities.')},
               {'title': T('Նպատակ', 'Purpose'), 'text': T('Ժամանակավոր տեքստ նպատակի մասին։', 'Temporary text about the purpose.')},
               {'title': T('Հիմնական տեղեկություն', 'Key information'), 'text': T('Ժամանակավոր տեքստ։', 'Temporary text.')}],
  'gallery': [T(f'ԼՈՒՍԱՆԿԱՐԻ ՏԵՂ · IAAPF {i}', f'PHOTO PLACEHOLDER · IAAPF {i}') for i in (1, 2, 3)]})
pages['arsenyan'] = ('arsenyan', T('Arsenyan', 'Arsenyan'), {
  'hero': {'title': T('Arsenyan', 'Arsenyan'), 'text': T('Ներկայացում՝ ժամանակավոր տեքստ', 'Introduction — temporary text'), 'photo_label': T('ԼՈՒՍԱՆԿԱՐԻ ՏԵՂ · Arsenyan', 'PHOTO PLACEHOLDER · Arsenyan')},
  'story': {'eyebrow': T('ՊԱՏՄՈՒԹՅՈՒՆ', 'HISTORY'), 'title': T('Պատմություն', 'History'), 'text': T('Ժամանակավոր տեքստ պատմության մասին։', 'Temporary text about the history.'), 'photo_label': T('ԼՈՒՍԱՆԿԱՐԻ ՏԵՂ · Arsenyan 2', 'PHOTO PLACEHOLDER · Arsenyan 2')},
  'ideology': {'eyebrow': T('ԳԱՂԱՓԱՐԱԽՈՍՈՒԹՅՈՒՆ', 'PHILOSOPHY'), 'title': T('Գաղափարախոսություն', 'Philosophy'), 'text': T('Ժամանակավոր տեքստ գաղափարախոսության մասին։', 'Temporary text about the philosophy.')},
  'info': {'eyebrow': T('ՀԻՄՆԱԿԱՆ ՏԵՂԵԿՈՒԹՅՈՒՆ', 'KEY INFORMATION'), 'items': [{'title': T(f'Կետ 0{i}', f'Point 0{i}'), 'text': T('Ժամանակավոր տեքստ', 'Temporary text')} for i in (1, 2, 3)]}})
POLICY_BODY = {'toc_title': T('Բովանդակություն', 'Contents'), 'notice': T('Ժամանակավոր բովանդակություն։ Հաստատված իրավական տեքստ չէ։', 'Temporary content. Not approved legal text.'),
  'sections': [{'toc': T(f'{i}. Բաժին', f'{i}. Section'), 'title': T(f'{i}. Բաժնի վերնագիր', f'{i}. Section title'),
                'text': T('Այս տեղում կլինի բաժնի խմբագրվող տեքստը։ Բովանդակությունը ժամանակավոր է\nև ցույց է տալիս ընթերցման հարմար լայնությունը, տողերի հեռավորությունը և\nպարբերությունների կառուցվածքը։',
                          'The editable text of this section will be here. The content is temporary\nand shows a comfortable reading width, line spacing and\nparagraph structure.')} for i in range(1, 6)]}
for slug, hy, en in [('delivery', 'Առաքում', 'Delivery'), ('purchase', 'Գնման քաղաքականություն', 'Purchase policy'), ('privacy', 'Գաղտնիության քաղաքականություն', 'Privacy policy'),
                     ('returns', 'Վերադարձի և փոխհատուցման քաղաքականություն', 'Returns and refunds policy'), ('terms', 'Ծառայության պայմաններ և դրույթներ', 'Terms and conditions of service'),
                     ('gift-card', 'Նվեր քարտի քաղաքականություն', 'Gift card policy')]:
    pages[f'policies/{slug}'] = ('policy', T(hy, en), POLICY_BODY)

out.append('')
for slug, (tpl, title, body) in pages.items():
    out.append(f"INSERT INTO cms_pages (slug, template, status, is_placeholder) VALUES ({lit(slug)}, '{tpl}', 'published', true) ON CONFLICT (slug) DO NOTHING;")
    for loc in ('hy', 'en'):
        out.append(f"INSERT INTO cms_page_translations (page_id, locale, title, body) SELECT id, '{loc}', {lit(title[loc])}, {js(split(body, loc))} FROM cms_pages WHERE slug = {lit(slug)} ON CONFLICT DO NOTHING;")

# ---------------- Media: temporary Figma assets ----------------
out.append('')
media = [('/assets/figma/bottles/p1.png', 'Temporary placeholder bottle 1', True), ('/assets/figma/bottles/p2.png', 'Temporary placeholder bottle 2', True),
         ('/assets/figma/bottles/p3.png', 'Temporary placeholder bottle 3', True)]
for url, alt, ph in media:
    out.append(f"INSERT INTO media (url, mime, alt_en, alt_hy, source, is_placeholder) VALUES ({lit(url)}, 'image/png', {lit(alt)}, {lit('Ժամանակավոր նկար')}, 'figma', {str(ph).lower()}) ON CONFLICT (url) DO NOTHING;")

# ---------------- Collections 01–03 and Perfumes 01–09 (Figma shop grid) ----------------
out.append('')
for i in (1, 2, 3):
    out.append(f"INSERT INTO collections (slug, sort, is_placeholder, is_holiday) VALUES ('collection-0{i}', {i}, true, false) ON CONFLICT (slug) DO NOTHING;")
    for loc, name in (('hy', f'Հավաքածու 0{i}'), ('en', f'Collection 0{i}')):
        out.append(f"INSERT INTO collection_translations (collection_id, locale, name) SELECT id, '{loc}', {lit(name)} FROM collections WHERE slug = 'collection-0{i}' ON CONFLICT DO NOTHING;")
# Collection tiles (Figma 05) show bottles p3, p2, p1 — temporary covers, only set while no cover was chosen.
for i, n in ((1, 3), (2, 2), (3, 1)):
    out.append(f"UPDATE collections SET cover_media_id = (SELECT id FROM media WHERE url = '{B(n)}') WHERE slug = 'collection-0{i}' AND cover_media_id IS NULL;")
# Christmas gift-wrapping designs (Figma Christmas 06c, rendered 1:1) and their temporary description.
for key, file, node in (('gold_stars', 'gold-stars', '7:1452 Wrap / star'), ('snowflakes', 'snowflakes', '7:1452 Wrap / flake'), ('fir', 'fir', '7:1452 Wrap / tree'), ('gold_dots', 'gold-dots', '7:1452 Wrap / dot')):
    url = f'/assets/figma/wraps/{file}.jpg'
    out.append(f"INSERT INTO media (url, mime, width, height, alt_en, alt_hy, source, figma_node_id, is_placeholder) VALUES ({lit(url)}, 'image/jpeg', 306, 324, NULL, NULL, 'figma', {lit(node)}, false) ON CONFLICT (url) DO NOTHING;")
    out.append(f"UPDATE gift_wrap_options SET media_id = (SELECT id FROM media WHERE url = {lit(url)}) WHERE key = '{key}' AND media_id IS NULL;")
for loc, d in (('hy', 'Ժամանակավոր նկարագրություն'), ('en', 'Temporary description')):
    out.append(f"UPDATE gift_wrap_option_translations t SET description = {lit(d)} FROM gift_wrap_options g WHERE g.id = t.gift_wrap_option_id AND g.theme = 'christmas' AND t.locale = '{loc}' AND t.description IS NULL;")
# Attribute values are the ones drawn in Figma filters/product page; prices are the Figma placeholder (0 = "00 000 ֏").
families = ['woody', 'floral', 'citrus']; genders = ['unisex', 'women', 'men']; intens = ['dense', 'light', 'medium']
for i in range(1, 10):
    slug = f'perfume-0{i}'
    out.append(f"INSERT INTO products (slug, status, gender, concentration, scent_family_id, intensity, longevity_pct, intensity_pct, is_new, is_bestseller, is_gift_suggestion, is_placeholder) "
               f"SELECT '{slug}', 'active', '{genders[(i-1)%3]}', '{'parfum' if i % 2 else 'edp'}', (SELECT id FROM scent_families WHERE key = '{families[(i-1)%3]}'), '{intens[(i-1)%3]}', 70, 50, {str(i<=3).lower()}, {str(i in (2,5,8)).lower()}, true, true "
               f"WHERE NOT EXISTS (SELECT 1 FROM products WHERE slug = '{slug}');")
    for loc, name, sub, desc in (('hy', f'Օծանելիք 0{i}', 'ԿԱՐՃ ԵՆԹԱՎԵՐՆԱԳԻՐ', 'Բույրի կարճ նկարագրությունը՝ ժամանակավոր տեքստ, որը\nկփոխարինվի բրենդի տեքստով։'),
                                 ('en', f'Perfume 0{i}', 'SHORT SUBTITLE', 'A short description of the scent — temporary text, to be\nreplaced with brand copy.')):
        out.append(f"INSERT INTO product_translations (product_id, locale, name, subtitle, short_description, character_text, usage_tips) SELECT id, '{loc}', {lit(name)}, {lit(sub)}, {lit(desc)}, "
                   f"{lit('Բաղադրիչների և օծանելիքի բնույթի ժամանակավոր նկարագրություն։' if loc=='hy' else 'Temporary description of the ingredients and character of the perfume.')}, "
                   f"{lit('Խորհուրդների ժամանակավոր տեքստ։' if loc=='hy' else 'Temporary text with tips.')} FROM products WHERE slug = '{slug}' ON CONFLICT DO NOTHING;")
        # Figma "Product card content" second line (different from the product-page subtitle)
        out.append(f"UPDATE product_translations t SET card_text = {lit('Կարճ նկարագրություն' if loc=='hy' else 'Short description')} FROM products p "
                   f"WHERE p.id = t.product_id AND p.slug = '{slug}' AND t.locale = '{loc}' AND t.card_text IS NULL;")
    for ml in (30, 50, 100):
        out.append(f"INSERT INTO product_variants (product_id, volume_ml, sku, price_amd) SELECT id, {ml}, 'PH-0{i}-{ml}', 0 FROM products WHERE slug = '{slug}' ON CONFLICT DO NOTHING;")
    out.append(f"INSERT INTO inventory (variant_id, on_hand) SELECT v.id, 0 FROM product_variants v JOIN products p ON p.id = v.product_id WHERE p.slug = '{slug}' ON CONFLICT DO NOTHING;")
    # Figma 40 gallery: the product's own bottle first, then the other two temporary bottles as thumbnails
    for k in range(3):
        out.append(f"INSERT INTO product_images (product_id, media_id, sort) SELECT p.id, m.id, {k} FROM products p, media m WHERE p.slug = '{slug}' AND m.url = '/assets/figma/bottles/p{(i-1+k)%3+1}.png' ON CONFLICT DO NOTHING;")
    out.append(f"INSERT INTO product_collections (product_id, collection_id) SELECT p.id, c.id FROM products p, collections c WHERE p.slug = '{slug}' AND c.slug = 'collection-0{(i-1)%2+1}' ON CONFLICT DO NOTHING;")
    out.append(f"INSERT INTO product_categories (product_id, category_id) SELECT p.id, c.id FROM products p, categories c WHERE p.slug = '{slug}' AND c.slug = '{'parfum' if i % 2 else 'eau-de-parfum'}' ON CONFLICT DO NOTHING;")
    for tier, note in (('top', 'bergamot'), ('heart', 'rose'), ('base', 'vetiver')):
        out.append(f"INSERT INTO product_notes (product_id, note_id, tier) SELECT p.id, n.id, '{tier}' FROM products p, notes n WHERE p.slug = '{slug}' AND n.key = '{note}' ON CONFLICT DO NOTHING;")
# Sample reviews drawn in Figma 40 (placeholders — hidden in launch mode via product placeholder flag)
for i, author in enumerate(['Անուն Ա.', 'Անուն Բ.', 'Անուն Գ.'], 1):
    out.append(f"INSERT INTO reviews (product_id, rating, title, body, author_display, locale, status, is_placeholder) SELECT id, 5, 'Կարծիքի օրինակ', 'Գնահատականի ժամանակավոր տեքստ։', {lit(author)}, 'hy', 'approved', true FROM products WHERE slug = 'perfume-01' AND NOT EXISTS (SELECT 1 FROM reviews r WHERE r.product_id = products.id AND r.author_display = {lit(author)});")

path = os.path.join(os.path.dirname(__file__), '..', '002_figma_placeholders.sql')
open(path, 'w').write('\n'.join(out) + '\n')
print('wrote', os.path.normpath(path), len(out), 'statements')
