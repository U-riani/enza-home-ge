/** Stores, blog, campaigns, footer and flat pages. */

export type Store = {
  id: string;
  name: string;
  city: string;
  address: string;
  phone: string;
  hours: string;
  lat: number;
  lng: number;
  /** true when the entry is a slot awaiting real data from the franchise */
  placeholder?: boolean;
};

/**
 * The Tbilisi store is the real Georgian branch published by Enza Home on its
 * own store locator. The other rows are deliberately empty slots — no invented
 * address or phone number — to be filled by the local franchise.
 */
export const STORES: Store[] = [
  {
    id: "tbilisi-dighomi",
    name: "ენზა ჰოუმი — თბილისი, დიღომი",
    city: "თბილისი",
    address: "აღმაშენებლის ხეივანი, №90, დიღომი, თბილისი",
    phone: "(+995) 322 47 55 66",
    hours: "ორშ.–კვ. 10:00–21:00",
    lat: 41.774502,
    lng: 44.767677,
  },
  {
    id: "batumi",
    name: "ენზა ჰოუმი — ბათუმი",
    city: "ბათუმი",
    address: "მისამართი დასაზუსტებელია",
    phone: "ტელეფონი დასაზუსტებელია",
    hours: "სამუშაო საათები დასაზუსტებელია",
    lat: 41.6168,
    lng: 41.6367,
    placeholder: true,
  },
  {
    id: "kutaisi",
    name: "ენზა ჰოუმი — ქუთაისი",
    city: "ქუთაისი",
    address: "მისამართი დასაზუსტებელია",
    phone: "ტელეფონი დასაზუსტებელია",
    hours: "სამუშაო საათები დასაზუსტებელია",
    lat: 42.2662,
    lng: 42.7180,
    placeholder: true,
  },
];

export const STORE_CITIES = ["ყველა ქალაქი", "თბილისი", "ბათუმი", "ქუთაისი"];

export type BlogPost = {
  slug: string;
  title: string;
  tag: string;
  date: string;
  image: string;
  excerpt: string;
  body: string[];
};

export const BLOG_TAGS = ["ყველა", "ავეჯის ტრენდები", "დეკორაციის იდეები", "ძილის კულტურა"];

