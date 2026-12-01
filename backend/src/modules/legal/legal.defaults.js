'use strict';
/**
 * Initial DRAFTS of the six legal policies (Armenian / Russian / English), created once per policy when an
 * administrator first opens Admin → Legal. They describe how this website actually works (order flow, payment
 * hand-off, booking confirmation, cookies, …). Every business decision that is not known from the system —
 * company details, refund deadlines, delivery area and times, retention periods, … — is a {{token}} filled from
 * Admin → Legal → Business details; a policy cannot be published while any of its tokens is empty.
 *
 * These drafts are NOT approved legal text: the business owner and a lawyer must review them before publishing.
 * Body format: paragraphs separated by a blank line; lines starting with "- " are list items; a token that expands
 * to a list ({{delivery.methods}}, {{payment.methods}}) must stand on its own line.
 */

const P = (title, summary, sections) => ({ title, summary, sections: sections.map(([t, body]) => ({ title: t, body })) });

const terms = {
  hy: P('Պայմաններ և դրույթներ',
    'Սույն պայմանները կարգավորում են {{company.brand}} կայքում օծանելիքի, նվեր քարտերի և հարակից ապրանքների գնումը, ինչպես նաև օծանելիքի լաբորատորիայի այցերի ամրագրումը։', [
      ['1. Վաճառողը', 'Կայքի շահագործող՝ {{company.legalName}}, ՀՎՀՀ՝ {{company.taxId}}, պետական գրանցման համար՝ {{company.registrationNumber}}, իրավաբանական հասցե՝ {{company.legalAddress}}։\n\nԳործունեության վայրը՝ {{company.address}}։\n\nՀաճախորդների սպասարկում՝ {{contact.phone}}, {{contact.email}} ({{contact.hours}})։'],
      ['2. Պայմանների ընդունումը', 'Պատվեր կամ ամրագրման հայտ ուղարկելով՝ հաճախորդը հաստատում է, որ ծանոթացել և համաձայն է սույն պայմաններին, ինչպես նաև պատվերի և ամրագրման էջերում հղված քաղաքականություններին՝ գաղտնիության, անձնական տվյալների մշակման, չեղարկման, վերադարձի և առաքման։\n\nԿիրառվում է պատվերի պահին գործող տարբերակը. ընդունված տարբերակը և ընդունման ժամանակը պահպանվում են։'],
      ['3. Ապրանքներ և ծառայություններ', 'Կայքում ներկայացված են օծանելիք և օծանելիքային այլ ապրանքներ, նվեր քարտեր, նվերի փաթեթավորում և օծանելիքի լաբորատորիայի այցեր։\n\nՅուրաքանչյուր ապրանքի էջում նշված են նկարագրությունը, հասանելի ծավալները և գինը։'],
      ['4. Գներ և արժույթ', 'Բոլոր գները ներկայացված են և վճարումը կատարվում է Հայաստանի Հանրապետության դրամով (AMD, ֏)։\n\nՊատվերը ձևակերպելուց առաջ ցուցադրվում է ընդհանուր գումարը, ներառյալ առաքման և ընտրված փաթեթավորման արժեքը։ Եթե պատվերի ձևակերպման ընթացքում գինը փոխվել է, թարմացված գումարը կրկին ցուցադրվում է հաստատման համար։\n\nԲանկային քարտով վճարելու համար լրացուցիչ վճար չի գանձվում։'],
      ['5. Պատվերի ձևակերպումը', 'Պատվերը ձևակերպելուց հետո հաճախորդը ստանում է պատվերի համար և հաստատում էլեկտրոնային փոստով։\n\nԱռցանց վճարվող պատվերը հաստատվում է միայն այն բանից հետո, երբ վճարային համակարգը հաստատում է վճարումը մեր սերվերին։ Առցանց վճարման համար տրվում է {{order.paymentWindow}}. եթե այդ ժամկետում վճարումը չի ավարտվում, պատվերն ինքնաշխատ չեղարկվում է։'],
      ['6. Վճարում', 'Հասանելի վճարման եղանակները՝\n{{payment.methods}}\n\nՔարտային վճարումը կատարվում է բանկի պաշտպանված վճարային էջում։ Քարտի տվյալները մուտքագրվում են միայն այնտեղ. մենք դրանք չենք ստանում և չենք պահպանում։ Քարտը թողարկած բանկը կարող է պահանջել 3-D Secure նույնականացում։\n\nՊատվերը համարվում է վճարված միայն վճարային համակարգի հաստատումից հետո։'],
      ['7. Առաքում, չեղարկում և վերադարձ', 'Առաքման պայմանները, պատվերի և ամրագրման չեղարկման կարգը, ինչպես նաև ապրանքի և գումարի վերադարձի կարգը սահմանված են համապատասխան քաղաքականություններում, որոնք սույն պայմանների անբաժանելի մասն են։'],
      ['8. Նվեր քարտեր', 'Նվեր քարտը վճարման հաստատումից հետո ուղարկվում է ստացողի էլեկտրոնային փոստին։\n\nՆվեր քարտի գործողության ժամկետը՝ {{giftcard.validity}}։'],
      ['9. Լաբորատորիայի այցեր', 'Ամրագրման հայտը համարվում է հաստատված, երբ լաբորատորիան այն հաստատում է էլեկտրոնային փոստով։ Մանրամասները ներկայացված են առաքման և ծառայությունների մատուցման, ինչպես նաև չեղարկման քաղաքականություններում։'],
      ['10. Բողոքներ և դիմումներ', 'Բողոքները և դիմումները կարող եք ուղարկել {{contact.email}} հասցեին կամ հայտնել {{contact.phone}} հեռախոսահամարով՝ նշելով պատվերի կամ ամրագրման համարը։ Պատասխանում ենք {{complaints.responseDays}} աշխատանքային օրվա ընթացքում։\n\nՍույն պայմանները չեն սահմանափակում «Սպառողների իրավունքների պաշտպանության մասին» ՀՀ օրենքով սպառողին վերապահված իրավունքները։'],
      ['11. Կիրառելի իրավունք', 'Սույն պայմանները կարգավորվում են Հայաստանի Հանրապետության օրենսդրությամբ։ Վեճերը լուծվում են բանակցությունների միջոցով, իսկ համաձայնության չհասնելու դեպքում՝ ՀՀ օրենսդրությամբ սահմանված կարգով։'],
      ['12. Փոփոխություններ', 'Պայմանների նոր տարբերակը հրապարակվում է այս էջում՝ ուժի մեջ մտնելու ամսաթվով։ Արդեն ձևակերպված պատվերների և ամրագրումների նկատմամբ կիրառվում է դրանց ձևակերպման պահին ընդունված տարբերակը։'],
    ]),
  ru: P('Условия и положения',
    'Настоящие условия регулируют покупку парфюмерии, подарочных карт и сопутствующих товаров, а также бронирование посещений парфюмерной лаборатории на сайте {{company.brand}}.', [
      ['1. Продавец', 'Оператор сайта: {{company.legalName}}, УНН {{company.taxId}}, номер государственной регистрации {{company.registrationNumber}}, юридический адрес: {{company.legalAddress}}.\n\nМесто осуществления деятельности: {{company.address}}.\n\nОбслуживание клиентов: {{contact.phone}}, {{contact.email}} ({{contact.hours}}).'],
      ['2. Принятие условий', 'Оформляя заказ или отправляя заявку на бронирование, клиент подтверждает, что ознакомился и согласен с настоящими условиями и с политиками, ссылки на которые приведены на страницах заказа и бронирования: политикой конфиденциальности, обработки персональных данных, отмены, возврата и доставки.\n\nПрименяется редакция, действующая на момент заказа; принятая редакция и время её принятия сохраняются.'],
      ['3. Товары и услуги', 'На сайте представлены парфюмерия и другие парфюмерные товары, подарочные карты, подарочная упаковка и посещения парфюмерной лаборатории.\n\nНа странице каждого товара указаны описание, доступные объёмы и цена.'],
      ['4. Цены и валюта', 'Все цены указаны, а оплата производится в армянских драмах (AMD, ֏).\n\nПеред оформлением заказа отображается итоговая сумма, включая стоимость доставки и выбранной упаковки. Если во время оформления цена изменилась, обновлённая сумма повторно показывается для подтверждения.\n\nЗа оплату банковской картой дополнительная плата не взимается.'],
      ['5. Оформление заказа', 'После оформления заказа клиент получает номер заказа и подтверждение по электронной почте.\n\nЗаказ с онлайн-оплатой подтверждается только после того, как платёжная система подтвердит платёж нашему серверу. На онлайн-оплату отводится {{order.paymentWindow}}; если за это время оплата не завершена, заказ автоматически отменяется.'],
      ['6. Оплата', 'Доступные способы оплаты:\n{{payment.methods}}\n\nОплата картой производится на защищённой платёжной странице банка. Данные карты вводятся только там; мы их не получаем и не храним. Банк-эмитент может запросить подтверждение 3-D Secure.\n\nЗаказ считается оплаченным только после подтверждения платёжной системы.'],
      ['7. Доставка, отмена и возврат', 'Условия доставки, порядок отмены заказов и бронирований, а также порядок возврата товара и денежных средств установлены в соответствующих политиках, которые являются неотъемлемой частью настоящих условий.'],
      ['8. Подарочные карты', 'Подарочная карта отправляется на адрес электронной почты получателя после подтверждения оплаты.\n\nСрок действия подарочной карты: {{giftcard.validity}}.'],
      ['9. Посещения лаборатории', 'Заявка на бронирование считается подтверждённой, когда лаборатория подтверждает её по электронной почте. Подробности приведены в политике доставки и оказания услуг и в политике отмены.'],
      ['10. Жалобы и обращения', 'Жалобы и обращения можно направить на адрес {{contact.email}} или сообщить по телефону {{contact.phone}}, указав номер заказа или бронирования. Мы отвечаем в течение {{complaints.responseDays}} рабочих дней.\n\nНастоящие условия не ограничивают права потребителя, предусмотренные Законом РА «О защите прав потребителей».'],
      ['11. Применимое право', 'Настоящие условия регулируются законодательством Республики Армения. Споры разрешаются путём переговоров, а при недостижении согласия — в порядке, установленном законодательством РА.'],
      ['12. Изменения', 'Новая редакция условий публикуется на этой странице с указанием даты вступления в силу. К уже оформленным заказам и бронированиям применяется редакция, принятая при их оформлении.'],
    ]),
  en: P('Terms and Conditions',
    'These terms govern the purchase of perfumes, gift cards and related products and the booking of perfume laboratory visits on the {{company.brand}} website.', [
      ['1. The seller', 'The website is operated by {{company.legalName}} (taxpayer identification number {{company.taxId}}, state registration number {{company.registrationNumber}}), legal address: {{company.legalAddress}}.\n\nPlace of business: {{company.address}}.\n\nCustomer service: {{contact.phone}}, {{contact.email}} ({{contact.hours}}).'],
      ['2. Acceptance of the terms', 'By placing an order or sending a booking request, the customer confirms that they have read and accept these terms and the policies linked from the order and booking pages: privacy, personal data processing, cancellation, returns and delivery.\n\nThe version in force at the time of the order applies; the accepted version and the time of acceptance are recorded.'],
      ['3. Products and services', 'The website offers perfumes and other perfumery products, gift cards, gift wrapping and visits to the perfume laboratory.\n\nEach product page shows the description, the available volumes and the price.'],
      ['4. Prices and currency', 'All prices are shown and charged in Armenian drams (AMD, ֏).\n\nThe total, including delivery and any gift wrapping selected, is shown before the order is placed. If a price changes while the order is being placed, the updated total is shown again for confirmation.\n\nNo additional fee is charged for paying by bank card.'],
      ['5. Placing an order', 'After placing an order the customer receives an order number and a confirmation by e-mail.\n\nAn order paid online is confirmed only after the payment provider confirms the payment to our server. If online payment is not completed within {{order.paymentWindow}}, the order is cancelled automatically.'],
      ['6. Payment', 'Available payment methods:\n{{payment.methods}}\n\nCard payments are made on the bank\'s secure payment page. Card details are entered only there; we never receive or store them. The card issuer may require 3-D Secure authentication.\n\nAn order is considered paid only after the payment provider confirms the payment.'],
      ['7. Delivery, cancellation and returns', 'Delivery conditions, the cancellation of orders and bookings, and the return of goods and money are set out in the corresponding policies, which form an integral part of these terms.'],
      ['8. Gift cards', 'A gift card is sent to the recipient\'s e-mail address after the payment is confirmed.\n\nGift card validity: {{giftcard.validity}}.'],
      ['9. Laboratory visits', 'A booking request is confirmed when the laboratory confirms it by e-mail. Details are set out in the Delivery and Service Provision Policy and the Cancellation Policy.'],
      ['10. Complaints and requests', 'Complaints and requests can be sent to {{contact.email}} or made by phone at {{contact.phone}}, quoting the order or booking number. We reply within {{complaints.responseDays}} working days.\n\nThese terms do not limit the rights granted to consumers by the Law of the Republic of Armenia on Consumer Rights Protection.'],
      ['11. Governing law', 'These terms are governed by the laws of the Republic of Armenia. Disputes are settled by negotiation and, failing agreement, in the manner established by the legislation of the Republic of Armenia.'],
      ['12. Changes', 'A new version of these terms is published on this page with its effective date. Orders and bookings already placed remain subject to the version accepted when they were placed.'],
    ]),
};

