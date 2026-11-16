-- Product cards (Figma 12/13/40 "Product card content") show a short line under the name that is different from
-- the product-page subtitle ("ԿԱՐՃ ԵՆԹԱՎԵՐՆԱԳԻՐ") and from the long short_description. Stored per locale.
ALTER TABLE product_translations ADD COLUMN card_text TEXT;
