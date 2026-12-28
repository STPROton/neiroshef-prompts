/* ==========================================================================
   НейроШеф · Конструктор Промптов 2.0 (7 визуальных слоёв · RU / Pro EN)
   100 000+ сочетаний · Анти-пластик · Reference Mode · Мои промпты & История
   ========================================================================== */

(() => {
  "use strict";

  const STORAGE_SAVED = "ns_studio2_saved_v1";
  const STORAGE_HISTORY = "ns_studio2_history_v1";
  const MAX_HISTORY = 50;

  const ANTI_PLASTIC = {
    ru: "Снято как живой случайный кадр на камеру смартфона или плёночную мыльницу: естественная текстура кожи с порами и мелкими деталями, натуральный свет, лёгкое естественное зерно, реальные складки одежды и живое окружение. Строго без ИИ-глянца, без кукольной кожи и студийного пластика.",
    en: "Candid unposed photograph shot on a handheld smartphone or 90s point-and-shoot camera, raw documentary realism, natural skin texture with visible pores, authentic ambient lighting, subtle film/ISO grain, lived-in environment details. Strictly zero AI gloss, zero airbrushed plastic skin, no synthetic studio sheen.",
  };

  const REFERENCE_LOCK = {
    ru: "ВАЖНО (по прикреплённому фото): загрузите исходное фото через «+». Сохрани лицо, черты, форму глаз, нос, причёску (или окрас питомца / форму и этикетку товара) с загруженного фото 1 в 1 без искажений и замены внешности.",
    en: "IMPORTANT (using attached photo): upload your reference photo via '+'. Preserve the exact face, facial features, eyes, hairstyle (or pet markings / product shape and label) from the uploaded photo 1:1 without morphing.",
  };

  const HERO_CHIPS = [
    { id: "self", special: true, label: "📸 Я по моему фото", ru: "человек с прикреплённого фото (я по моему фото)", en: "the exact person from the uploaded reference photo", autoRef: true },
    { id: "pet", special: true, label: "🐾 Мой питомец по фото", ru: "мой питомец с прикреплённого фото", en: "my pet from the uploaded reference photo", autoRef: true },
    { id: "prod", special: true, label: "🛍️ Мой товар (WB/Ozon)", ru: "мой товар с прикреплённого фото (сохранить форму и этикетку 1 в 1)", en: "my product from the uploaded reference photo preserving shape and label 1:1", autoRef: true },
    { id: "gosling", label: "Райан Гослинг", ru: "Райан Гослинг в потёртой повседневной куртке", en: "Ryan Gosling in a worn casual jacket" },
    { id: "keanu", label: "Киану Ривз", ru: "Киану Ривз в длинном тёмном пальто", en: "Keanu Reeves in a long dark wool coat" },
    { id: "scarlett", label: "Скарлетт Йоханссон", ru: "Скарлетт Йоханссон в уютном вязаном свитере", en: "Scarlett Johansson in a cozy knit sweater" },
    { id: "jenna", label: "Дженна Ортега", ru: "Дженна Ортега с чёрными косичками и серьёзным взглядом", en: "Jenna Ortega with black braids and a deadpan gaze" },
    { id: "emma_m", label: "Эмма Майерс", ru: "Эмма Майерс со светлым каре и тёплой улыбкой", en: "Emma Myers with a blonde bob and warm smile" },
    { id: "elle", label: "Эль Фаннинг", ru: "Эль Фаннинг в винтажном пальто", en: "Elle Fanning in a vintage coat" },
    { id: "anya", label: "Аня Тейлор-Джой", ru: "Аня Тейлор-Джой в стильном свитере", en: "Anya Taylor-Joy in a vintage knit sweater" },
    { id: "dicaprio", label: "Леонардо Ди Каприо", ru: "Леонардо Ди Каприо в классическом смокинге с бабочкой", en: "Leonardo DiCaprio in a crisp black tuxedo and bow tie" },
    { id: "margot", label: "Марго Робби", ru: "Марго Робби в ярком повседневном образе", en: "Margot Robbie in a casual streetwear outfit" },
    { id: "cruise", label: "Том Круз", ru: "Том Круз в кожаной куртке", en: "Tom Cruise in a worn leather jacket" },
    { id: "pitt", label: "Брэд Питт", ru: "Брэд Питт в ретро-куртке 90-х", en: "Brad Pitt in a 1990s vintage jacket" },
    { id: "cillian", label: "Киллиан Мерфи", ru: "Киллиан Мерфи в тёмном пальто и кепке", en: "Cillian Murphy in a dark wool coat and flat cap" },
    { id: "depp", label: "Джонни Депп", ru: "Джонни Депп во фланелевой рубашке и винтажных очках", en: "Johnny Depp in a flannel shirt and vintage glasses" },
    { id: "bale", label: "Кристиан Бэйл", ru: "Кристиан Бэйл в строгом костюме", en: "Christian Bale in a tailored business suit" },
    { id: "jackman", label: "Хью Джекман", ru: "Хью Джекман в клетчатой рубашке и джинсах", en: "Hugh Jackman in a plaid shirt and jeans" },
    { id: "corgi", label: "Серьёзный корги", ru: "очаровательный вельш-корги с очень серьёзным видом", en: "an adorable Pembroke Welsh Corgi with a deadpan serious expression" },
    { id: "ginger_cat", label: "Пухлый рыжий кот", ru: "пухлый рыжий кот в уютном свитере", en: "a chubby fluffy ginger tabby cat wearing a vintage knit sweater" },
  ];

  const LOCATION_GROUPS = {
    postsoviet: {
      label: "Постсоветский быт",
      items: [
        { id: "carpet_room", label: "Хрущёвка с ковром", ru: "в уютной гостиной хрущёвки 90-х с бордовым узорчатым ковром на стене и сервантом с хрусталём", en: "inside a 1990s post-Soviet living room with an ornate burgundy carpet on the wall and a crystal cabinet" },
        { id: "kitchen90", label: "Кухня 90-х в дождь", ru: "на маленькой советской кухне 90-х у деревянного окна с каплями дождя и серыми панельками в сумерках", en: "inside a tiny 1990s post-Soviet kitchen beside a rain-streaked wooden window overlooking gray twilight panel blocks" },
        { id: "winter_vaz", label: "Зимний двор с ВАЗ", ru: "в заснеженном дворе серых пятиэтажек рядом со старыми бежевыми «Жигулями» и бабушками на лавочке", en: "in a slushy winter Soviet five-story apartment courtyard beside a dusty beige vintage Lada Zhiguli while babushkas watch from a bench" },
        { id: "yard_chess", label: "Шахматы во дворе", ru: "за потёртым деревянным столом в солнечном советском дворе с ретро-«Москвичом» и сохнущим на верёвке бельём", en: "at a worn wooden table in a sunlit post-Soviet courtyard with a vintage Moskvich sedan and bedsheets drying on a clothesline" },
        { id: "entrance", label: "Обшарпанный подъезд", ru: "у входа в старый подъезд хрущёвки с облупившейся зелёной штукатуркой и старым домофоном", en: "outside a weathered post-Soviet apartment entrance with flaking green plaster and an old metal intercom" },
        { id: "autumn_balcony", label: "Осенний балкон", ru: "на узком балконе хрущёвки на фоне осенней улицы с жёлтыми деревьями и тёплой кухни за спиной", en: "on a narrow Soviet apartment balcony overlooking golden autumn trees with a glowing warm kitchen behind" },
        { id: "platzkart", label: "Плацкартный вагон", ru: "у окна в старом российском поезде-плацкарте со стаканами чая в металлических подстаканниках и курицей в фольге", en: "inside a vintage Russian sleeper train carriage at sunset with tea glasses in metal holders and roast chicken in foil" },
        { id: "garage", label: "Гаражный кооператив", ru: "в тесном кирпичном гараже советского кооператива среди инструментов, банок гвоздей и старых календарей", en: "inside a cluttered brick garage in an old garage cooperative packed with tools and vintage calendars" },
        { id: "market90", label: "Зимний рынок 90-х", ru: "на снежном открытом вещевом рынке 90-х между синими контейнерами и прилавками с меховыми ушанками", en: "at a snowy 1990s Russian open-air market lined with blue shipping containers and fur hat stalls" },
        { id: "shop24", label: "Касса магазина 24ч", ru: "в очереди на кассе круглосуточного супермаркета у дома с жёлтыми ценниками и красной корзинкой", en: "in the checkout line of a fluorescent-lit 24-hour neighborhood Russian grocery store holding a red shopping basket" },
      ],
    },
    impossible: {
      label: "Невозможные сцены",
      items: [
        { id: "tsunami", label: "Гигантское цунами", ru: "на мокрой тропической набережной с пальмами прямо перед колоссальной 30-метровой стеной океанского цунами", en: "on a rain-soaked tropical palm promenade right in front of a colossal 30-meter churning turquoise ocean tsunami wall" },
        { id: "carpet_fly", label: "Ковёр-самолёт над деревней", ru: "в полёте на настоящем узорчатом ковре-самолёте на высоте 10 метров над туманной весенней русской деревней", en: "flying 10 meters in the air on a real frayed Soviet wool magic carpet over a misty spring Russian village" },
        { id: "inception", label: "Улица Inception", ru: "на заснеженном перекрёстке спального района, где вся улица из серых панелек сгибается вертикально на 90° в небо", en: "on a snowy Soviet residential intersection where the entire street of gray panel blocks bends 90 degrees vertically into the sky like Inception" },
        { id: "rover", label: "На роботе-доставщике", ru: "верхом на шестиколёсном роботе-доставщике, пробирающемся по заснеженной улице зимнего города", en: "riding perched on top of a six-wheeled autonomous delivery robot trudging through deep snow on a winter city street" },
        { id: "horse_room", label: "Лошадь в квартире", ru: "посреди маленькой советской гостиной с диваном и ковром, где прямо рядом стоит огромная настоящая лошадь", en: "inside a cramped post-Soviet living room with a patterned rug where a full-sized real black horse stands casually beside the sofa" },
        { id: "tightrope", label: "Канат между панелек", ru: "босиком на толстом мокром стальном канате, натянутом высоко между крышами двух 9-этажных панелек под дождём", en: "walking barefoot across a thick wet steel cable stretched high between the rooftops of two 9-story Soviet panel blocks in the rain" },
        { id: "jet_cockpit", label: "Кабина самолёта + ковёр", ru: "в поцарапанной стеклянной кабине реактивного самолёта над облаками, а за стеклом пролетает ковёр-самолёт", en: "inside a sun-flared aerobatic jet cockpit above the clouds while a flying magic carpet cruises right outside the canopy" },
        { id: "truck_pool", label: "Бассейн в грузовике", ru: "в кузове ржавого оранжевого самосвала, до краёв наполненного водой как бассейн на летней даче с баней", en: "splashing inside a rusty orange dump-truck bed filled with water as a makeshift pool in a sunny Russian dacha backyard" },
        { id: "monster_moskvich", label: "«Москвич»-монстр-трак", ru: "за рулём бирюзового «Москвича-412» на гигантских грязных тракторных колёсах посреди пустой парковки", en: "driving a turquoise vintage Soviet Moskvich-412 converted into a towering monster truck with giant mud-caked tractor tires in a parking lot" },
        { id: "whale_fog", label: "Кит между панелек", ru: "на балконе 7-го этажа туманным утром, пока прямо между серыми панельками в воздухе плывёт гигантский синий кит", en: "on a 7th-floor balcony in thick morning fog as a colossal real blue whale glides silently between gray Soviet panel blocks" },
      ],
    },
    studio: {
      label: "Кино / Студия / WB",
      items: [
        { id: "lake_como", label: "Яхта на озере Комо", ru: "на деревянной палубе винтажной яхты на озере Комо на фоне гор Италии на закате", en: "on the wooden deck of a vintage sailboat on Lake Como with misty Italian mountains at sunset" },
        { id: "paris_rain", label: "Париж после дождя", ru: "на мокром после дождя парижском бульваре в мягком золотом свете", en: "on a rain-slicked Parisian boulevard in warm golden hour light" },
        { id: "wb_stone", label: "Подиум WB / Ozon", ru: "на влажном натуральном камне травертине с чистой верхней зоной под инфографику маркетплейса", en: "on a wet natural travertine stone podium with clean upper negative space for marketplace infographic" },
        { id: "scandi_room", label: "Сканди-интерьер", ru: "в светлой современной скандинавской гостиной с дубовым полом, бежевым диваном и утренним солнцем", en: "in a bright modern Scandinavian living room with light oak floors, boucle sofa, and morning sunlight" },
        { id: "neon_tokyo", label: "Ночной неон Токио", ru: "в дождливом неоновом переулке ночного Токио с яркими отражениями в лужах", en: "in a rain-slicked neon Tokyo alley at night with vibrant reflections in puddles" },
        { id: "dark_auto", label: "Люкс автостудия", ru: "в минималистичной тёмной люкс-автостудии с мягкими потолочными LED-панелями", en: "inside a sleek dark minimalist luxury automotive photo studio with soft overhead LED light panels" },
      ],
    },
  };

  const ACTION_CHIPS = [
    { id: "pelmeni", label: "Ест пельмени со сметаной", ru: "аппетитно ест дымящиеся домашние пельмени со сметаной и чёрным хлебом", en: "casually eating a steaming bowl of homemade pelmeni dumplings with sour cream" },
    { id: "chess", label: "Двигает шахматного коня", ru: "сосредоточенно переставляет деревянного шахматного коня на складной доске", en: "intently moving a wooden chess knight across a folding chessboard" },
    { id: "peace_selfie", label: "Селфи со знаком мира V", ru: "невозмутимо делает селфи на вытянутую руку и показывает знак мира «V» прямо в объектив", en: "casually taking an arm's-length selfie flashing a peace sign straight into the camera" },
    { id: "push_car", label: "Толкает застрявшую машину", ru: "изо всех сил толкает застрявший старый седан в слякоти с брызгами грязи", en: "straining to push a stuck vintage sedan out of slushy snow with realistic mud splatters" },
    { id: "tea_laugh", label: "Смеётся за чаем/вином", ru: "искренне смеётся и разговаривает за потёртым столом с бокалом и чашкой чая", en: "laughing warmly in candid conversation across a worn table with drinks" },
    { id: "accordion", label: "Играет на баяне", ru: "с серьёзным лицом вдохновенно играет на старом советском баяне", en: "earnestly playing a vintage Russian accordion with deadpan concentration" },
    { id: "shawarma", label: "Ест горячую шаурму", ru: "с удовольствием откусывает огромную горячую шаурму в бумажной обёртке", en: "happily biting into a huge hot shawarma wrap in paper foil" },
    { id: "cat_pet", label: "Гладит пушистого кота", ru: "бережно держит на руках и гладит огромного пушистого кота", en: "casually holding and petting a huge fluffy cat" },
    { id: "walkman", label: "Слушает кассетный Walkman", ru: "слушает музыку в ретро-наушниках от кассетного плеера Sony Walkman", en: "listening to music through retro headphones plugged into a vintage Sony Walkman" },
    { id: "shashlik", label: "Машет картонкой над мангалом", ru: "сосредоточенно обмахивает куском картонки дымящийся мангал с шашлыками", en: "seriously fanning glowing charcoal in a metal shashlik grill with a piece of cardboard" },
    { id: "marshmallows", label: "Жарит зефирки на огне", ru: "невозмутимо поджаривает зефирку на шпажке над ярким языком пламени", en: "calmly roasting a marshmallow on a skewer over bright roaring flames" },
    { id: "coffee_walk", label: "Идёт с кофе в руках", ru: "уверенно шагает в кадре со стаканчиком кофе и живым взглядом", en: "strolling naturally holding a takeaway coffee cup" },
    { id: "product_hero", label: "Крупная коммерческая подача", ru: "представлен в выигрышном ракурсе три четверти с идеальной резкостью текстуры", en: "presented in a crisp 3/4 commercial hero angle with razor-sharp texture detail" },
  ];

  const STYLE_CHIPS = [
    { id: "phone_candid", label: "📱 Живой кадр на смартфон", ru: "живой случайный репортажный кадр на смартфон 26mm", en: "raw candid 26mm handheld smartphone snapshot" },
    { id: "flash_90s", label: "⚡ Мыльница 90-х со вспышкой", ru: "фотография на плёночную мыльницу 1990-х с жёсткой прямой вспышкой в лоб и зерном Kodak Gold", en: "1990s 35mm point-and-shoot film photograph with harsh direct on-camera flash and Kodak Gold grain" },
    { id: "kodak35", label: "🎞️ Плёнка Kodak Portra 35mm", ru: "атмосферная аналоговая фотография на плёнку Kodak Portra 400 (35mm)", en: "authentic 35mm Kodak Portra 400 analog film photograph" },
    { id: "imax", label: "🎬 Кадр IMAX-кино", ru: "масштабный кинематографичный кадр IMAX 70mm с богатым объёмом и глубиной", en: "epic 70mm IMAX cinema still with rich volumetric depth" },
    { id: "pixar", label: "🧸 3D-мультик Pixar / Disney", ru: "высокобюджетная 3D-анимация уровня полнометражного мультфильма Pixar / Disney", en: "feature-film 3D Pixar and Disney animation frame with tactile fur and fabrics" },
    { id: "ghibli", label: "🍃 Акварель студии Ghibli", ru: "тёплая рисованная 2D-акварель в стиле классического аниме студии Ghibli", en: "warm hand-painted Studio Ghibli 2D watercolor anime film scene" },
    { id: "clay", label: "🎨 Пластилин стоп-моушн", ru: "уютная ручная пластилиновая стоп-моушн анимация с деликатными отпечатками лепки", en: "charming handmade plasticine stop-motion claymation scene with subtle sculptor fingerprints" },
    { id: "commercial", label: "🛍️ Коммерческая студия", ru: "дорогая коммерческая студийная съёмка с кристальными гранями и чистым фоном", en: "luxury commercial studio photography with crisp edges and clean backdrop" },
  ];

  const LIGHT_CHIPS = [
    { id: "overcast_winter", label: "☁️ Пасмурный зимний свет", ru: "плоский холодный рассеянный свет пасмурного зимнего дня", en: "flat cool diffused overcast winter daylight" },
    { id: "direct_flash", label: "⚡ Прямая ночная вспышка", ru: "жёсткая прямая вспышка камеры, глубокие ночные тени и живые блики", en: "harsh direct on-camera flash with deep night shadow falloff" },
    { id: "kitchen_bulb", label: "💡 Тёплая лампа в сумерках", ru: "тёплый тусклый свет домашней лампы на контрасте с синими сумерками за окном", en: "dim warm tungsten ceiling bulb contrasting with cool blue twilight outside" },
    { id: "golden_hour", label: "🌅 Золотой час заката", ru: "мягкие контровые лучи золотого часа, тёплое объёмное боке 85mm", en: "warm backlit golden hour sunbeams, creamy 85mm bokeh" },
    { id: "neon_rain", label: "🌧️ Неон под дождём", ru: "бирюзово-пурпурные огни ночного неона и отражения на мокром асфальте", en: "vibrant teal and magenta neon light reflecting off rain-slicked asphalt" },
    { id: "fluorescent", label: "🏪 Лампы магазина/метро", ru: "слегка зеленоватый свет люминесцентных ламп супермаркета/метро", en: "authentic slightly greenish overhead fluorescent shop/subway lighting" },
    { id: "softbox", label: "✨ Мягкий студийный свет", ru: "выверенный мягкий свет студийного софтбокса и аккуратная контактная тень", en: "refined soft studio softbox lighting with gentle contact shadow" },
    { id: "gopro", label: "🎥 Сверхширокий 16mm GoPro", ru: "динамичный сверхширокий угол 16mm экшен-камеры с ярким естественным солнцем", en: "dynamic ultra-wide 16mm action-camera perspective in crisp daylight" },
  ];

  const MOOD_CHIPS = [
    { id: "deadpan", label: "😐 Невозмутимость в хаосе", ru: "абсолютно спокойное невозмутимое выражение лица, будто происходящее — обычная рутина", en: "completely calm deadpan expression as if the absurd chaos is totally normal" },
    { id: "warm_laugh", label: "😂 Искренний живой смех", ru: "искренний заразительный смех, живые эмоции в моменте без позирования", en: "genuine candid laughter and warm unposed joy" },
    { id: "shock", label: "😱 Шок и восторг", ru: "комично широко раскрытые от шока и недоумения глаза", en: "comically wide-eyed shock and sheer disbelief" },
    { id: "nostalgia", label: "🍂 Тёплая ностальгия", ru: "уютная щемящая ностальгия по 90-м и тихое домашнее тепло", en: "warm heartfelt 1990s nostalgia and quiet everyday intimacy" },
    { id: "epic", label: "🔥 Эпичный кино-драйв", ru: "захватывающий масштаб, энергия и динамика большого кино", en: "thrilling big-screen momentum, scale, and cinematic energy" },
    { id: "luxury", label: "💎 Тихая роскошь", ru: "сдержанная благородная уверенность и дорогая эстетика Old Money", en: "understated noble confidence and quiet luxury aesthetic" },
  ];

  const ASPECT_CHIPS = ["4:3", "3:4", "9:16", "16:9", "1:1"];

  const MODEL_CHIPS = [
    { id: "nano-banana-2", label: "Nano Banana 2/3", copyId: "nano-banana-2", noteRu: "Формат {asp}.", noteEn: "Aspect ratio {asp}." },
    { id: "seedream-5.5", label: "Seedream 5.5", copyId: "seedream-5.5", noteRu: "Максимальная естественность кожи и света, формат {asp}.", noteEn: "Natural skin tones and rich lighting, aspect ratio {asp}." },
    { id: "gpt-image-2.6-flare", label: "GPT Image 2.6", copyId: "gpt-image-2.6-flare", noteRu: "Точное следование каждой детали композиции, без лишнего текста, формат {asp}.", noteEn: "Strict adherence to every compositional detail, zero garbled text, aspect ratio {asp}." },
    { id: "video", label: "Veo / Kling (Video)", copyId: "Раздел Video (Veo / Kling)", noteRu: "Плавное кинематографичное движение камеры 24fps, реалистичная физика и естественный звук окружения, 6 секунд, формат {asp}.", noteEn: "Smooth 24fps cinematic camera motion, realistic physics and immersive ambient audio, 6 seconds, aspect ratio {asp}." },
  ];

  const TEXT_MODEL_CHIPS = [
    { id: "gemini-4-hydrogen-high", label: "Gemini 4 Hydrogen", copyId: "gemini-4-hydrogen-high" },
    { id: "claude-sonnet-5-6", label: "Claude Sonnet 5.6", copyId: "claude-sonnet-5-6" },
    { id: "gpt-6-luna-max", label: "GPT-6 Luna Max", copyId: "gpt-6-luna-max" },
    { id: "deepseek-v4.1-flash-max", label: "DeepSeek v4.1", copyId: "deepseek-v4.1-flash-max" },
    { id: "agent", label: "Режим Agent / Max", copyId: "Agent" },
  ];

  // Text / Business / Code mode quick templates
  const TEXT_LAYERS = {
    role: [
      { id: "mp", label: "Топ-маркетолог WB / Ozon", ru: "топ-маркетолог маркетплейсов WB, Ozon и Авито", en: "senior e-commerce strategist" },
      { id: "copy", label: "Сильный копирайтер", ru: "сильный коммерческий копирайтер и шеф-редактор", en: "senior conversion copywriter and editor" },
      { id: "agent", label: "ИИ-Агент (Agent / Max)", ru: "автономный старший ИИ-агент и бизнес-аналитик (пошаговая проверка гипотез)", en: "autonomous senior AI analyst agent" },
      { id: "dev", label: "Senior-программист", ru: "Senior-разработчик (Python / JS / Telegram-боты / сайты)", en: "senior full-stack software engineer" },
      { id: "sales", label: "Эксперт по продажам", ru: "практик экологичных продаж и сложных переговоров", en: "consultative B2B/B2C sales strategist" },
      { id: "tutor", label: "Личный репетитор", ru: "внимательный персональный репетитор и методолог", en: "expert personal tutor" },
    ],
    task: [
      { id: "seo", label: "SEO-карточка + 7 слайдов", ru: "напиши продающее SEO-описание без переспама и тексты для 7 слайдов инфографики", en: "write high-converting SEO product copy and 7 infographic slide callouts" },
      { id: "tg", label: "Вирусный пост Telegram", ru: "напиши цепляющий пост для Telegram с сильной первой строкой и обсуждением в комментариях", en: "write a viral Telegram post with a scroll-stopping hook and discussion prompt" },
      { id: "reels", label: "Сценарий Reels на 35 сек", ru: "составь пошаговый сценарий Reels на 35 секунд (Секунда | Кадр | Озвучка | Хук)", en: "write a 35-second high-retention Reels script table" },
      { id: "audit", label: "Аудит конкурентов", ru: "проведи глубокий конкурентный аудит с таблицей отличий, рисками и 5 быстрыми точками роста", en: "conduct a deep competitor audit with gap table and 5 quick wins" },
      { id: "code", label: "Рабочий код под ключ", ru: "напиши чистый полный рабочий код без заглушек с комментариями и командами запуска", en: "write complete production-ready code with comments and run instructions" },
      { id: "reply", label: "Ответ на сложное возражение", ru: "дай 3 варианта живого ответа (мягкий, уверенный, с переводом в выгоду) без давления", en: "provide 3 natural objection-handling responses without pressure" },
    ],
    format: [
      { id: "human", label: "Живой русский без воды", ru: "пиши живым человеческим языком, без канцелярита и ИИ-штампов, короткими абзацами", en: "write crisply, naturally, zero fluff or AI cliches" },
      { id: "table", label: "Наглядная таблица + вывод", ru: "оформи ответ в виде структурированной таблицы и 3 конкретных выводов в конце", en: "format as a clean comparison table with 3 actionable takeaways" },
      { id: "steps", label: "Пошаговый чек-лист 1-2-3", ru: "разбей решение на конкретные шаги 1-2-3, которые можно применить прямо сегодня", en: "break into an immediate step-by-step checklist" },
      { id: "3var", label: "3 варианта на выбор", ru: "предложи сразу 3 разных подхода (осторожный, оптимальный, смелый) и укажи лучший", en: "give 3 distinct options and recommend the strongest" },
    ],
  };

  const bState = {
    mode: "hollywood", // hollywood | retouch | video | cartoon | text
    lang: "ru",        // ru | en
    antiPlastic: true,
    referenceMode: false,
    locTab: "postsoviet",
    // Selected chip IDs
    heroId: "gosling",
    heroCustom: "",
    locId: "kitchen90",
    locCustom: "",
    actionId: "tea_laugh",
    actionCustom: "",
    styleId: "phone_candid",
    lightId: "kitchen_bulb",
    moodId: "nostalgia",
    aspect: "4:3",
    modelId: "nano-banana-2",
    // Text mode fields
    textRoleId: "mp",
    textTaskId: "seo",
    textFormatId: "human",
    textModelId: "gemini-4-hydrogen-high",
    textTopic: "",
    // Custom remix override (when imported from Catalog/Lightbox)
    remixBase: "",
    // Vault sub-tab
    vaultTab: "saved",
    saved: [],
    history: [],
  };

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  function esc(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function loadStorage(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveStorage(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch {}
  }

  function findById(list, id) {
    return list.find((x) => x.id === id) || list[0];
  }

  function findLocation(id) {
    for (const grp of Object.values(LOCATION_GROUPS)) {
      const hit = grp.items.find((x) => x.id === id);
      if (hit) return hit;
    }
    return LOCATION_GROUPS.postsoviet.items[0];
  }

  function formatTime(ts) {
    try {
      const d = new Date(ts);
      return d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
    } catch {
      return "";
    }
  }

  function highlightBrackets(text) {
    return esc(text).replace(/\[([^\[\]]{2,280})\]/g, '<span class="ph-highlight">[$1]</span>');
  }

  // ==================== BUILD LIVE PROMPT TEXT ====================
  function assemblePrompt() {
    const lang = bState.lang;

    if (bState.mode === "text") {
      const role = findById(TEXT_LAYERS.role, bState.textRoleId);
      const task = findById(TEXT_LAYERS.task, bState.textTaskId);
      const fmt = findById(TEXT_LAYERS.format, bState.textFormatId);
      const topic = bState.textTopic.trim() || (lang === "ru" ? "[укажите ваш продукт, тему или контекст]" : "[describe your product, topic, or context]");
      if (lang === "en") {
        return `Act as a ${role.en}. Task: ${task.en}.\nContext / input: ${topic}.\nOutput style: ${fmt.en}.`;
      }
      return `Ты — ${role.ru}. Задача: ${task.ru}.\nМои вводные: ${topic}.\nТребования к подаче: ${fmt.ru}.`;
    }

    // If remixed from an existing prompt in Catalog/Lightbox
    if (bState.remixBase) {
      let out = bState.remixBase;
      const model = findById(MODEL_CHIPS, bState.modelId);
      if (bState.referenceMode && !/Reference Mode|прикрепите/i.test(out)) {
        out += "\n\n" + REFERENCE_LOCK[lang];
      }
      if (bState.antiPlastic && !/Анти-пластик|без ИИ-глянца|zero AI gloss/i.test(out)) {
        out += " " + ANTI_PLASTIC[lang];
      }
      if (!new RegExp(`\\b${bState.aspect}\\b`).test(out)) {
        out += lang === "en" ? ` Aspect ratio ${bState.aspect}.` : ` Формат ${bState.aspect}.`;
      }
      if (bState.mode === "video" || model.id === "video") {
        out += " " + (lang === "en" ? model.noteEn : model.noteRu).replace("{asp}", bState.aspect);
      }
      return out.trim();
    }

    const heroObj = findById(HERO_CHIPS, bState.heroId);
    const locObj = findLocation(bState.locId);
    const actObj = findById(ACTION_CHIPS, bState.actionId);
    const styleObj = findById(STYLE_CHIPS, bState.styleId);
    const lightObj = findById(LIGHT_CHIPS, bState.lightId);
    const moodObj = findById(MOOD_CHIPS, bState.moodId);
    const modelObj = findById(MODEL_CHIPS, bState.modelId);

    const hero = bState.heroCustom.trim() || heroObj[lang];
    const loc = bState.locCustom.trim() || locObj[lang];
    const act = bState.actionCustom.trim() || actObj[lang];
    const style = styleObj[lang];
    const light = lightObj[lang];
    const mood = moodObj[lang];
    const modelNote = (lang === "en" ? modelObj.noteEn : modelObj.noteRu).replace("{asp}", bState.aspect);

    const parts = [];
    if (bState.mode === "retouch") {
      if (lang === "en") {
        parts.push(`Edit the attached reference photo featuring ${hero}: place or transform into scene ${loc}, ${act}.`);
      } else {
        parts.push(`Отредактируй прикреплённое фото (${hero}): перенеси в сцену ${loc}, где герой ${act}.`);
      }
    } else if (bState.mode === "video") {
      if (lang === "en") {
        parts.push(`Cinematic AI video scene (${style}): ${hero} ${loc}, ${act}. Mood: ${mood}. Lighting & camera: ${light}.`);
      } else {
        parts.push(`Видео-сцена (${style}): ${hero} ${loc}, ${act}. Настроение: ${mood}. Свет и оптика: ${light}.`);
      }
    } else if (bState.mode === "cartoon") {
      if (lang === "en") {
        parts.push(`Animated character scene (${style}): ${hero} ${loc}, ${act}. Expression & mood: ${mood}. Lighting: ${light}. Zero text.`);
      } else {
        parts.push(`Кадр ИИ-мультика (${style}): ${hero} ${loc}, ${act}. Эмоция и настроение: ${mood}. Освещение: ${light}. Без текста.`);
      }
    } else {
      if (lang === "en") {
        parts.push(`${style[0].toUpperCase() + style.slice(1)}: ${hero} ${loc}, ${act}. Mood: ${mood}. Lighting & optics: ${light}.`);
      } else {
        parts.push(`${style[0].toUpperCase() + style.slice(1)}: ${hero} ${loc}, ${act}. Настроение: ${mood}. Свет и камера: ${light}.`);
      }
    }

    if (bState.referenceMode || bState.mode === "retouch") {
      parts.push(REFERENCE_LOCK[lang]);
    }
    if (bState.antiPlastic && bState.mode !== "cartoon") {
      parts.push(ANTI_PLASTIC[lang]);
    }
    parts.push(modelNote);

    return parts.join(" ").replace(/\s+/g, " ").trim();
  }

  // ==================== RENDER LAYERS ====================
  function renderLayers() {
    const mount = $("#builderLayersMount");
    if (!mount) return;

    const swBar = $("#proSwitchesBar");
    if (swBar) swBar.hidden = bState.mode === "text";

    const swAnti = $("#swAntiPlastic");
    const swRef = $("#swReference");
    if (swAnti) swAnti.checked = bState.antiPlastic;
    if (swRef) swRef.checked = bState.referenceMode;

    if (bState.mode === "text") {
      mount.innerHTML = `
        <div class="layer-card">
          <div class="layer-head"><span class="layer-title"><span class="layer-num">1</span> Роль эксперта / модели</span></div>
          <div class="layer-chips">${TEXT_LAYERS.role.map((r) => `<button type="button" class="layer-chip ${bState.textRoleId === r.id ? "active" : ""}" data-bpick="textRoleId" data-bval="${r.id}">${esc(r.label)}</button>`).join("")}</div>
        </div>
        <div class="layer-card">
          <div class="layer-head"><span class="layer-title"><span class="layer-num">2</span> Конкретная задача</span></div>
          <div class="layer-chips">${TEXT_LAYERS.task.map((t) => `<button type="button" class="layer-chip ${bState.textTaskId === t.id ? "active" : ""}" data-bpick="textTaskId" data-bval="${t.id}">${esc(t.label)}</button>`).join("")}</div>
        </div>
        <div class="layer-card">
          <div class="layer-head"><span class="layer-title"><span class="layer-num">3</span> Ваши вводные / тема / товар</span></div>
          <input type="text" class="layer-input" id="bTextTopicInp" value="${esc(bState.textTopic)}" placeholder="Например: женский пуховик на WB за 7900 ₽, аудитория 25–40 лет..." />
        </div>
        <div class="layer-card">
          <div class="layer-head"><span class="layer-title"><span class="layer-num">4</span> Стиль и формат вывода</span></div>
          <div class="layer-chips">${TEXT_LAYERS.format.map((f) => `<button type="button" class="layer-chip ${bState.textFormatId === f.id ? "active" : ""}" data-bpick="textFormatId" data-bval="${f.id}">${esc(f.label)}</button>`).join("")}</div>
        </div>
        <div class="layer-card">
          <div class="layer-head"><span class="layer-title"><span class="layer-num">5</span> Нейросеть (клик по бейджу справа копирует ID)</span></div>
          <div class="layer-chips" style="margin-bottom:0">${TEXT_MODEL_CHIPS.map((m) => `<button type="button" class="layer-chip ${bState.textModelId === m.id ? "active" : ""}" data-bpick="textModelId" data-bval="${m.id}">★ ${esc(m.label)}</button>`).join("")}</div>
        </div>
      `;
      $("#bTextTopicInp")?.addEventListener("input", (e) => {
        bState.textTopic = e.target.value;
        updatePreview();
      });
      updatePreview();
      return;
    }

    const remixBanner = bState.remixBase
      ? `<div class="layer-card" style="border-color:var(--viral-border);background:var(--viral-soft)">
           <div class="layer-head" style="margin-bottom:6px">
             <span class="layer-title">🧩 Ремикс промпта из базы</span>
             <button type="button" class="btn btn-sm btn-outline" id="clearRemixBtn">Вернуться к слоям</button>
           </div>
           <textarea class="layer-input" id="bRemixArea" rows="4" style="resize:vertical">${esc(bState.remixBase)}</textarea>
         </div>`
      : "";

    const activeLocItems = LOCATION_GROUPS[bState.locTab]?.items || LOCATION_GROUPS.postsoviet.items;

    mount.innerHTML = `
      ${remixBanner}
      <div class="layer-card">
        <div class="layer-head">
          <span class="layer-title"><span class="layer-num">1</span> Кто или что в кадре</span>
        </div>
        <div class="layer-chips">
          ${HERO_CHIPS.map((h) => `<button type="button" class="layer-chip ${h.special ? "special" : ""} ${bState.heroId === h.id && !bState.heroCustom ? "active" : ""}" data-bpick="heroId" data-bval="${h.id}">${esc(h.label)}</button>`).join("")}
        </div>
        <input type="text" class="layer-input" id="bHeroCustom" value="${esc(bState.heroCustom)}" placeholder="Или напишите сами: например «Райан Гослинг и я по моему фото вдвоём»..." />
      </div>

      <div class="layer-card">
        <div class="layer-head">
          <span class="layer-title"><span class="layer-num">2</span> Где происходит сцена</span>
          <div class="layer-subtabs">
            ${Object.entries(LOCATION_GROUPS).map(([k, g]) => `<button type="button" class="layer-subtab ${bState.locTab === k ? "active" : ""}" data-loctab="${k}">${esc(g.label)}</button>`).join("")}
          </div>
        </div>
        <div class="layer-chips">
          ${activeLocItems.map((l) => `<button type="button" class="layer-chip ${bState.locId === l.id && !bState.locCustom ? "active" : ""}" data-bpick="locId" data-bval="${l.id}">${esc(l.label)}</button>`).join("")}
        </div>
        <input type="text" class="layer-input" id="bLocCustom" value="${esc(bState.locCustom)}" placeholder="Или своё место: например «в старой столовой с подносом борща»..." />
      </div>

      <div class="layer-card">
        <div class="layer-head">
          <span class="layer-title"><span class="layer-num">3</span> Что происходит в кадре</span>
        </div>
        <div class="layer-chips">
          ${ACTION_CHIPS.map((a) => `<button type="button" class="layer-chip ${bState.actionId === a.id && !bState.actionCustom ? "active" : ""}" data-bpick="actionId" data-bval="${a.id}">${esc(a.label)}</button>`).join("")}
        </div>
        <input type="text" class="layer-input" id="bActionCustom" value="${esc(bState.actionCustom)}" placeholder="Или своё действие: например «пьёт чай и смеётся»..." />
      </div>

      <div class="layer-card">
        <div class="layer-head"><span class="layer-title"><span class="layer-num">4</span> Стиль картинки</span></div>
        <div class="layer-chips">
          ${STYLE_CHIPS.map((s) => `<button type="button" class="layer-chip ${bState.styleId === s.id ? "active" : ""}" data-bpick="styleId" data-bval="${s.id}">${esc(s.label)}</button>`).join("")}
        </div>
      </div>

      <div class="layer-card">
        <div class="layer-head"><span class="layer-title"><span class="layer-num">5</span> Свет и камера</span></div>
        <div class="layer-chips">
          ${LIGHT_CHIPS.map((l) => `<button type="button" class="layer-chip ${bState.lightId === l.id ? "active" : ""}" data-bpick="lightId" data-bval="${l.id}">${esc(l.label)}</button>`).join("")}
        </div>
      </div>

      <div class="layer-card">
        <div class="layer-head"><span class="layer-title"><span class="layer-num">6</span> Настроение</span></div>
        <div class="layer-chips">
          ${MOOD_CHIPS.map((m) => `<button type="button" class="layer-chip ${bState.moodId === m.id ? "active" : ""}" data-bpick="moodId" data-bval="${m.id}">${esc(m.label)}</button>`).join("")}
        </div>
      </div>

      <div class="layer-card">
        <div class="layer-head"><span class="layer-title"><span class="layer-num">7</span> Формат кадра и нейросеть</span></div>
        <div class="layer-chips">
          ${ASPECT_CHIPS.map((asp) => `<button type="button" class="layer-chip ${bState.aspect === asp ? "active" : ""}" data-bpick="aspect" data-bval="${asp}">${asp}</button>`).join("")}
        </div>
        <div class="layer-chips" style="margin-bottom:0">
          ${MODEL_CHIPS.map((m) => `<button type="button" class="layer-chip ${bState.modelId === m.id ? "active" : ""}" data-bpick="modelId" data-bval="${m.id}">★ ${esc(m.label)}</button>`).join("")}
        </div>
      </div>
    `;

    $("#bHeroCustom")?.addEventListener("input", (e) => { bState.heroCustom = e.target.value; bState.remixBase = ""; updatePreview(); });
    $("#bLocCustom")?.addEventListener("input", (e) => { bState.locCustom = e.target.value; bState.remixBase = ""; updatePreview(); });
    $("#bActionCustom")?.addEventListener("input", (e) => { bState.actionCustom = e.target.value; bState.remixBase = ""; updatePreview(); });
    $("#bRemixArea")?.addEventListener("input", (e) => { bState.remixBase = e.target.value; updatePreview(); });
    $("#clearRemixBtn")?.addEventListener("click", () => { bState.remixBase = ""; renderLayers(); });

    updatePreview();
  }

  function updatePreview(flash = false) {
    const text = assemblePrompt();
    const out = $("#builderOutput");
    if (out) {
      out.innerHTML = highlightBrackets(text);
      if (flash) {
        out.classList.remove("flash-mix");
        void out.offsetWidth;
        out.classList.add("flash-mix");
        setTimeout(() => out.classList.remove("flash-mix"), 420);
      }
    }
    const chars = $("#builderChars");
    if (chars) chars.textContent = `${text.length} симв.`;

    const langPill = $("#builderLangPill");
    if (langPill) langPill.textContent = bState.lang === "en" ? "На английском" : "На русском";

    const refHint = $("#builderRefHint");
    if (refHint) refHint.hidden = !(bState.mode !== "text" && (bState.referenceMode || bState.mode === "retouch"));

    const mBadge = $("#builderModelBadge");
    if (mBadge) {
      if (bState.mode === "text") {
        const tm = findById(TEXT_MODEL_CHIPS, bState.textModelId);
        mBadge.textContent = `★ ${tm.copyId === "Agent" ? tm.label : tm.copyId}`;
        mBadge.dataset.copyModel = tm.copyId;
      } else {
        const m = findById(MODEL_CHIPS, bState.modelId);
        mBadge.textContent = `★ ${m.label}`;
        mBadge.dataset.copyModel = m.copyId;
      }
    }
  }

  // ==================== WILD MIX (100,000+ COMBINATIONS) ====================
  function runWildMix() {
    bState.remixBase = "";
    bState.heroCustom = "";
    bState.locCustom = "";
    bState.actionCustom = "";

    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
    if (bState.mode === "text") {
      bState.textRoleId = pick(TEXT_LAYERS.role).id;
      bState.textTaskId = pick(TEXT_LAYERS.task).id;
      bState.textFormatId = pick(TEXT_LAYERS.format).id;
      renderLayers();
      updatePreview(true);
      window.StudioAPI?.toast?.("🎲 Собран свежий текстовый промпт!");
      return;
    }

    // Wild viral combinations across Hollywood/Surreal/Post-Soviet layers!
    const wildHeroes = HERO_CHIPS.filter((h) => h.id !== "prod");
    const chosenHero = pick(wildHeroes);
    bState.heroId = chosenHero.id;
    bState.referenceMode = Boolean(chosenHero.autoRef);

    const locKey = pick(["postsoviet", "impossible", "postsoviet", "impossible", "studio"]);
    bState.locTab = locKey;
    const wildLocs = LOCATION_GROUPS[locKey].items.filter((x) => !["wb_stone", "dark_auto"].includes(x.id));
    bState.locId = pick(wildLocs).id;

    const wildActions = ACTION_CHIPS.filter((a) => a.id !== "product_hero");
    bState.actionId = pick(wildActions).id;

    if (bState.mode === "cartoon") {
      bState.styleId = pick(["pixar", "ghibli", "clay"]);
      bState.antiPlastic = false;
    } else {
      bState.styleId = pick(["phone_candid", "flash_90s", "kodak35", "imax"]);
      bState.antiPlastic = true;
    }
    bState.lightId = pick(LIGHT_CHIPS).id;
    bState.moodId = pick(MOOD_CHIPS).id;
    bState.aspect = pick(["4:3", "3:4", "9:16"]);
    bState.modelId = bState.mode === "video" ? "video" : pick(["nano-banana-2", "nano-banana-2", "seedream-5.5"]);

    renderLayers();
    updatePreview(true);
    window.StudioAPI?.toast?.("🎲 Готова свежая идея! Копируйте или нажмите ещё раз.");
  }

  // ==================== MY PROMPTS & COPY HISTORY ====================
  function syncVaultCounts() {
    const sCnt = bState.saved.length;
    const hCnt = bState.history.length;
    ["#bSavedCount", "#dSavedCount"].forEach((sel) => { const el = $(sel); if (el) el.textContent = sCnt; });
    ["#bHistCount", "#dHistCount", "#historyCountBadge"].forEach((sel) => { const el = $(sel); if (el) el.textContent = hCnt; });
  }

  function renderVaultItems(container, tab) {
    if (!container) return;
    const list = tab === "saved" ? bState.saved : bState.history;
    if (!list.length) {
      container.innerHTML = `<div class="vault-empty">${
        tab === "saved"
          ? "Пока нет сохранённых промптов. Соберите идею и нажмите «💾 Сохранить себе»."
          : "История копирований пока пуста — здесь появятся последние 50 скопированных промптов."
      }</div>`;
      return;
    }
    container.innerHTML = list.map((it, idx) => `
      <div class="vault-item">
        <div class="vault-item-head">
          <span class="vault-item-title">${esc(it.title || "Промпт из Студии")}</span>
          <span class="vault-item-time">${esc(it.model || "")} · ${formatTime(it.ts)}</span>
        </div>
        <div class="vault-item-text">${esc(it.text)}</div>
        <div class="vault-item-actions">
          <button type="button" class="btn btn-sm btn-primary" data-vcopy="${tab}:${idx}">Копировать</button>
          <button type="button" class="btn btn-sm btn-outline" data-vload="${tab}:${idx}">В Конструктор</button>
          ${tab === "saved" ? `<button type="button" class="btn btn-sm btn-ghost" data-vdel="${idx}" title="Удалить">&times;</button>` : ""}
        </div>
      </div>
    `).join("");
  }

  function refreshAllVaults() {
    syncVaultCounts();
    renderVaultItems($("#builderVaultList"), bState.vaultTab);
    const activeDrawerTab = $(".drawer-tabs .vault-tab.active")?.dataset.dtab || "saved";
    renderVaultItems($("#libraryBody"), activeDrawerTab);
  }

  function logHistory(text, title, model) {
    const clean = String(text || "").trim();
    if (!clean) return;
    bState.history = bState.history.filter((x) => x.text !== clean);
    bState.history.unshift({ title: title || "Скопированный промпт", text: clean, model: model || "", ts: Date.now() });
    if (bState.history.length > MAX_HISTORY) bState.history.length = MAX_HISTORY;
    saveStorage(STORAGE_HISTORY, bState.history);
    refreshAllVaults();
  }

  function saveCurrentPrompt() {
    const text = assemblePrompt();
    if (!text) return;
    const defaultTitle = bState.mode === "text"
      ? `${findById(TEXT_LAYERS.task, bState.textTaskId).label}`
      : bState.remixBase
        ? "Доработанный промпт"
        : `${findById(HERO_CHIPS, bState.heroId).label} · ${findLocation(bState.locId).label}`;
    // Zero window.prompt() — works smoothly inside cross-origin iframes and iPhone Safari!
    bState.saved = bState.saved.filter((x) => x.text !== text);
    bState.saved.unshift({
      id: "mp_" + Date.now().toString(36),
      title: defaultTitle.slice(0, 80),
      text,
      model: bState.mode === "text" ? findById(TEXT_MODEL_CHIPS, bState.textModelId).copyId : findById(MODEL_CHIPS, bState.modelId).label,
      ts: Date.now(),
    });
    saveStorage(STORAGE_SAVED, bState.saved);
    bState.vaultTab = "saved";
    $$(".builder-vault-card .vault-tab").forEach((b) => b.classList.toggle("active", b.dataset.bvault === "saved"));
    refreshAllVaults();
    window.StudioAPI?.toast?.(`💾 Сохранено: «${defaultTitle.slice(0, 42)}»`);
  }

  function openFromPrompt(p) {
    if (!p) return;
    const isVideo = Boolean(p.isVideoGen);
    const isCartoon = p.categoryId === 15 || p.categoryId === 16;
    const isRetouch = Boolean(p.needsUpload && p.isPhoto);
    const isText = !p.isPhoto && !p.isVideoGen;

    bState.mode = isText ? "text" : isVideo ? "video" : isCartoon ? "cartoon" : isRetouch ? "retouch" : "hollywood";
    bState.lang = "ru";
    bState.antiPlastic = Boolean(p.isAntiPlastic);
    bState.referenceMode = Boolean(p.needsUpload);
    bState.aspect = p.aspect || "4:3";
    bState.modelId = isVideo ? "video" : "nano-banana-2";
    bState.remixBase = isText ? "" : p.prompt;
    if (isText) bState.textTopic = p.title + " — " + p.purpose;

    $$("#builderModeTabs .bmode-tab").forEach((b) => b.classList.toggle("active", b.dataset.bmode === bState.mode));
    $$("[data-blang]").forEach((b) => b.classList.toggle("active", b.dataset.blang === bState.lang));

    renderLayers();
    window.StudioAPI?.switchView?.("builder");
    window.StudioAPI?.toast?.(`Промпт #${p.id} открыт в Конструкторе!`);
  }

  // ==================== INIT & EVENTS ====================
  function initBuilder() {
    bState.saved = loadStorage(STORAGE_SAVED, []);
    bState.history = loadStorage(STORAGE_HISTORY, []);

    renderLayers();
    refreshAllVaults();

    // Mode tabs
    $$("#builderModeTabs .bmode-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        bState.mode = btn.dataset.bmode;
        bState.remixBase = "";
        bState.referenceMode = bState.mode === "retouch" || Boolean(findById(HERO_CHIPS, bState.heroId).autoRef);
        if (bState.mode === "video") bState.modelId = "video";
        else if (bState.modelId === "video") bState.modelId = "nano-banana-2";
        if (bState.mode === "cartoon") { bState.styleId = "pixar"; bState.antiPlastic = false; }
        else if (bState.mode === "hollywood") { bState.styleId = "phone_candid"; bState.antiPlastic = true; }
        $$("#builderModeTabs .bmode-tab").forEach((b) => b.classList.toggle("active", b === btn));
        renderLayers();
      });
    });

    // Language switch RU / Pro EN
    $$("[data-blang]").forEach((btn) => {
      btn.addEventListener("click", () => {
        bState.lang = btn.dataset.blang;
        $$("[data-blang]").forEach((b) => b.classList.toggle("active", b === btn));
        updatePreview();
      });
    });

    // Pro Switches
    $("#swAntiPlastic")?.addEventListener("change", (e) => { bState.antiPlastic = e.target.checked; updatePreview(); });
    $("#swReference")?.addEventListener("change", (e) => { bState.referenceMode = e.target.checked; updatePreview(); });

    // Wild Mix
    $("#builderWildMixBtn")?.addEventListener("click", runWildMix);

    // Copy, Save, Clear
    $("#builderCopyBtn")?.addEventListener("click", () => {
      const txt = assemblePrompt();
      const title = bState.mode === "text" ? "Конструктор · Текст" : `Конструктор · ${findById(HERO_CHIPS, bState.heroId).label}`;
      const mdl = bState.mode === "text" ? findById(TEXT_MODEL_CHIPS, bState.textModelId).copyId : findById(MODEL_CHIPS, bState.modelId).label;
      window.StudioAPI?.copy?.(txt, "Собранный промпт скопирован!", title, mdl);
    });
    $("#builderSaveBtn")?.addEventListener("click", saveCurrentPrompt);
    $("#builderClearBtn")?.addEventListener("click", () => {
      bState.remixBase = "";
      bState.heroCustom = "";
      bState.locCustom = "";
      bState.actionCustom = "";
      bState.textTopic = "";
      bState.referenceMode = bState.mode === "retouch";
      renderLayers();
      window.StudioAPI?.toast?.("Поля сброшены");
    });

    // Delegated layer chip clicks & vault buttons
    document.addEventListener("click", (e) => {
      const loctab = e.target.closest("[data-loctab]");
      if (loctab) {
        bState.locTab = loctab.dataset.loctab;
        renderLayers();
        return;
      }

      const pick = e.target.closest("[data-bpick]");
      if (pick) {
        const key = pick.dataset.bpick;
        const val = pick.dataset.bval;
        bState[key] = val;
        bState.remixBase = "";
        if (key === "heroId") {
          bState.heroCustom = "";
          const h = findById(HERO_CHIPS, val);
          if (h.autoRef) bState.referenceMode = true;
        }
        if (key === "textRoleId" && val === "agent") {
          bState.textModelId = "agent";
        }
        if (key === "locId") bState.locCustom = "";
        if (key === "actionId") bState.actionCustom = "";
        renderLayers();
        return;
      }

      const bvault = e.target.closest("[data-bvault]");
      if (bvault) {
        bState.vaultTab = bvault.dataset.bvault;
        $$(".builder-vault-card .vault-tab").forEach((b) => b.classList.toggle("active", b === bvault));
        refreshAllVaults();
        return;
      }

      const dtab = e.target.closest("[data-dtab]");
      if (dtab) {
        $$(".drawer-tabs .vault-tab").forEach((b) => b.classList.toggle("active", b === dtab));
        renderVaultItems($("#libraryBody"), dtab.dataset.dtab);
        return;
      }

      const vcopy = e.target.closest("[data-vcopy]");
      if (vcopy) {
        const [tab, idxStr] = vcopy.dataset.vcopy.split(":");
        const item = (tab === "saved" ? bState.saved : bState.history)[Number(idxStr)];
        if (item) window.StudioAPI?.copy?.(item.text, "Скопировано из библиотеки!", item.title, item.model);
        return;
      }

      const vload = e.target.closest("[data-vload]");
      if (vload) {
        const [tab, idxStr] = vload.dataset.vload.split(":");
        const item = (tab === "saved" ? bState.saved : bState.history)[Number(idxStr)];
        if (item) {
          bState.mode = "hollywood";
          bState.remixBase = item.text;
          $$("#builderModeTabs .bmode-tab").forEach((b) => b.classList.toggle("active", b.dataset.bmode === "hollywood"));
          renderLayers();
          window.StudioAPI?.closeDrawer?.();
          window.StudioAPI?.switchView?.("builder");
          window.StudioAPI?.toast?.("Загружено в Конструктор 2.0");
        }
        return;
      }

      const vdel = e.target.closest("[data-vdel]");
      if (vdel) {
        bState.saved.splice(Number(vdel.dataset.vdel), 1);
        saveStorage(STORAGE_SAVED, bState.saved);
        refreshAllVaults();
        window.StudioAPI?.toast?.("Удалено из «Моих промптов»");
        return;
      }
    });

    // Export & Clear History in Drawer
    $("#exportLibraryBtn")?.addEventListener("click", () => {
      const payload = { exportedAt: new Date().toISOString(), saved: bState.saved, history: bState.history };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "neiroshef-my-prompts.json";
      a.click();
      URL.revokeObjectURL(a.href);
      window.StudioAPI?.toast?.("Файл JSON экспортирован!");
    });

    $("#clearHistoryBtn")?.addEventListener("click", () => {
      bState.history = [];
      saveStorage(STORAGE_HISTORY, []);
      refreshAllVaults();
      window.StudioAPI?.toast?.("История копирований очищена");
    });
  }

  window.StudioBuilder = {
    init: initBuilder,
    runWildMix,
    logHistory,
    openFromPrompt,
    refreshAllVaults,
    ANTI_PLASTIC,
    REFERENCE_LOCK,
  };
})();