const privacy = {
  hy: P('Գաղտնիության քաղաքականություն',
    'Ինչպես են հավաքվում, օգտագործվում և պաշտպանվում {{company.brand}} կայքի այցելուների և հաճախորդների տեղեկությունները։', [
      ['1. Ով ենք մենք', 'Անձնական տվյալներ մշակող՝ {{company.legalName}}, իրավաբանական հասցե՝ {{company.legalAddress}}։ Գաղտնիության հարցերով կարող եք դիմել {{contact.email}} հասցեով։'],
      ['2. Ինչ տվյալներ ենք հավաքում', '- կոնտակտային տվյալներ՝ անուն, ազգանուն, հեռախոսահամար, էլեկտրոնային փոստ (պատվեր, ամրագրում, հաշիվ)\n- առաքման հասցե\n- պատվերների, ամրագրումների և նվեր քարտերի պատմություն, նվեր քարտ ստացողի անունը, էլեկտրոնային փոստը և ուղերձը\n- հաշվի տվյալներ. գաղտնաբառը պահվում է միայն միակողմանի գաղտնագրված (hash) տեսքով\n- վճարման տեղեկություններ՝ գումար, կարգավիճակ և վճարային համակարգի գործարքի համար։ Քարտի համարը, CVV/CVC կոդը և Idram-ի մուտքի տվյալները մենք չենք ստանում և չենք պահպանում\n- տեխնիկական տվյալներ՝ IP հասցե և դիտարկչի տվյալներ, որոնք գրանցվում են անվտանգության և քաղաքականությունների ընդունումը հավաստելու նպատակով'],
      ['3. Նպատակները', '- պատվերների, առաքման և ամրագրումների կատարում\n- վճարումների ընդունում և ստուգում\n- պատվերների և ամրագրումների վերաբերյալ ծանուցումներ\n- հաճախորդների սպասարկում և բողոքների քննարկում\n- օրենքով և բանկի կանոններով սահմանված պարտականությունների կատարում (օրինակ՝ գործարքների մասին տեղեկությունների պահպանում)\n- անվտանգություն և խարդախության կանխում\n\nԳովազդային նամակներ ուղարկվում են միայն այն հաճախորդներին, ովքեր դրան համաձայնել են իրենց հաշվի կարգավորումներում։ Մենք չենք վաճառում անձնական տվյալներ։'],
      ['4. Cookie ֆայլեր և դիտարկչի հիշողություն', 'Կայքն օգտագործում է միայն անհրաժեշտ cookie ֆայլեր՝ հաշիվ մուտք գործելու, զամբյուղը պահելու (մինչև 30 օր) և անվտանգության համար, ինչպես նաև դիտարկչի հիշողություն՝ ընտրված լեզուն հիշելու համար։ Գովազդային կամ վերլուծական cookie ֆայլեր չեն օգտագործվում։'],
      ['5. Տվյալների փոխանցում', 'Տվյալները փոխանցվում են միայն այնքանով, որքանով անհրաժեշտ է ծառայությունը մատուցելու համար՝\n- վճարային համակարգերին (սպասարկող բանկ, քարտային համակարգեր, Idram)՝ վճարումը կատարելու համար\n- առաքումն իրականացնող անձանց՝ պատվերն առաքելու համար\n- էլեկտրոնային փոստի ծառայություն մատուցողին՝ ծանուցումներ ուղարկելու համար\n- պետական մարմիններին՝ օրենքով սահմանված դեպքերում'],
      ['6. Պահպանման ժամկետը', '{{privacy.retention}}'],
      ['7. Անվտանգություն', 'Կայքը հասանելի է միայն HTTPS պաշտպանված կապով։ Տվյալներին հասանելիություն ունեն միայն լիազորված աշխատակիցները, գաղտնաբառերը պահվում են hash տեսքով, իսկ վճարային համակարգերի մուտքի տվյալները՝ գաղտնագրված։'],
      ['8. Ձեր իրավունքները', 'Դուք իրավունք ունեք ստանալու տեղեկություններ ձեր տվյալների մասին, պահանջելու դրանց ուղղում կամ ոչնչացում, ինչպես նաև հետ կանչելու ձեր համաձայնությունը՝ դիմելով {{contact.email}} հասցեով։ Հաշիվը կարող եք ջնջել նաև հաշվի կարգավորումներում։\n\nՄանրամասները ներկայացված են անձնական տվյալների մշակման քաղաքականությունում։ Դուք կարող եք դիմել նաև ՀՀ անձնական տվյալների պաշտպանության գործակալություն։'],
      ['9. Փոփոխություններ', 'Քաղաքականության նոր տարբերակը հրապարակվում է այս էջում՝ ուժի մեջ մտնելու ամսաթվով։'],
    ]),
  ru: P('Политика конфиденциальности',
    'Как {{company.brand}} собирает, использует и защищает информацию посетителей сайта и клиентов.', [
      ['1. Кто мы', 'Обработчик персональных данных: {{company.legalName}}, юридический адрес: {{company.legalAddress}}. По вопросам конфиденциальности обращайтесь по адресу {{contact.email}}.'],
      ['2. Какие данные мы собираем', '- контактные данные: имя, фамилия, номер телефона, электронная почта (заказ, бронирование, учётная запись)\n- адрес доставки\n- история заказов, бронирований и подарочных карт; имя, электронная почта получателя подарочной карты и сообщение\n- данные учётной записи; пароль хранится только в виде необратимого хеша\n- сведения об оплате: сумма, статус и номер транзакции платёжной системы. Номер карты, код CVV/CVC и данные для входа в Idram мы не получаем и не храним\n- технические данные: IP-адрес и данные браузера, которые фиксируются в целях безопасности и для подтверждения принятия политик'],
      ['3. Цели', '- выполнение заказов, доставки и бронирований\n- приём и проверка платежей\n- уведомления о заказах и бронированиях\n- обслуживание клиентов и рассмотрение жалоб\n- исполнение обязанностей, установленных законом и правилами банка (например, хранение сведений о транзакциях)\n- безопасность и предотвращение мошенничества\n\nРекламные рассылки направляются только клиентам, давшим на это согласие в настройках учётной записи. Мы не продаём персональные данные.'],
      ['4. Файлы cookie и хранилище браузера', 'Сайт использует только необходимые файлы cookie — для входа в учётную запись, сохранения корзины (до 30 дней) и безопасности, а также хранилище браузера для запоминания выбранного языка. Рекламные и аналитические cookie не используются.'],
      ['5. Передача данных', 'Данные передаются только в объёме, необходимом для оказания услуги:\n- платёжным системам (банк-эквайер, карточные платёжные системы, Idram) — для проведения оплаты\n- лицам, осуществляющим доставку, — для доставки заказа\n- поставщику услуг электронной почты — для отправки уведомлений\n- государственным органам — в случаях, предусмотренных законом'],
      ['6. Срок хранения', '{{privacy.retention}}'],
      ['7. Безопасность', 'Сайт доступен только по защищённому соединению HTTPS. Доступ к данным имеют только уполномоченные сотрудники, пароли хранятся в виде хеша, а учётные данные платёжных систем — в зашифрованном виде.'],
      ['8. Ваши права', 'Вы вправе получить сведения о своих данных, потребовать их исправления или уничтожения, а также отозвать своё согласие, обратившись по адресу {{contact.email}}. Учётную запись можно удалить и в её настройках.\n\nПодробности приведены в политике обработки персональных данных. Вы также можете обратиться в Агентство по защите персональных данных РА.'],
      ['9. Изменения', 'Новая редакция политики публикуется на этой странице с указанием даты вступления в силу.'],
    ]),
  en: P('Privacy Policy',
    'How {{company.brand}} collects, uses and protects the information of website visitors and customers.', [
      ['1. Who we are', 'Personal data is processed by {{company.legalName}}, legal address: {{company.legalAddress}}. For privacy questions, contact {{contact.email}}.'],
      ['2. What we collect', '- contact details: first name, last name, phone number, e-mail address (orders, bookings, account)\n- delivery address\n- order, booking and gift card history; the name, e-mail address and message for a gift card recipient\n- account data; passwords are stored only as a one-way hash\n- payment information: amount, status and the payment provider\'s transaction reference. We never receive or store card numbers, CVV/CVC codes or Idram sign-in details\n- technical data: IP address and browser details, recorded for security and as evidence that policies were accepted'],
      ['3. Purposes', '- fulfilling orders, deliveries and bookings\n- accepting and verifying payments\n- notifications about orders and bookings\n- customer service and handling complaints\n- obligations under the law and the bank\'s rules (for example, keeping transaction records)\n- security and fraud prevention\n\nPromotional e-mails are sent only to customers who opted in in their account settings. We do not sell personal data.'],
      ['4. Cookies and browser storage', 'The website uses only necessary cookies — for signing in, keeping the shopping bag (up to 30 days) and security — and browser storage to remember the chosen language. No advertising or analytics cookies are used.'],
      ['5. Sharing', 'Data is shared only as far as needed to provide the service:\n- with payment providers (the acquiring bank, card payment systems, Idram) to process payments\n- with the persons carrying out delivery, to deliver orders\n- with the e-mail service provider, to send notifications\n- with public authorities where required by law'],
      ['6. Retention', '{{privacy.retention}}'],
      ['7. Security', 'The website is available only over a secure HTTPS connection. Only authorised staff can access the data; passwords are stored as hashes and payment provider credentials are encrypted.'],
      ['8. Your rights', 'You may request information about your data, its correction or destruction, and withdraw your consent by writing to {{contact.email}}. You can also delete your account in the account settings.\n\nDetails are given in the Personal Data Processing Policy. You may also contact the Personal Data Protection Agency of the Republic of Armenia.'],
      ['9. Changes', 'A new version of this policy is published on this page with its effective date.'],
    ]),
};