export const BLOG_POSTS: BlogPost[] = [
  {
    slug: "bohemian-style",
    title: "რა არის ბოჰემური სტილი? დეკორაციის იდეები ბოჰემური ავეჯით",
    tag: "ავეჯის ტრენდები",
    date: "2026-08-14",
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2026/04/30/37b1c305-6efd-4d77-9da0-93307172a13d.jpg",
    excerpt:
      "ბოჰემური სტილი თავისუფალი სულის, კომფორტული და ეკლექტიკური დეკორაციის მიმართულებაა. სხვადასხვა კულტურისა და ეპოქის ელემენტები, ფერადი ტექსტილი და ბუნებრივი მასალები ერთად სივრცეს ხასიათსა და სითბოს მატებს.",
    body: [
      "ბოჰემური ესთეტიკა წესებზე მეტად შემოქმედებითობასა და პიროვნულ გამოხატვას აყენებს წინა პლანზე. ფერები, ფაქტურები და ორნამენტები თავისუფლად ერწყმის ერთმანეთს, ამიტომ ყოველი სახლი უნიკალურ იდენტობას იძენს.",
      "ამ სახელმძღვანელოში ბოჰემური სტილის მთავარ მახასიათებლებს, ავეჯისა და ფერების შერჩევას, აქსესუარების გამოყენებასა და მისაღების დეკორაციის იდეებს გაგაცნობთ.",
      "დაიწყეთ ბაზისური, ნეიტრალური დივნით — მაგალითად, სელის ფაქტურის სამადგილიანი მოდელით — და დაამატეთ ფენები: ნაქსოვი ხალიჩა, ბუნებრივი ხის ჟურნალის მაგიდა და ხელნაკეთი კერამიკა.",
    ],
  },
  {
    slug: "sofa-bed-guide",
    title: "დიდი გადაწყვეტა მცირე სივრცისთვის: საწოლ-დივნების გზამკვლევი",
    tag: "ავეჯის ტრენდები",
    date: "2026-07-28",
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2024/06/13/e534ab59-cb9b-4059-a734-8387c2deda53.jpg",
    excerpt:
      "საწოლ-დივანი ერთდროულად მისაღების ცენტრი და დამატებითი საძინებელია. როგორ ავირჩიოთ მექანიზმი, მატრასის სისქე და ქსოვილი — მოკლე, პრაქტიკული გზამკვლევი.",
    body: [
      "მექანიზმი უპირველესია: ყოველდღიური გამოყენებისთვის აირჩიეთ „კლიკ-კლაკ“ ან იტალიური საწოლის მექანიზმი, იშვიათი სტუმრებისთვის კი საკმარისია გასაშლელი ვარიანტი.",
      "საცავიანი ბაზა თეთრეულის შესანახად თითქმის ყოველთვის ღირს — განსაკუთრებით მცირე ბინაში.",
      "ქსოვილში მთავარია ცვეთამედეგობა. ადვილად წმენდადი ან „ცხოველების მეგობარი“ ქსოვილი დღიური დატვირთვის დროს განსხვავებას ქმნის.",
    ],
  },
  {
    slug: "durable-fabrics",
    title: "რომელი ქსოვილია ყველაზე გამძლე და კომფორტული ავეჯისთვის?",
    tag: "დეკორაციის იდეები",
    date: "2026-06-19",
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2024/07/09/3baf0ab8-5664-418f-a769-83003c8ddc38.jpg",
    excerpt:
      "შენილი, ბუკლე, ველიური თუ სელი — თითოეულ ქსოვილს თავისი ხასიათი და თავისი გამძლეობა აქვს. მოკლე შედარება, რომელიც არჩევანს გაგიმარტივებთ.",
    body: [
      "შენილი (chenille) რბილია და თბილი, კარგად უძლებს ხახუნს — ოჯახური მისაღებისთვის ერთ-ერთი საუკეთესო არჩევანი.",
      "ბუკლე ვიზუალურად ყველაზე თანამედროვეა, თუმცა ბასრი კლანჭების მიმართ მგრძნობიარეა.",
      "სელის ფაქტურის ქსოვილი სუნთქავს და ზაფხულში სასიამოვნოა; ველიური კი მაქსიმალურ სირბილეს იძლევა.",
    ],
  },
  {
    slug: "modular-sofa",
    title: "რა არის მოდულური დივანი და როგორ დავგეგმოთ მისაღები მისით",
    tag: "დეკორაციის იდეები",
    date: "2026-05-30",
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2026/06/12/0233824d-1c0f-43d6-b94c-ddaa667d9ec8.jpg",
    excerpt:
      "მოდულური დივანი სივრცეს ემორჩილება, და არა პირიქით. როგორ ავაწყოთ კონფიგურაცია კვადრატულობის, გასასვლელებისა და ტელევიზორის მიხედვით.",
    body: [
      "დაიწყეთ გასასვლელებით: დივანსა და ჟურნალის მაგიდას შორის დატოვეთ მინიმუმ 40 სმ, გასავლელ დერეფანში კი 80 სმ.",
      "კუთხის მოდული ყოველთვის ფანჯრის საპირისპიროდ დადგით — ბუნებრივი შუქი საჯდომ ზონას გააფართოებს.",
      "Fit & Flex სისტემა საშუალებას გაძლევთ, კონფიგურაცია მოგვიანებითაც შეცვალოთ და დაამატოთ ახალი მოდულები.",
    ],
  },
  {
    slug: "country-style",
    title: "რა არის კანტრი სტილი? სახლის დეკორაციის გზამკვლევი",
    tag: "დეკორაციის იდეები",
    date: "2026-04-22",
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2024/05/28/95f8a326-f1cc-4a1f-a07c-f9a14a45506e.png",
    excerpt:
      "ბუნებრივი ხე, თბილი ფერები და ხელნაკეთი დეტალები — კანტრი სტილი სახლს იმ სიმყუდროვეს უბრუნებს, რომელიც თანამედროვე მინიმალიზმს ხშირად აკლია.",
    body: [
      "საფუძველი მასიური ან მუხის იმიტაციის ავეჯია: სასადილო მაგიდა, კონსოლი და ღია თაროები.",
      "ტექსტილში აირჩიეთ ბამბა და სელი, ხოლო ფერებში — კრემისფერი, ქვიშისფერი და ზეთისხილისფერი მწვანე.",
      "დაასრულეთ ხელნაკეთი კერამიკითა და თბილი, გაბნეული განათებით.",
    ],
  },
  {
    slug: "sleep-quality",
    title: "როგორ ავირჩიოთ მატრასი: სიხისტე, ზამბარა და ძილის პოზა",
    tag: "ძილის კულტურა",
    date: "2026-03-11",
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2025/03/10/4808171f-b726-48b8-b8ed-a0590dc4eba8.jpg",
    excerpt:
      "სწორად შერჩეული მატრასი ხერხემალს ბუნებრივ მდგომარეობაში ინარჩუნებს. აი, სამი კრიტერიუმი, რომელზეც არჩევანი უნდა დააფუძნოთ.",
    body: [
      "ზურგზე მძინავებს საშუალო სიხისტე უწევს ოპტიმალურს, გვერდზე მძინავებს — რბილი და მხრის ზონაში დამყოლი.",
      "პოკეტ-ზამბარა თითოეულ ზამბარას დამოუკიდებლად ამუშავებს და პარტნიორის მოძრაობას არ გადმოსცემს.",
      "მატრასის სისქე 24–28 სმ უმეტესობისთვის საკმარისია; მეტი წონის დროს აირჩიეთ 29–33 სმ.",
    ],
  },
];