const personalData = {
  hy: P('Անձնական տվյալների մշակման քաղաքականություն',
    'Սույն քաղաքականությունն ընդունված է «Անձնական տվյալների պաշտպանության մասին» ՀՀ օրենքին համապատասխան և սահմանում է կայքի միջոցով ստացված անձնական տվյալների մշակման կարգը։', [
      ['1. Ընդհանուր դրույթներ', 'Անձնական տվյալներ մշակող՝ {{company.legalName}}, ՀՎՀՀ՝ {{company.taxId}}, իրավաբանական հասցե՝ {{company.legalAddress}}։'],
      ['2. Մշակման սկզբունքները', 'Տվյալները մշակվում են օրինականության, համաչափության, հավաստիության և սուբյեկտի նվազագույն ներգրավման սկզբունքներով՝ միայն այն ծավալով, որն անհրաժեշտ է նախապես սահմանված նպատակների համար։'],
      ['3. Տվյալների սուբյեկտները և տվյալների կատեգորիաները', 'Սուբյեկտներն են՝ գնորդները, նվեր քարտ ստացողները, լաբորատորիայի այցելուները և կայքում հաշիվ ունեցող անձինք։\n\nՄշակվում են՝ անունը, ազգանունը, հեռախոսահամարը, էլեկտրոնային փոստը, առաքման հասցեն, պատվերների և ամրագրումների տվյալները, վճարման կարգավիճակը և տեխնիկական տվյալները (IP հասցե, դիտարկիչ)։ Հատուկ կատեգորիայի անձնական տվյալներ չեն մշակվում։'],
      ['4. Մշակման իրավական հիմքերը', '- սուբյեկտի համաձայնությունը, որը տրվում է պատվեր, ամրագրում կամ գրանցում կատարելիս\n- սուբյեկտի հետ պայմանագրի կատարումը\n- օրենքով սահմանված պարտականությունների կատարումը'],
      ['5. Մշակման գործողությունները', 'Տվյալները հավաքվում, գրանցվում, պահպանվում, օգտագործվում, փոխանցվում են սույն քաղաքականությամբ նախատեսված անձանց և ոչնչացվում են։ Մշակումն իրականացվում է ավտոմատացված միջոցներով։ Միայն ավտոմատացված մշակման հիման վրա սուբյեկտի համար իրավական հետևանքներ առաջացնող որոշումներ չեն կայացվում։'],
      ['6. Տվյալների փոխանցումը երրորդ անձանց', 'Տվյալները կարող են փոխանցվել վճարային համակարգերին (սպասարկող բանկ, քարտային համակարգեր, Idram), առաքումն իրականացնող անձանց, էլեկտրոնային փոստի ծառայություն մատուցողին և օրենքով սահմանված դեպքերում՝ պետական մարմիններին։'],
      ['7. Պահպանումը և ոչնչացումը', '{{privacy.retention}}\n\nՆպատակին հասնելուց կամ համաձայնությունը հետ կանչելուց հետո տվյալները ոչնչացվում են, եթե օրենքով դրանց պահպանում չի պահանջվում։'],
      ['8. Սուբյեկտի իրավունքները', 'Սուբյեկտն իրավունք ունի՝\n- ստանալու տեղեկություններ իր տվյալների և դրանց մշակման մասին\n- ծանոթանալու իր տվյալներին\n- պահանջելու տվյալների ուղղում, արգելափակում կամ ոչնչացում\n- հետ կանչելու իր համաձայնությունը\n- բողոքարկելու մշակողի գործողությունները ՀՀ անձնական տվյալների պաշտպանության գործակալությունում կամ դատական կարգով'],
      ['9. Դիմումներ', 'Դիմումները ներկայացվում են {{contact.email}} էլեկտրոնային հասցեով կամ գրավոր՝ {{company.legalAddress}} հասցեով։ Դիմումներին պատասխանում ենք ՀՀ օրենսդրությամբ սահմանված ժամկետներում։'],
      ['10. Անվտանգության միջոցներ', 'Տվյալները փոխանցվում են միայն HTTPS պաշտպանված կապով, հասանելի են միայն լիազորված աշխատակիցներին, գաղտնաբառերը պահվում են hash տեսքով։ Քարտային տվյալները մուտքագրվում են միայն բանկի վճարային էջում և մեզ չեն փոխանցվում։'],
    ]),
  ru: P('Политика обработки персональных данных',
    'Настоящая политика принята в соответствии с Законом РА «О защите персональных данных» и определяет порядок обработки персональных данных, полученных через сайт.', [
      ['1. Общие положения', 'Обработчик персональных данных: {{company.legalName}}, УНН {{company.taxId}}, юридический адрес: {{company.legalAddress}}.'],
      ['2. Принципы обработки', 'Данные обрабатываются на принципах законности, соразмерности, достоверности и минимального вовлечения субъекта — только в объёме, необходимом для заранее определённых целей.'],
      ['3. Субъекты и категории данных', 'Субъектами являются покупатели, получатели подарочных карт, посетители лаборатории и лица, имеющие учётную запись на сайте.\n\nОбрабатываются: имя, фамилия, номер телефона, электронная почта, адрес доставки, данные заказов и бронирований, статус оплаты и технические данные (IP-адрес, браузер). Персональные данные особой категории не обрабатываются.'],
      ['4. Правовые основания', '- согласие субъекта, предоставляемое при оформлении заказа, бронирования или регистрации\n- исполнение договора с субъектом\n- исполнение обязанностей, установленных законом'],
      ['5. Действия с данными', 'Данные собираются, записываются, хранятся, используются, передаются лицам, предусмотренным настоящей политикой, и уничтожаются. Обработка осуществляется автоматизированными средствами. Решения, порождающие юридические последствия для субъекта, исключительно на основе автоматизированной обработки не принимаются.'],
      ['6. Передача третьим лицам', 'Данные могут передаваться платёжным системам (банк-эквайер, карточные платёжные системы, Idram), лицам, осуществляющим доставку, поставщику услуг электронной почты и, в предусмотренных законом случаях, государственным органам.'],
      ['7. Хранение и уничтожение', '{{privacy.retention}}\n\nПосле достижения цели или отзыва согласия данные уничтожаются, если их хранение не требуется по закону.'],
      ['8. Права субъекта', 'Субъект вправе:\n- получать сведения о своих данных и их обработке\n- знакомиться со своими данными\n- требовать исправления, блокирования или уничтожения данных\n- отозвать своё согласие\n- обжаловать действия обработчика в Агентстве по защите персональных данных РА или в судебном порядке'],
      ['9. Обращения', 'Обращения направляются на адрес электронной почты {{contact.email}} или в письменной форме по адресу {{company.legalAddress}}. Мы отвечаем на обращения в сроки, установленные законодательством РА.'],
      ['10. Меры безопасности', 'Данные передаются только по защищённому соединению HTTPS и доступны только уполномоченным сотрудникам; пароли хранятся в виде хеша. Данные карты вводятся только на платёжной странице банка и нам не передаются.'],
    ]),
  en: P('Personal Data Processing Policy',
    'This policy is adopted in accordance with the Law of the Republic of Armenia on Protection of Personal Data and sets out how personal data received through the website is processed.', [
      ['1. General provisions', 'The processor of personal data is {{company.legalName}} (taxpayer identification number {{company.taxId}}), legal address: {{company.legalAddress}}.'],
      ['2. Principles', 'Data is processed in line with the principles of lawfulness, proportionality, accuracy and minimal involvement of the data subject — only to the extent needed for purposes defined in advance.'],
      ['3. Data subjects and categories of data', 'Data subjects are buyers, gift card recipients, laboratory visitors and people with an account on the website.\n\nThe data processed is: first and last name, phone number, e-mail address, delivery address, order and booking details, payment status and technical data (IP address, browser). No special categories of personal data are processed.'],
      ['4. Legal grounds', '- the data subject\'s consent, given when placing an order or booking or registering\n- performance of a contract with the data subject\n- compliance with obligations established by law'],
      ['5. Processing operations', 'Data is collected, recorded, stored, used, transferred to the persons named in this policy and destroyed. Processing is carried out by automated means. No decisions with legal effects for the data subject are taken solely on the basis of automated processing.'],
      ['6. Transfer to third parties', 'Data may be transferred to payment providers (the acquiring bank, card payment systems, Idram), to the persons carrying out delivery, to the e-mail service provider and, where required by law, to public authorities.'],
      ['7. Storage and destruction', '{{privacy.retention}}\n\nOnce the purpose is achieved or consent is withdrawn, the data is destroyed unless the law requires it to be kept.'],
      ['8. Rights of the data subject', 'The data subject has the right to:\n- receive information about their data and its processing\n- access their data\n- request correction, blocking or destruction of the data\n- withdraw their consent\n- appeal the processor\'s actions to the Personal Data Protection Agency of the Republic of Armenia or to the courts'],
      ['9. Requests', 'Requests can be sent by e-mail to {{contact.email}} or in writing to {{company.legalAddress}}. We reply within the time limits established by the legislation of the Republic of Armenia.'],
      ['10. Security measures', 'Data is transmitted only over a secure HTTPS connection and is accessible only to authorised staff; passwords are stored as hashes. Card details are entered only on the bank\'s payment page and are never passed to us.'],
    ]),
};

const cancellation = {
  hy: P('Չեղարկման քաղաքականություն',
    'Պատվերների և լաբորատորիայի այցերի ամրագրումների չեղարկման կարգը։', [
      ['1. Պատվերի չեղարկումը հաճախորդի կողմից', '{{order.cancellation}}\n\nՉեղարկման համար դիմեք {{contact.phone}} հեռախոսահամարով կամ {{contact.email}} հասցեով՝ նշելով պատվերի համարը։'],
      ['2. Չվճարված առցանց պատվերներ', 'Առցանց վճարման համար տրվում է {{order.paymentWindow}}. եթե այդ ժամկետում վճարումը չի ավարտվում և չի հաստատվում, պատվերն ինքնաշխատ չեղարկվում է, իսկ ամրագրված ապրանքներն ազատվում են։ Այդ դեպքում գումար չի գանձվում։\n\nԵթե վճարումը չեղարկվել է բանկի էջում, հաճախորդը կարող է կրկին փորձել վճարել, քանի դեռ ապրանքների ամրագրումը գործում է։'],
      ['3. Չեղարկումը վաճառողի կողմից', 'Եթե պատվերը հնարավոր չէ կատարել (օրինակ՝ ապրանքն այլևս հասանելի չէ), մենք կապվում ենք հաճախորդի հետ, չեղարկում ենք պատվերը կամ դրա համապատասխան մասը և վերադարձնում վճարված գումարը՝ վերադարձի քաղաքականությանը համապատասխան։'],
      ['4. Գումարի վերադարձը չեղարկումից հետո', 'Վճարված գումարը վերադարձվում է վճարման նույն եղանակով։ Քարտով կատարված վճարումները վերադարձվում են նույն քարտին՝ սպասարկող բանկի միջոցով։ Վերադարձը նախաձեռնում ենք {{refund.processingDays}} աշխատանքային օրվա ընթացքում. գումարը հաշվին մուտքագրելու ժամկետը կախված է քարտը թողարկած բանկից։'],
      ['5. Ամրագրման չեղարկումը այցելուի կողմից', 'Լաբորատորիայի այցի ամրագրումը կարող եք չեղարկել առցանց՝ հաստատման նամակի հղումով կամ անձնական հաշվում, այցից առնվազն {{booking.cancellationWindow}} առաջ։ Ավելի ուշ չեղարկելու համար զանգահարեք {{contact.phone}} հեռախոսահամարով։'],
      ['6. Ամրագրման չեղարկումը լաբորատորիայի կողմից', 'Եթե լաբորատորիան չի կարող ընդունել այցելուին նշված ժամին, ամրագրումը չեղարկվում է, և այցելուն տեղեկացվում է էլեկտրոնային փոստով։'],
    ]),
  ru: P('Политика отмены',
    'Порядок отмены заказов и бронирований посещения лаборатории.', [
      ['1. Отмена заказа клиентом', '{{order.cancellation}}\n\nДля отмены свяжитесь с нами по телефону {{contact.phone}} или по адресу {{contact.email}}, указав номер заказа.'],
      ['2. Неоплаченные онлайн-заказы', 'На онлайн-оплату отводится {{order.paymentWindow}}; если за это время оплата не завершена и не подтверждена, заказ автоматически отменяется, а зарезервированные товары освобождаются. В этом случае деньги не списываются.\n\nЕсли оплата была отменена на странице банка, клиент может повторить оплату, пока действует резерв товаров.'],
      ['3. Отмена продавцом', 'Если заказ невозможно выполнить (например, товар больше недоступен), мы связываемся с клиентом, отменяем заказ или соответствующую его часть и возвращаем уплаченную сумму в соответствии с политикой возврата.'],
      ['4. Возврат денег после отмены', 'Уплаченная сумма возвращается тем же способом оплаты. Платежи картой возвращаются на ту же карту через банк-эквайер. Мы инициируем возврат в течение {{refund.processingDays}} рабочих дней; срок зачисления зависит от банка, выпустившего карту.'],
      ['5. Отмена бронирования посетителем', 'Бронирование посещения лаборатории можно отменить онлайн — по ссылке в письме-подтверждении или в личном кабинете — не позднее чем за {{booking.cancellationWindow}} до визита. Для более поздней отмены позвоните по телефону {{contact.phone}}.'],
      ['6. Отмена бронирования лабораторией', 'Если лаборатория не может принять посетителя в указанное время, бронирование отменяется, и посетитель получает уведомление по электронной почте.'],
    ]),
  en: P('Cancellation Policy',
    'How orders and laboratory visit bookings are cancelled.', [
      ['1. Cancellation of an order by the customer', '{{order.cancellation}}\n\nTo cancel, contact us by phone at {{contact.phone}} or at {{contact.email}}, quoting the order number.'],
      ['2. Unpaid online orders', 'If online payment is not completed and confirmed within {{order.paymentWindow}}, the order is cancelled automatically and the reserved items are released. No money is charged in that case.\n\nIf the payment was cancelled on the bank\'s page, the customer can try to pay again while the items are still reserved.'],
      ['3. Cancellation by the seller', 'If an order cannot be fulfilled (for example, a product is no longer available), we contact the customer, cancel the order or the affected part of it and refund the amount paid in accordance with the Refund and Return Policy.'],
      ['4. Refunds after cancellation', 'The amount paid is refunded by the same payment method. Card payments are refunded to the same card through the acquiring bank. We initiate the refund within {{refund.processingDays}} working days; the time until the money appears depends on the bank that issued the card.'],
      ['5. Cancellation of a booking by the visitor', 'A laboratory visit booking can be cancelled online — using the link in the confirmation e-mail or in your account — no later than {{booking.cancellationWindow}} before the visit. To cancel later, call us at {{contact.phone}}.'],
      ['6. Cancellation of a booking by the laboratory', 'If the laboratory cannot receive the visitor at the booked time, the booking is cancelled and the visitor is notified by e-mail.'],
    ]),
};