export type Campaign = {
  slug: string;
  title: string;
  subtitle: string;
  image: string;
  mobile?: string;
  body: string[];
  cta: { label: string; href: string };
};

export const CAMPAIGNS: Campaign[] = [
  {
    slug: "enza-effect",
    title: "ქალაქში — ენზას ეფექტი",
    subtitle: "სპეციალური შეთავაზება — დეტალები სალონსა და კონსულტანტთან",
    image: "https://akn-enza.a-cdn.akinoncloud.com/products/2024/11/12/48908/01080acd-1e5d-4f08-b663-695b1b7d5b6b_size1684x950.jpg",
    body: [
      "კამპანია მოქმედებს ენზა ჰოუმის ყველა სალონსა და ონლაინ მაღაზიაში.",
      "ფასდაკლება ავტომატურად აისახება კალათაში და არ ჯამდება სხვა აქციებთან.",
    ],
    cta: { label: "შეთავაზებების ნახვა", href: "/products/soft" },
  },
  {
    slug: "student-sets",
    title: "სტუდენტური ბინის ნაკრები",
    subtitle: "სრული ოთახი ერთ შეკვეთაში — საწოლი, კარადა და საწერი მაგიდა",
    image: "https://akn-enza.a-cdn.akinoncloud.com/products/2021/10/26/16931/db341849-8e48-42b7-80e8-226cf5e4e556_size1684x950.jpg",
    body: [
      "შერჩეული ახალგაზრდული ოთახის კომპლექტები სპეციალური ფასით, უფასო აწყობით.",
    ],
    cta: { label: "ნაკრებების ნახვა", href: "/products/youth" },
  },
  {
    slug: "free-shipping",
    title: "უფასო მიწოდება 2 000 ₾-დან",
    subtitle: "მთელი საქართველოს მასშტაბით",
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2023/06/24/233f5900-066e-4d0a-828e-5343fcee515a.png",
    body: ["2 000 ₾-ზე მეტი შენაძენის შემთხვევაში მიწოდება და აწყობა უფასოა."],
    cta: { label: "შოპინგის დაწყება", href: "/products/soft" },
  },
  {
    slug: "new-member",
    title: "ახალ მომხმარებელს — 100 ₾ ფასდაკლება",
    subtitle: "პირველივე ონლაინ შენაძენზე",
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2023/11/02/43fbe6ab-e0ba-4bc0-8733-058f0706f8f7.jpg",
    body: ["დარეგისტრირდი და მიიღე 100 ₾ ფასდაკლების კუპონი პირველივე შეკვეთაზე."],
    cta: { label: "რეგისტრაცია", href: "/account" },
  },
];

export const FOOTER_COLUMNS = [
  {
    title: "ენზა ჰოუმი",
    links: [
      { label: "ჩვენს შესახებ", href: "/about" },
      { label: "კარიერა", href: "/about/careers" },
      { label: "ჯილდოები და პრესა", href: "/about/awards" },
      { label: "მაღაზიები", href: "/stores" },
      { label: "კონტაქტი", href: "/contact" },
    ],
  },
  {
    title: "მომსახურება",
    links: [
      { label: "მიწოდების პოლიტიკა", href: "/delivery-policy" },
      { label: "დაბრუნების პოლიტიკა", href: "/return-policy" },
      { label: "ხშირად დასმული კითხვები", href: "/support/faq" },
      { label: "პერსონალურ მონაცემთა დაცვა", href: "/support/privacy" },
      { label: "მოხმარების პირობები", href: "/support/terms" },
      { label: "დაგეგმე ენზას არქიტექტორებთან", href: "/interior-design" },
    ],
  },
  {
    title: "რბილი ავეჯი",
    links: [
      { label: "რბილი ავეჯის კომპლექტი", href: "/products/soft/sofa-sets" },
      { label: "3 ადგილიანი დივანი", href: "/products/soft/sofa-3" },
      { label: "2 ადგილიანი დივანი", href: "/products/soft/sofa-2" },
      { label: "კუთხის დივანი", href: "/products/soft/corner-sofas" },
      { label: "საწოლიანი დივანი", href: "/products/soft/sofa-beds" },
      { label: "სავარძელი", href: "/products/soft/armchairs" },
      { label: "TV სავარძელი", href: "/products/soft/tv-chairs" },
      { label: "პუფი", href: "/products/soft/poufs" },
    ],
  },
  {
    title: "პოპულარული კომპლექტები",
    links: [
      { label: "რბილი ავეჯის კომპლექტი", href: "/products/soft/sofa-sets" },
      { label: "საძინებლის კომპლექტი", href: "/products/bedroom/bedroom-sets" },
      { label: "სასადილოს კომპლექტი", href: "/products/dining/dining-sets" },
      { label: "ახალგაზრდული კომპლექტი", href: "/products/youth/youth-sets" },
      { label: "თეთრეულის კომპლექტი", href: "/products/textile/bedding" },
      { label: "კუთხის დივანი", href: "/products/soft/corner-sofas" },
      { label: "TV მოდული", href: "/products/dining/tv-units" },
    ],
  },
  {
    title: "პოპულარული პროდუქტები",
    links: [
      { label: "3 ადგილიანი დივანი", href: "/products/soft/sofa-3" },
      { label: "2 ადგილიანი დივანი", href: "/products/soft/sofa-2" },
      { label: "სავარძელი", href: "/products/soft/armchairs" },
      { label: "საწოლიანი დივანი", href: "/products/soft/sofa-beds" },
      { label: "TV სავარძელი", href: "/products/soft/tv-chairs" },
      { label: "პუფი", href: "/products/soft/poufs" },
      { label: "საწოლი და ბაზა", href: "/products/bedroom/beds" },
      { label: "კარადა", href: "/products/bedroom/wardrobes" },
      { label: "კომოდი", href: "/products/bedroom/dressers" },
      { label: "ტუმბო", href: "/products/bedroom/nightstands" },
      { label: "ჟურნალის მაგიდა", href: "/products/extra/coffee-tables" },
      { label: "საწერი მაგიდა", href: "/products/youth/desks" },
    ],
  },
  {
    title: "პოპულარული კატეგორიები",
    links: [
      { label: "ყველა პროდუქტი", href: "/products" },
      { label: "რბილი ავეჯი", href: "/products/soft" },
      { label: "სასადილო", href: "/products/dining" },
      { label: "საძინებელი", href: "/products/bedroom" },
      { label: "ახალგაზრდული", href: "/products/youth" },
      { label: "დამატებითი ავეჯი", href: "/products/extra" },
      { label: "მატრასები", href: "/products/mattress" },
      { label: "ტექსტილი", href: "/products/textile" },
      { label: "ხალიჩები", href: "/products/rugs" },
      { label: "განათება", href: "/products/lighting" },
      { label: "აქსესუარები", href: "/products/accessories" },
      { label: "წიგნის თარო", href: "/products/extra/bookcases" },
    ],
  },
];