const returns = {
  hy: P('Ապրանքի վերադարձի և գումարի վերադարձի քաղաքականություն',
    'Ապրանքների վերադարձի և վճարված գումարների վերադարձի պայմանները։', [
      ['1. Սպառողի իրավունքները', 'Սույն քաղաքականությունը չի սահմանափակում «Սպառողների իրավունքների պաշտպանության մասին» ՀՀ օրենքով և ՀՀ քաղաքացիական օրենսգրքով սպառողին վերապահված իրավունքները։'],
      ['2. Պատշաճ որակի ապրանքի վերադարձը', '{{returns.conditions}}\n\nՎերադարձի հայտը ներկայացվում է ապրանքը ստանալուց հետո {{returns.periodDays}} օրացուցային օրվա ընթացքում։'],
      ['3. Թերի կամ սխալ ապրանք', 'Եթե ստացել եք թերի, վնասված կամ ոչ ձեր պատվիրած ապրանքը, կապվեք մեզ հետ՝ նշելով պատվերի համարը և, հնարավորության դեպքում, կցելով լուսանկարներ։ Ապրանքը կփոխարինվի, կամ գումարը կվերադարձվի օրենքով սահմանված կարգով։'],
      ['4. Ինչպես ներկայացնել հայտը', 'Գրեք {{contact.email}} հասցեին կամ զանգահարեք {{contact.phone}} հեռախոսահամարով՝ նշելով պատվերի համարը։ Մենք կհաստատենք հայտը և կտրամադրենք վերադարձի հրահանգները։ Ապրանքները վերադարձվում են {{company.address}} հասցեով։'],
      ['5. Գումարի վերադարձը', 'Գումարը վերադարձվում է վճարման նույն եղանակով՝\n- քարտով վճարումները՝ նույն քարտին, միայն սպասարկող բանկի միջոցով (կանխիկ կամ այլ քարտի վերադարձ չի կատարվում)\n- Idram-ով վճարումները՝ Idram-ի միջոցով\n- առաքման պահին կանխիկ վճարումները՝ {{refund.codMethod}}\n\nՎերադարձը նախաձեռնում ենք հայտը հաստատելուց հետո {{refund.processingDays}} աշխատանքային օրվա ընթացքում։ Գումարը քարտային հաշվին մուտքագրելու ժամկետը կախված է քարտը թողարկած բանկից։'],
    ]),
  ru: P('Политика возврата товара и денежных средств',
    'Условия возврата товаров и уплаченных денежных средств.', [
      ['1. Права потребителя', 'Настоящая политика не ограничивает права потребителя, предусмотренные Законом РА «О защите прав потребителей» и Гражданским кодексом РА.'],
      ['2. Возврат товара надлежащего качества', '{{returns.conditions}}\n\nЗаявка на возврат подаётся в течение {{returns.periodDays}} календарных дней после получения товара.'],
      ['3. Бракованный или неверный товар', 'Если вы получили бракованный, повреждённый или не тот товар, свяжитесь с нами, указав номер заказа и по возможности приложив фотографии. Товар будет заменён или деньги будут возвращены в порядке, установленном законом.'],
      ['4. Как подать заявку', 'Напишите на адрес {{contact.email}} или позвоните по телефону {{contact.phone}}, указав номер заказа. Мы подтвердим заявку и сообщим порядок возврата. Товары возвращаются по адресу: {{company.address}}.'],
      ['5. Возврат денег', 'Деньги возвращаются тем же способом оплаты:\n- платежи картой — на ту же карту, только через банк-эквайер (возврат наличными или на другую карту не производится)\n- платежи через Idram — через Idram\n- оплата наличными при получении — {{refund.codMethod}}\n\nМы инициируем возврат в течение {{refund.processingDays}} рабочих дней после подтверждения заявки. Срок зачисления на карточный счёт зависит от банка, выпустившего карту.'],
    ]),
  en: P('Refund and Return Policy',
    'Conditions for returning goods and refunding money paid.', [
      ['1. Consumer rights', 'This policy does not limit the rights granted to consumers by the Law of the Republic of Armenia on Consumer Rights Protection and the Civil Code of the Republic of Armenia.'],
      ['2. Returning goods of proper quality', '{{returns.conditions}}\n\nA return request must be made within {{returns.periodDays}} calendar days of receiving the goods.'],
      ['3. Defective or incorrect items', 'If you received a defective, damaged or wrong item, contact us quoting the order number and, if possible, attaching photographs. The item will be replaced or the money refunded in the manner established by law.'],
      ['4. How to request a return', 'Write to {{contact.email}} or call {{contact.phone}}, quoting the order number. We will confirm the request and send the return instructions. Goods are returned to: {{company.address}}.'],
      ['5. Refunds', 'Money is refunded by the same payment method:\n- card payments — to the same card, only through the acquiring bank (no refunds in cash or to another card)\n- Idram payments — through Idram\n- cash on delivery — {{refund.codMethod}}\n\nWe initiate the refund within {{refund.processingDays}} working days after the request is approved. The time until the money reaches the card account depends on the bank that issued the card.'],
    ]),
};