export const ABOUT_MENU = [
  { label: "ჩვენს შესახებ", href: "/about" },
  { label: "კარიერა", href: "/about/careers" },
  { label: "ჯილდოები და პრესა", href: "/about/awards" },
  { label: "მაღაზიები", href: "/stores" },
];

export const ABOUT_CONTENT = {
  banner: "https://akn-enza.a-cdn.akinoncloud.com/cms/2021/07/13/04589c6d-5adc-413c-a38b-82eecb1b5d46.png",
  title: "ჩვენ შესახებ",
  intro:
    "მისაღებიდან სასადილომდე, ახალგაზრდული ოთახიდან მატრასამდე, ტექსტილიდან აქსესუარამდე — ენზა ჰოუმი ფართო ასორტიმენტით აყალიბებს ცხოვრებას და თანამედროვე, ნოვატორული მიდგომით სხვადასხვა ცხოვრების სტილს თქვენს სახლში ამკვიდრებს.",
  blocks: [
    {
      title: "წლების გამოცდილება",
      text: "კომფორტი და ხარისხი, სიმტკიცე და ელეგანტურობა — ენზა ჰოუმი მსოფლიო დონის კონცეპტ-მაღაზიის მიდგომით გიწვევთ ახალ სივრცეებში.",
    },
    {
      title: "ცხოვრების სტილი",
      text: "მომსახურებისა და სერვისის ფართო ქსელით ენზა ჰოუმი მომხმარებლის კმაყოფილებას აყენებს პირველ ადგილზე და ავეჯზე ბევრად მეტს — ცხოვრების სტილს გთავაზობთ.",
    },
    {
      title: "ხელმისაწვდომი დიზაინი",
      text: "ხარისხისა და ესთეტიკის შერწყმით ხელმისაწვდომ დიზაინს ვქმნით. აქსესუარიდან განათებამდე, ხალიჩიდან ტექსტილამდე — ყველა ნივთს საკუთარი კონცეფციის ფარგლებში, უკვე დეკორირებულ სივრცეში წარმოგიდგენთ.",
    },
    {
      title: "დროის მიღმა მდგარი ავეჯი",
      text: "ენზას ავეჯი მასალით, ფერით, დიზაინითა და ყველა სხვა მახასიათებლით ახალგაზრდული, დინამიკური და თანამედროვეა — და ეს დინამიკა წლების განმავლობაში რჩება.",
    },
    {
      title: "ათასობით არჩევანი",
      text: "ავეჯიდან აქსესუარამდე, მატრასიდან ბაზამდე, ფერადი ტექსტილიდან ბალიშ-საბნამდე — 2 000-მდე განსხვავებული პროდუქტი.",
    },
    {
      title: "მსოფლიოს ავეჯი",
      text: "ქვეყნის შიგნით და მის ფარგლებს გარეთ 300-ზე მეტი ენზა ჰოუმის სალონი ემსახურება მომხმარებელს.",
    },
  ],
};