const delivery = {
  hy: P('Առաքման և ծառայությունների մատուցման քաղաքականություն',
    'Պատվերների առաքման և օծանելիքի լաբորատորիայի ծառայությունների մատուցման պայմանները։', [
      ['1. Առաքման տարածքը', '{{delivery.area}}'],
      ['2. Առաքման եղանակները և արժեքը', '{{delivery.methods}}\n\nԱռաքման արժեքը ցուցադրվում է պատվերի էջում՝ վճարումից առաջ։'],
      ['3. Առաքման ժամկետները', '{{delivery.timeframe}}'],
      ['4. Պատվերի ընթացքը', 'Պատվերն անցնում է հետևյալ փուլերը՝ ընդունված, պատրաստվում է, ճանապարհին, առաքված։ Կարգավիճակի փոփոխությունների մասին տեղեկացնում ենք էլեկտրոնային փոստով, իսկ գրանցված հաճախորդները կարող են հետևել պատվերին իրենց հաշվում։'],
      ['5. Մեկ պատվեր՝ մեկ հասցե', 'Յուրաքանչյուր պատվեր առաքվում է պատվերը ձևակերպելիս նշված մեկ հասցեով։ Տարբեր հասցեներով առաքելու համար ձևակերպեք առանձին պատվերներ։'],
      ['6. Ինքնաառաքում', 'Ինքնաառաքման դեպքում պատվերը կարող եք վերցնել {{company.address}} հասցեից՝ {{contact.hours}}, պատվերի հաստատումից հետո։'],
      ['7. Նվեր քարտեր', 'Նվեր քարտերը ֆիզիկապես չեն առաքվում. դրանք ուղարկվում են ստացողի էլեկտրոնային փոստին վճարման հաստատումից հետո։'],
      ['8. Լաբորատորիայի այց', 'Այցը ամրագրվում է կայքում։ Հայտը մնում է «սպասման մեջ» կարգավիճակում, մինչև լաբորատորիան այն հաստատի էլեկտրոնային փոստով։\n\n- տևողությունը՝ {{booking.duration}}\n- մասնակիցների առավելագույն քանակը մեկ ամրագրման համար՝ {{booking.maxParticipants}}\n- վայրը՝ {{company.address}}\n- արժեքը՝ {{booking.price}}\n- վճարումը՝ {{booking.payment}}'],
      ['9. Կապ', 'Առաքման կամ այցի վերաբերյալ հարցերով դիմեք {{contact.phone}} հեռախոսահամարով կամ {{contact.email}} հասցեով։'],
    ]),
  ru: P('Политика доставки и оказания услуг',
    'Условия доставки заказов и оказания услуг парфюмерной лаборатории.', [
      ['1. Зона доставки', '{{delivery.area}}'],
      ['2. Способы и стоимость доставки', '{{delivery.methods}}\n\nСтоимость доставки отображается на странице заказа до оплаты.'],
      ['3. Сроки доставки', '{{delivery.timeframe}}'],
      ['4. Ход выполнения заказа', 'Заказ проходит этапы: принят, готовится, в пути, доставлен. Об изменениях статуса мы сообщаем по электронной почте; зарегистрированные клиенты могут следить за заказом в личном кабинете.'],
      ['5. Один заказ — один адрес', 'Каждый заказ доставляется по одному адресу, указанному при оформлении. Для доставки по разным адресам оформите отдельные заказы.'],
      ['6. Самовывоз', 'При самовывозе заказ можно забрать по адресу: {{company.address}} — {{contact.hours}}, после подтверждения заказа.'],
      ['7. Подарочные карты', 'Подарочные карты физически не доставляются: они отправляются на электронную почту получателя после подтверждения оплаты.'],
      ['8. Посещение лаборатории', 'Посещение бронируется на сайте. Заявка остаётся в статусе «ожидает подтверждения», пока лаборатория не подтвердит её по электронной почте.\n\n- продолжительность: {{booking.duration}}\n- максимальное число участников в одном бронировании: {{booking.maxParticipants}}\n- место: {{company.address}}\n- стоимость: {{booking.price}}\n- оплата: {{booking.payment}}'],
      ['9. Контакты', 'По вопросам доставки или посещения обращайтесь по телефону {{contact.phone}} или по адресу {{contact.email}}.'],
    ]),
  en: P('Delivery and Service Provision Policy',
    'Conditions for delivering orders and providing the perfume laboratory services.', [
      ['1. Delivery area', '{{delivery.area}}'],
      ['2. Delivery methods and prices', '{{delivery.methods}}\n\nThe delivery cost is shown on the checkout page before payment.'],
      ['3. Delivery times', '{{delivery.timeframe}}'],
      ['4. Order progress', 'An order goes through these stages: received, being prepared, on the way, delivered. We notify status changes by e-mail; registered customers can follow the order in their account.'],
      ['5. One order, one address', 'Each order is delivered to the single address given at checkout. To deliver to several addresses, place separate orders.'],
      ['6. Pickup', 'With pickup, the order can be collected at {{company.address}} — {{contact.hours}}, after the order is confirmed.'],
      ['7. Gift cards', 'Gift cards are not delivered physically: they are sent to the recipient\'s e-mail address after the payment is confirmed.'],
      ['8. Laboratory visit', 'Visits are booked on the website. A request stays "pending" until the laboratory confirms it by e-mail.\n\n- duration: {{booking.duration}}\n- maximum number of participants per booking: {{booking.maxParticipants}}\n- place: {{company.address}}\n- price: {{booking.price}}\n- payment: {{booking.payment}}'],
      ['9. Contact', 'For questions about delivery or a visit, call {{contact.phone}} or write to {{contact.email}}.'],
    ]),
};

module.exports = { terms, privacy, 'personal-data': personalData, cancellation, returns, delivery };
