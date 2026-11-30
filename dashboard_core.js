/**
 * Hokkaido + Tokyo 2027 — Trip Master Dashboard Core Engine
 * Pure data, canonical Mode 2 + Tokyo Twin budget & dual-ledger settlement math,
 * Wanderlog Free parser & Google My Maps KML generator, Parents sanitizer,
 * Live FX loader, and standalone Google Apps Script + Drive attachment client.
 *
 * Works both in browser (window.TripDashboardCore) and in Node.js (module.exports) for unit testing.
 */
(function (root) {
  'use strict';

  const DEFAULT_SPREADSHEET_ID = '1DL33BWEkH118ixxlrTEHOVTSilI1v13x9W8X2ZXqAX4';
  const DEFAULT_CONFIRMATIONS_FOLDER_ID = '1Pg1adqbTc4ICikaFmXL1EsZdXkDdcpbZ';
  const DEFAULT_API_URL = ''; // User pastes deployed Apps Script /exec URL in Settings (or updates here)
  const BOOKING_WINDOWS_URL = 'booking_windows_2027.json';
  const STORAGE_KEY = 'hokkaido_2027_master_dashboard_v1';

  // =========================================================================
  // DEFAULT SETTINGS (Editable in UI & persisted to Settings tab)
  // =========================================================================
  const DEFAULT_SETTINGS = {
    tripTitle: 'Hokkaido + Tokyo 2027',
    tripDates: 'Oct 15 – 31, 2027',
    meName: 'Brother 1 (Me)',
    bro2Name: 'Brother 2',
    sisterName: 'Sister',
    parent1Name: 'Dad',
    parent2Name: 'Mum',
    fxRate: '123.57',
    brothersAbsorbTokyoTwin: 'true',
    stop7ActiveCode: '7A', // '7A' (Gracery Ginza) | '7C' (Sotetsu Fresa Connecting)
    apiUrl: DEFAULT_API_URL,
    spreadsheetId: DEFAULT_SPREADSHEET_ID,
    confirmationsFolderId: DEFAULT_CONFIRMATIONS_FOLDER_ID,
    wanderlogShareUrl: '',
    googleMyMapsEmbedUrl: '',
  };

  // =========================================================================
  // EXACT 7 PAYMENT MODES (Pre-seeded from User Spec)
  // =========================================================================
  const DEFAULT_PAYMENT_MODES = [
    { ModeID: 'uob_vs', Label: 'UOB Visa Signature', Type: 'Credit Card', FXFeePct: 3.25, MPD: 4.0, MonthlyCapSGD: 1200, MinSpendSGD: 1000, Active: 'TRUE', Notes: '4 MPD overseas/contactless (S$1,000–S$1,200 cap, S$5 blocks, 3.25% FX fee)' },
    { ModeID: 'trust_freedom', Label: 'Trust Freedom', Type: 'Credit Card', FXFeePct: 0.0, MPD: 1.3, MonthlyCapSGD: 0, MinSpendSGD: 0, Active: 'TRUE', Notes: '0% FX fee, uncapped foreign spend fallback' },
    { ModeID: 'uob_ppv', Label: 'UOB Preferred Visa', Type: 'Credit Card', FXFeePct: 3.25, MPD: 4.0, MonthlyCapSGD: 1110, MinSpendSGD: 0, Active: 'TRUE', Notes: '4 MPD online/contactless (S$1,110/mo cap, S$5 blocks)' },
    { ModeID: 'amaze_citi', Label: 'Amaze + Citi Rewards', Type: 'Credit Card', FXFeePct: 1.0, MPD: 4.0, MonthlyCapSGD: 1000, MinSpendSGD: 0, Active: 'TRUE', Notes: '4 MPD online/Amaze (S$1,000/mo cap; note Amaze FX spread/fee)' },
    { ModeID: 'uob_ladys', Label: "UOB Lady's Card", Type: 'Credit Card', FXFeePct: 3.25, MPD: 4.0, MonthlyCapSGD: 1000, MinSpendSGD: 0, Active: 'TRUE', Notes: '4 MPD selected category (Travel / Dining, S$1,000/mo cap)' },
    { ModeID: 'cash_jpy', Label: 'Cash (JPY)', Type: 'Cash', FXFeePct: 0.0, MPD: 0.0, MonthlyCapSGD: 0, MinSpendSGD: 0, Active: 'TRUE', Notes: 'Physical yen for onsite taxes, morning markets & cash-only eateries' },
    { ModeID: 'cash_sgd', Label: 'Cash (SGD)', Type: 'Cash', FXFeePct: 0.0, MPD: 0.0, MonthlyCapSGD: 0, MinSpendSGD: 0, Active: 'TRUE', Notes: 'SGD cash / PayNow / local bank transfer' },
  ];

  // =========================================================================
  // STOP 7 PRESETS (1-Click Switcher: 7A Gracery <-> 7C Sotetsu Fresa)
  // =========================================================================
  const STOP7_PRESETS = {
    '7A': {
      code: '7A',
      hotelName: 'Hotel Gracery Ginza',
      hotelNameJP: 'ホテルグレイスリー銀座',
      addressJP: '〒104-0061 東京都中央区銀座7-10-1',
      mapCode: '675 568*55',
      phoneJP: '+81 3-6686-1000',
      officialUrl: 'https://go-fujita-kanko.reservation.jp/en/hotels/fkg002/rooms?checkin_date=20271028&checkout_date=20271031&adults=2&rooms=1',
      channel: 'Official (THE FUJITA MEMBERS)',
      memberAccount: 'THE FUJITA MEMBERS (Free, 60d EB)',
      checkInTime: '14:00',
      checkOutTime: '11:00',
      freeCancelRule: 'Free cancel up to 2 days prior (Oct 26, 2027)',
      parentsRoomType: '23 m² Standard Triple (3× 110 cm beds)',
      parentsPlannedJPY: 138540,
      brothersRoomType: '23 m² Standard Twin (2× 110 cm beds)',
      brothersPlannedJPY: 117540,
      brothersDoubleBenchmarkJPY: 92760,
      mealPlan: 'Room Only',
      onsiteTaxEstJPY: 7682, // 3% Tokyo accommodation tax from Apr 2027 on room total
      parentNote: 'Prime Ginza 6–7 chome location (3 min to Ginza Station). Standard Triple with 3 real 110 cm beds.',
      specialRequests: 'Request adjacent/same-floor rooms; standard daily cleaning; store luggage on Oct 28 arrival (~12:00).',
    },
    '7C': {
      code: '7C',
      hotelName: 'Sotetsu Fresa Inn Ginza-Sanchome',
      hotelNameJP: '相鉄フレッサイン 銀座三丁目',
      addressJP: '〒104-0061 東京都中央区銀座3-8-4',
      mapCode: '675 659*22',
      phoneJP: '+81 3-6891-2031',
      officialUrl: 'https://booking.sotetsu-hotels.com/booking/result?code=aee7177899af9f6a74435a25e749215a&checkin=2027%2F10%2F28&checkout=2027%2F10%2F31&type=rooms&is_day_use=false&rooms=%5B%7B%22adults%22%3A2%7D%5D&locale=en&currency=JPY',
      channel: 'Official (Sotetsu Hotels Club)',
      memberAccount: 'Sotetsu Hotels Club (Free Member)',
      checkInTime: '15:00',
      checkOutTime: '11:00',
      freeCancelRule: 'Free cancel until 2 days prior (Oct 26, 2027)',
      parentsRoomType: 'Connecting Rooms (18.6 m² + 15.3 m², internal door & 2 bathrooms)',
      parentsPlannedJPY: 200448,
      brothersRoomType: '18.6 m² Superior Twin (2× 120 cm Serta beds)',
      brothersPlannedJPY: 108496,
      brothersDoubleBenchmarkJPY: 96256,
      mealPlan: 'Room Only',
      onsiteTaxEstJPY: 9268, // ~3% Tokyo accommodation tax from Apr 2027
      parentNote: 'Ginza 3-chome (2 min to Ginza Station). Connecting rooms with internal door & 2 private bathrooms!',
      specialRequests: 'Confirm connecting door unlocked; place blue door tag for daily cleaning; luggage drop Oct 28.',
    },
  };

  // =========================================================================
  // LOCKED 7-STOP HOTEL BOOKINGS SEED (14 Dual-Room Rows)
  // =========================================================================
  const DEFAULT_HOTEL_BOOKINGS = [
    // Stop 1 — Haneda Excel Hotel Tokyu (1N, Oct 15-16)
    {
      BookingKey: 'S1_PARENTS', StopID: 1, City: 'Tokyo (Haneda T2)', HotelName: 'Haneda Excel Hotel Tokyu',
      HotelNameJP: '羽田エクセルホテル東急', AddressJP: '〒144-0041 東京都大田区羽田空港3-4-2 第2ターミナル2F',
      MapCode: '2 498 552*14', PhoneJP: '+81 3-5756-6000', RoomGroup: 'Parents+Sister',
      RoomType: '29 m² Triple (2× 110 cm beds + 97 cm extra)', MealPlan: 'Room Only', Status: 'Waiting',
      Channel: 'Official (Tokyu Hotels)', MemberAccount: 'Tokyu Comfort Members (Free)', BookingRef: '',
      CheckIn: '2027-10-15', CheckOut: '2027-10-16', CheckInTime: '14:00 (Late ~23:00)', CheckOutTime: '11:00 (Early ~06:45)',
      PlannedJPY: 28641, ActualJPY: '', Currency: 'JPY', ActualSGD: '', DoubleBenchmarkJPY: '',
      PaymentTiming: 'PayAtProperty', PaymentMode: 'UOB Visa Signature', PaidBy: 'me',
      FreeCancelCutoff: '2027-10-14 14:59 JST', SpecialRequests: 'Late check-in ~23:00 after SQ 634 landing at T3; request adjacent to Brothers room.',
      OnsiteTaxEstJPY: 859, EmailTag: '', AttachmentURL: '', AttachmentName: '', FallbackUsed: 'FALSE',
      OfficialURL: 'https://book.tokyuhotels.co.jp/booking/result?code=0b6a556ae1463cddac3da4f466983148&checkin=2027%2F10%2F15&checkout=2027%2F10%2F16&adults=3&room_count=1&locale=en&currency=JPY',
      ParentNote: 'Directly inside Haneda Terminal 2 departure lobby — step right out to check in for our 08:00 ANA flight to Sapporo.', Notes: 'Tokyo 3% accommodation tax (effective Apr 2027) applies onsite.',
    },
    {
      BookingKey: 'S1_BROTHERS', StopID: 1, City: 'Tokyo (Haneda T2)', HotelName: 'Haneda Excel Hotel Tokyu',
      HotelNameJP: '羽田エクセルホテル東急', AddressJP: '〒144-0041 東京都大田区羽田空港3-4-2 第2ターミナル2F',
      MapCode: '2 498 552*14', PhoneJP: '+81 3-5756-6000', RoomGroup: 'Brothers',
      RoomType: '23 m² Standard Twin (2× 110 cm beds)', MealPlan: 'Room Only', Status: 'Waiting',
      Channel: 'Official (Tokyu Hotels)', MemberAccount: 'Tokyu Comfort Members (Free)', BookingRef: '',
      CheckIn: '2027-10-15', CheckOut: '2027-10-16', CheckInTime: '14:00 (Late ~23:00)', CheckOutTime: '11:00 (Early ~06:45)',
      PlannedJPY: 27150, ActualJPY: '', Currency: 'JPY', ActualSGD: '', DoubleBenchmarkJPY: '',
      PaymentTiming: 'PayAtProperty', PaymentMode: 'UOB Visa Signature', PaidBy: 'me',
      FreeCancelCutoff: '2027-10-14 14:59 JST', SpecialRequests: 'Late check-in ~23:00 after SQ 634.',
      OnsiteTaxEstJPY: 815, EmailTag: '', AttachmentURL: '', AttachmentName: '', FallbackUsed: 'FALSE',
      OfficialURL: 'https://book.tokyuhotels.co.jp/booking/result?code=0b6a556ae1463cddac3da4f466983148&checkin=2027%2F10%2F15&checkout=2027%2F10%2F16&adults=2&room_count=1&locale=en&currency=JPY',
      ParentNote: 'Inside Haneda Terminal 2.', Notes: '',
    },
    // Stop 2 — La Vista Furano Hills (2N, Oct 16-18)
    {
      BookingKey: 'S2_PARENTS', StopID: 2, City: 'Furano / Biei', HotelName: 'La Vista Furano Hills',
      HotelNameJP: '天然温泉 紫雲の湯 ラビスタ富良野ヒルズ', AddressJP: '〒076-0026 北海道富良野市朝日町5-14',
      MapCode: '349 032 238*72', PhoneJP: '+81 167-23-8666', RoomGroup: 'Parents+Sister',
      RoomType: '37 m² Deluxe Twin (2× 120 cm + 100 cm extra)', MealPlan: 'Breakfast Incl.', Status: 'WindowOpen',
      Channel: 'Official (Dormy Hotels)', MemberAccount: "Dormy's Free Member", BookingRef: '',
      CheckIn: '2027-10-16', CheckOut: '2027-10-18', CheckInTime: '15:00', CheckOutTime: '11:00',
      PlannedJPY: 122850, ActualJPY: '', Currency: 'JPY', ActualSGD: '', DoubleBenchmarkJPY: '',
      PaymentTiming: 'PayAtProperty', PaymentMode: 'UOB Visa Signature', PaidBy: 'me',
      FreeCancelCutoff: '2027-10-15 23:59 JST', SpecialRequests: 'Parking needed (1 MPV, ¥1,000/nt); high floor if possible; confirm famous seafood breakfast buffet.',
      OnsiteTaxEstJPY: 1800, EmailTag: '', AttachmentURL: '', AttachmentName: '', FallbackUsed: 'FALSE',
      OfficialURL: 'https://dormy-hotels.com/reserve/search-plan-room?checkin=2027%2F10%2F16&number_of_nights=2&search_by_tag=plan&hotelId=246&number_of_rooms=1&number_of_adults[]=3',
      ParentNote: '9F rooftop natural onsen + 3 free private family baths, free late-night Yonaki Soba ramen, and Hokkaido seafood breakfast buffet.', Notes: 'Check Official Dormy vs JAPANiCAN live Oct 2027 rate.',
    },
    {
      BookingKey: 'S2_BROTHERS', StopID: 2, City: 'Furano / Biei', HotelName: 'La Vista Furano Hills',
      HotelNameJP: '天然温泉 紫雲の湯 ラビスタ富良野ヒルズ', AddressJP: '〒076-0026 北海道富良野市朝日町5-14',
      MapCode: '349 032 238*72', PhoneJP: '+81 167-23-8666', RoomGroup: 'Brothers',
      RoomType: '18 m² Hollywood Twin (2× 110 cm beds)', MealPlan: 'Breakfast Incl.', Status: 'WindowOpen',
      Channel: 'Official (Dormy Hotels)', MemberAccount: "Dormy's Free Member", BookingRef: '',
      CheckIn: '2027-10-16', CheckOut: '2027-10-18', CheckInTime: '15:00', CheckOutTime: '11:00',
      PlannedJPY: 68400, ActualJPY: '', Currency: 'JPY', ActualSGD: '', DoubleBenchmarkJPY: '',
      PaymentTiming: 'PayAtProperty', PaymentMode: 'UOB Visa Signature', PaidBy: 'me',
      FreeCancelCutoff: '2027-10-15 23:59 JST', SpecialRequests: 'Same floor as Parents+Sister room.',
      OnsiteTaxEstJPY: 1200, EmailTag: '', AttachmentURL: '', AttachmentName: '', FallbackUsed: 'FALSE',
      OfficialURL: 'https://dormy-hotels.com/reserve/search-plan-room?checkin=2027%2F10%2F16&number_of_nights=2&search_by_tag=plan&hotelId=246&number_of_rooms=1&number_of_adults[]=2',
      ParentNote: 'Same hotel as Parents+Sister.', Notes: '',
    },
    // Stop 3 — Takinoya Bekkan Tamanoyu (2N, Oct 18-20) — CRITICAL SCARCITY
    {
      BookingKey: 'S3_PARENTS', StopID: 3, City: 'Noboribetsu', HotelName: 'Takinoya Bekkan Tamanoyu',
      HotelNameJP: '滝乃家別館 玉乃湯', AddressJP: '〒059-0551 北海道登別市登別温泉町31番地',
      MapCode: '603 288 308*44', PhoneJP: '+81 143-84-3332', RoomGroup: 'Parents+Sister',
      RoomType: 'Priority 1: 3p Two-Room Jap-West (~40 m² w/ unit bath)', MealPlan: 'Half Board · Std Kaiseki', Status: 'Waiting',
      Channel: 'JAPANiCAN / Ikyu / Official', MemberAccount: 'No membership required (Book minute 1!)', BookingRef: '',
      CheckIn: '2027-10-18', CheckOut: '2027-10-20', CheckInTime: '15:00 (Arrive ≤17:30)', CheckOutTime: '10:00',
      PlannedJPY: 129360, ActualJPY: '', Currency: 'JPY', ActualSGD: '', DoubleBenchmarkJPY: '',
      PaymentTiming: 'PayNow', PaymentMode: 'UOB Visa Signature', PaidBy: 'me',
      FreeCancelCutoff: 'TBD (check 7–14 days prior)', SpecialRequests: 'CRITICAL: Secure 1 of 3 en-suite rooms FIRST! Note kaiseki dietary preferences & free onsite parking.',
      OnsiteTaxEstJPY: 3000, EmailTag: '', AttachmentURL: '', AttachmentName: '', FallbackUsed: 'FALSE',
      OfficialURL: 'https://www.japanican.com/hotel/japan/noboribetsu/takinoya-bekkan-tamanoyu?checkIn=2027-10-18&los=2&adults=3&rooms=1&currencyCode=JPY',
      ParentNote: 'Cozy 24-room traditional ryokan in the heart of Noboribetsu Onsen — milky white sulfur hot spring, private family bath, and robata hearth kaiseki dinners.', Notes: 'Includes ¥300/pax/nt Noboribetsu bathing tax + Hokkaido accommodation tax onsite.',
    },
    {
      BookingKey: 'S3_BROTHERS', StopID: 3, City: 'Noboribetsu', HotelName: 'Takinoya Bekkan Tamanoyu',
      HotelNameJP: '滝乃家別館 玉乃湯', AddressJP: '〒059-0551 北海道登別市登別温泉町31番地',
      MapCode: '603 288 308*44', PhoneJP: '+81 143-84-3332', RoomGroup: 'Brothers',
      RoomType: 'Priority 2: 2p Two-Room Jap-West w/ bath (Fallback: Regular room + public bath)', MealPlan: 'Half Board · Std Kaiseki', Status: 'Waiting',
      Channel: 'JAPANiCAN / Ikyu / Official', MemberAccount: 'Fallback to 10-tatami / Jap-West Twin if 2nd en-suite sold out', BookingRef: '',
      CheckIn: '2027-10-18', CheckOut: '2027-10-20', CheckInTime: '15:00 (Arrive ≤17:30)', CheckOutTime: '10:00',
      PlannedJPY: 90552, ActualJPY: '', Currency: 'JPY', ActualSGD: '', DoubleBenchmarkJPY: '',
      PaymentTiming: 'PayNow', PaymentMode: 'UOB Visa Signature', PaidBy: 'me',
      FreeCancelCutoff: 'TBD (check 7–14 days prior)', SpecialRequests: 'If 2nd en-suite unavailable, book regular non-ensuite room & use public sulfur bath/private family bath.',
      OnsiteTaxEstJPY: 2000, EmailTag: '', AttachmentURL: '', AttachmentName: '', FallbackUsed: 'FALSE',
      OfficialURL: 'https://www.japanican.com/hotel/japan/noboribetsu/takinoya-bekkan-tamanoyu?checkIn=2027-10-18&los=2&adults=2&rooms=1&currencyCode=JPY',
      ParentNote: 'Same cozy 24-room ryokan.', Notes: 'Toggle FallbackUsed if booked regular room (using public bath).',
    },
    // Stop 4 — The Lake View Toya Nonokaze Resort (2N, Oct 20-22)
    {
      BookingKey: 'S4_PARENTS', StopID: 4, City: 'Lake Toya', HotelName: 'The Lake View Toya Nonokaze Resort',
      HotelNameJP: 'ザ レイクビューTOYA 乃の風リゾート', AddressJP: '〒049-5721 北海道虻田郡洞爺湖町洞爺湖温泉29-1',
      MapCode: '321 519 422*03', PhoneJP: '+81 570-026571', RoomGroup: 'Parents+Sister',
      RoomType: '56 m² Nonokaze Club Jap-West (Lake View)', MealPlan: 'Half Board · Buffet', Status: 'Waiting',
      Channel: 'Official (Noguchi Kanko)', MemberAccount: 'Noguchi Kanko Free N Point (-5%)', BookingRef: '',
      CheckIn: '2027-10-20', CheckOut: '2027-10-22', CheckInTime: '15:00', CheckOutTime: '11:00',
      PlannedJPY: 169290, ActualJPY: '', Currency: 'JPY', ActualSGD: '', DoubleBenchmarkJPY: '',
      PaymentTiming: 'PayAtProperty', PaymentMode: 'UOB Visa Signature', PaidBy: 'me',
      FreeCancelCutoff: '7 days prior (2027-10-13 23:59 JST)', SpecialRequests: 'Same Club wing as Brothers; free onsite parking; confirm 20:45 Lake Toya evening fireworks view!',
      OnsiteTaxEstJPY: 4800, EmailTag: '', AttachmentURL: '', AttachmentName: '', FallbackUsed: 'FALSE',
      OfficialURL: 'https://book.noguchi-g.com/booking/result?code=2e3b7560ba862e0c2aee8924912b97ae&checkin=2027%2F10%2F20&checkout=2027%2F10%2F22&adults=3&room_count=1&locale=en&currency=JPY',
      ParentNote: 'Spacious 56 m² Club Lake-View room with panoramic Lake Toya views, 9F rooftop infinity onsen, Le Vent buffet dinner, and nightly lakeside fireworks (20:45).', Notes: 'Excludes onsite Toyako/Hokkaido tax + ¥100/pax/nt bathing tax.',
    },
    {
      BookingKey: 'S4_BROTHERS', StopID: 4, City: 'Lake Toya', HotelName: 'The Lake View Toya Nonokaze Resort',
      HotelNameJP: 'ザ レイクビューTOYA 乃の風リゾート', AddressJP: '〒049-5721 北海道虻田郡洞爺湖町洞爺湖温泉29-1',
      MapCode: '321 519 422*03', PhoneJP: '+81 570-026571', RoomGroup: 'Brothers',
      RoomType: '56 m² Nonokaze Club Deluxe Twin (Lake View)', MealPlan: 'Half Board · Buffet', Status: 'Waiting',
      Channel: 'Official (Noguchi Kanko)', MemberAccount: 'Noguchi Kanko Free N Point (-5%)', BookingRef: '',
      CheckIn: '2027-10-20', CheckOut: '2027-10-22', CheckInTime: '15:00', CheckOutTime: '11:00',
      PlannedJPY: 112860, ActualJPY: '', Currency: 'JPY', ActualSGD: '', DoubleBenchmarkJPY: '',
      PaymentTiming: 'PayAtProperty', PaymentMode: 'UOB Visa Signature', PaidBy: 'me',
      FreeCancelCutoff: '7 days prior (2027-10-13 23:59 JST)', SpecialRequests: 'Same Club floor as Parents+Sister.',
      OnsiteTaxEstJPY: 3200, EmailTag: '', AttachmentURL: '', AttachmentName: '', FallbackUsed: 'FALSE',
      OfficialURL: 'https://book.noguchi-g.com/booking/result?code=2e3b7560ba862e0c2aee8924912b97ae&checkin=2027%2F10%2F20&checkout=2027%2F10%2F22&adults=2&room_count=1&locale=en&currency=JPY',
      ParentNote: '56 m² Nonokaze Club Deluxe Twin.', Notes: '',
    },
    // Stop 5 — TOKYU STAY Hakodate-Asaichi Akari no Yu (3N, Oct 22-25)
    {
      BookingKey: 'S5_PARENTS', StopID: 5, City: 'Hakodate', HotelName: 'TOKYU STAY Hakodate-Asaichi Akari no Yu',
      HotelNameJP: '東急ステイ函館朝市 灯の湯', AddressJP: '〒040-0064 北海道函館市大手町22-1-1',
      MapCode: '86 072 197*25', PhoneJP: '+81 138-27-7109', RoomGroup: 'Parents+Sister',
      RoomType: '33 m² Corner Twin (3p, washer-dryer & kitchenette)', MealPlan: 'Room Only', Status: 'Waiting',
      Channel: 'JAPANiCAN (check Official too)', MemberAccount: 'JAPANiCAN / Tokyu Stay Free Member (-10%)', BookingRef: '',
      CheckIn: '2027-10-22', CheckOut: '2027-10-25', CheckInTime: '15:00', CheckOutTime: '11:00',
      PlannedJPY: 140238, ActualJPY: '', Currency: 'JPY', ActualSGD: '', DoubleBenchmarkJPY: '',
      PaymentTiming: 'PayNow', PaymentMode: 'UOB Visa Signature', PaidBy: 'me',
      FreeCancelCutoff: 'TBD (check 2–3 days prior)', SpecialRequests: 'Confirm daily towel/trash refresh (standard Tokyu Stay policy); great mid-trip laundry stop!',
      OnsiteTaxEstJPY: 2700, EmailTag: '', AttachmentURL: '', AttachmentName: '', FallbackUsed: 'FALSE',
      OfficialURL: 'https://www.japanican.com/hotel/japan/hakodate/tokyu-stay-hakodate-asaichi-akarinoyu?checkIn=2027-10-22&los=3&adults=3&rooms=1&currencyCode=JPY',
      ParentNote: 'Right beside Hakodate Morning Market & 4 min walk to JR Hakodate Station. Includes in-room washer-dryer and top-floor rooftop open-air onsen.', Notes: 'Rental car returned on Oct 22 upon arrival in Hakodate.',
    },
    {
      BookingKey: 'S5_BROTHERS', StopID: 5, City: 'Hakodate', HotelName: 'TOKYU STAY Hakodate-Asaichi Akari no Yu',
      HotelNameJP: '東急ステイ函館朝市 灯の湯', AddressJP: '〒040-0064 北海道函館市大手町22-1-1',
      MapCode: '86 072 197*25', PhoneJP: '+81 138-27-7109', RoomGroup: 'Brothers',
      RoomType: '19 m² Standard Twin (washer-dryer & mini kitchen)', MealPlan: 'Room Only', Status: 'Waiting',
      Channel: 'Official (Tokyu Stay Member -10%)', MemberAccount: 'Tokyu Stay Free Member (-10%)', BookingRef: '',
      CheckIn: '2027-10-22', CheckOut: '2027-10-25', CheckInTime: '15:00', CheckOutTime: '11:00',
      PlannedJPY: 56538, ActualJPY: '', Currency: 'JPY', ActualSGD: '', DoubleBenchmarkJPY: '',
      PaymentTiming: 'PayAtProperty', PaymentMode: 'UOB Visa Signature', PaidBy: 'me',
      FreeCancelCutoff: '1–2 days prior', SpecialRequests: 'Same floor as Parents+Sister if possible.',
      OnsiteTaxEstJPY: 1800, EmailTag: '', AttachmentURL: '', AttachmentName: '', FallbackUsed: 'FALSE',
      OfficialURL: 'https://reservation.tokyustay.co.jp/en?areaId=241&hotelCode=96eddbf21f9513b9cd91ca04a60da74e&numberRoomGuest=0%255Bindex%255D%3D1%260%255BnumberOfAdult%255D%3D2%260%255BnumberOfChildren%255D%3D0&checkIn=2027-10-22&checkOut=2027-10-25',
      ParentNote: '19 m² Standard Twin with washer-dryer.', Notes: 'Book 2+ Nights Member Rate (-10%) on Official.',
    },
    // Stop 6 — THE GATE HOTEL Sapporo by HULIC (3N, Oct 25-28)
    {
      BookingKey: 'S6_PARENTS', StopID: 6, City: 'Sapporo', HotelName: 'THE GATE HOTEL Sapporo by HULIC',
      HotelNameJP: 'ザ・ゲートホテル札幌 by HULIC', AddressJP: '〒060-0003 北海道札幌市中央区北3条西3丁目1-44',
      MapCode: '9 522 396*17', PhoneJP: '+81 11-206-4588', RoomGroup: 'Parents+Sister',
      RoomType: '31 m² Scenic Hollywood Triple', MealPlan: 'Room Only', Status: 'Waiting',
      Channel: 'Official (THE GATE HOTEL -3% 90d EB)', MemberAccount: 'THE GATE HOTEL Free Member', BookingRef: '',
      CheckIn: '2027-10-25', CheckOut: '2027-10-28', CheckInTime: '14:00', CheckOutTime: '11:00 (Early ~07:10)',
      PlannedJPY: 81645, ActualJPY: '', Currency: 'JPY', ActualSGD: '', DoubleBenchmarkJPY: '',
      PaymentTiming: 'PayAtProperty', PaymentMode: 'UOB Visa Signature', PaidBy: 'me',
      FreeCancelCutoff: 'TBD (check 2 days prior)', SpecialRequests: 'Scarce Triple inventory — book promptly when Oct 2027 opens! Early checkout Oct 28 for 09:30 NH 54.',
      OnsiteTaxEstJPY: 2700, EmailTag: '', AttachmentURL: '', AttachmentName: '', FallbackUsed: 'FALSE',
      OfficialURL: 'https://go-gate-hotel.reservation.jp/en/hotels/gate-sapporo/rooms?checkin_date=20271025&checkout_date=20271028&adults=3&children=0&rooms=1&currency=JPY',
      ParentNote: 'Brand-new stylish hotel (opened Dec 2025) connected directly to Sapporo underground walkway, just 4 min walk to JR Sapporo Station.', Notes: 'Excludes onsite Hokkaido + Sapporo accommodation tax.',
    },
    {
      BookingKey: 'S6_BROTHERS', StopID: 6, City: 'Sapporo', HotelName: 'THE GATE HOTEL Sapporo by HULIC',
      HotelNameJP: 'ザ・ゲートホテル札幌 by HULIC', AddressJP: '〒060-0003 北海道札幌市中央区北3条西3丁目1-44',
      MapCode: '9 522 396*17', PhoneJP: '+81 11-206-4588', RoomGroup: 'Brothers',
      RoomType: '26 m² Essential Twin (2 separate beds)', MealPlan: 'Room Only', Status: 'Waiting',
      Channel: 'JAPANiCAN / Official', MemberAccount: 'THE GATE HOTEL Free Member / JAPANiCAN', BookingRef: '',
      CheckIn: '2027-10-25', CheckOut: '2027-10-28', CheckInTime: '14:00', CheckOutTime: '11:00 (Early ~07:10)',
      PlannedJPY: 67350, ActualJPY: '', Currency: 'JPY', ActualSGD: '', DoubleBenchmarkJPY: '',
      PaymentTiming: 'PayNow', PaymentMode: 'UOB Visa Signature', PaidBy: 'me',
      FreeCancelCutoff: 'TBD', SpecialRequests: 'Request same floor as Parents+Sister.',
      OnsiteTaxEstJPY: 1800, EmailTag: '', AttachmentURL: '', AttachmentName: '', FallbackUsed: 'FALSE',
      OfficialURL: 'https://www.japanican.com/hotel/japan/sapporo/the-gate-hotel-sapporo-by-hulic?checkIn=2027-10-25&los=3&adults=2&rooms=1&currencyCode=JPY',
      ParentNote: '26 m² Essential Twin.', Notes: '',
    },
    // Stop 7 — Hotel Gracery Ginza (3N, Oct 28-31) [Swappable 1-click <-> 7C Sotetsu Fresa]
    {
      BookingKey: 'S7_PARENTS', StopID: 7, City: 'Tokyo (Ginza)', HotelName: STOP7_PRESETS['7A'].hotelName,
      HotelNameJP: STOP7_PRESETS['7A'].hotelNameJP, AddressJP: STOP7_PRESETS['7A'].addressJP,
      MapCode: STOP7_PRESETS['7A'].mapCode, PhoneJP: STOP7_PRESETS['7A'].phoneJP, RoomGroup: 'Parents+Sister',
      RoomType: STOP7_PRESETS['7A'].parentsRoomType, MealPlan: 'Room Only', Status: 'WindowOpen',
      Channel: STOP7_PRESETS['7A'].channel, MemberAccount: STOP7_PRESETS['7A'].memberAccount, BookingRef: '',
      CheckIn: '2027-10-28', CheckOut: '2027-10-31', CheckInTime: '14:00', CheckOutTime: '11:00',
      PlannedJPY: STOP7_PRESETS['7A'].parentsPlannedJPY, ActualJPY: '', Currency: 'JPY', ActualSGD: '', DoubleBenchmarkJPY: '',
      PaymentTiming: 'PayAtProperty', PaymentMode: 'UOB Visa Signature', PaidBy: 'me',
      FreeCancelCutoff: '2027-10-26 23:59 JST', SpecialRequests: STOP7_PRESETS['7A'].specialRequests,
      OnsiteTaxEstJPY: 4156, EmailTag: '', AttachmentURL: '', AttachmentName: '', FallbackUsed: 'FALSE',
      OfficialURL: 'https://go-fujita-kanko.reservation.jp/en/hotels/fkg002/rooms?checkin_date=20271028&checkout_date=20271031&adults=3&rooms=1',
      ParentNote: STOP7_PRESETS['7A'].parentNote, Notes: 'Pending Sister decision on 7C Sotetsu Fresa Connecting (use 1-click Stop 7 swapper anytime).',
    },
    {
      BookingKey: 'S7_BROTHERS', StopID: 7, City: 'Tokyo (Ginza)', HotelName: STOP7_PRESETS['7A'].hotelName,
      HotelNameJP: STOP7_PRESETS['7A'].hotelNameJP, AddressJP: STOP7_PRESETS['7A'].addressJP,
      MapCode: STOP7_PRESETS['7A'].mapCode, PhoneJP: STOP7_PRESETS['7A'].phoneJP, RoomGroup: 'Brothers',
      RoomType: STOP7_PRESETS['7A'].brothersRoomType, MealPlan: 'Room Only', Status: 'WindowOpen',
      Channel: STOP7_PRESETS['7A'].channel, MemberAccount: STOP7_PRESETS['7A'].memberAccount, BookingRef: '',
      CheckIn: '2027-10-28', CheckOut: '2027-10-31', CheckInTime: '14:00', CheckOutTime: '11:00',
      PlannedJPY: STOP7_PRESETS['7A'].brothersPlannedJPY, ActualJPY: '', Currency: 'JPY', ActualSGD: '', DoubleBenchmarkJPY: STOP7_PRESETS['7A'].brothersDoubleBenchmarkJPY,
      PaymentTiming: 'PayAtProperty', PaymentMode: 'UOB Visa Signature', PaidBy: 'me',
      FreeCancelCutoff: '2027-10-26 23:59 JST', SpecialRequests: 'Mode 2 Tokyo Twin upgrade absorbed 50/50 strictly by 2 Brothers.',
      OnsiteTaxEstJPY: 3526, EmailTag: '', AttachmentURL: '', AttachmentName: '', FallbackUsed: 'FALSE',
      OfficialURL: 'https://go-fujita-kanko.reservation.jp/en/hotels/fkg002/rooms?checkin_date=20271028&checkout_date=20271031&adults=2&rooms=1',
      ParentNote: '23 m² Standard Twin.', Notes: 'Matching Double benchmark: ¥92,760 (Twin premium ¥24,780 split by Brothers).',
    },
  ];

  // =========================================================================
  // PRE-SEEDED FLIGHTS (EXACT SQ/ANA MULTI-CITY) + SELF-DRIVE + HOKUTO TRAIN
  // =========================================================================
  const DEFAULT_FLIGHTS_TRANSPORT = [
    {
      LegID: 'FLT_1', Type: 'IntlFlight', Route: 'Singapore (SIN) → Tokyo (HND)', Date: '2027-10-15',
      DepTime: '13:55 SGT', ArrTime: '21:55 JST', CarrierOrVendor: 'Singapore Airlines',
      FlightOrModel: 'SQ 634 · A350-900 (7h 00m)', TerminalOrPickup: 'Changi Terminal 2',
      Dropoff: 'Haneda Terminal 3 → Shuttle/Keikyu to T2 (~15m)', PNR: '', Status: 'WindowOpen',
      BaggageOrLuggage: '25 kg checked / adult', SeatOrOptions: 'Free standard seat selection · 1,647 KrisFlyer mi/adult',
      PaidBy: 'me', PaymentMode: "UOB Lady's Card", CostCurrency: 'SGD', CostAmount: 6997.50, CostSGD: 6997.50,
      EmailTag: '', AttachmentURL: '', ParentNote: 'Non-stop Singapore Airlines afternoon flight to Haneda. Easy transfer from T3 to our T2 airport hotel.',
      Notes: 'Multi-city Economy Value total for 5 adults (S$1,399.50/adult; S$2,799 for 2 adults; quoted 10 Nov 2026 19:12). Change S$70 + fare diff · Cancel S$200.',
    },
    {
      LegID: 'FLT_2', Type: 'DomFlight', Route: 'Tokyo (HND) → Sapporo (CTS)', Date: '2027-10-16',
      DepTime: '08:00 JST', ArrTime: '09:30 JST', CarrierOrVendor: 'ANA (Multi-city leg 2)',
      FlightOrModel: 'NH 53 · Boeing 777-200 (1h 30m)', TerminalOrPickup: 'Haneda Terminal 2 (Hotel lobby level!)',
      Dropoff: 'New Chitose Domestic Terminal (T-D)', PNR: '', Status: 'WindowOpen',
      BaggageOrLuggage: '25 kg checked / adult', SeatOrOptions: 'Partner airline seat fees may apply · 0 KrisFlyer miles',
      PaidBy: 'me', PaymentMode: "UOB Lady's Card", CostCurrency: 'SGD', CostAmount: 0, CostSGD: 0,
      EmailTag: '', AttachmentURL: '', ParentNote: 'Quick morning hop from Terminal 2 (same building as our hotel!) straight to Sapporo New Chitose by 09:30.',
      Notes: 'Included in multi-city Economy Value fare (FLT_1). Walk out of Haneda Excel directly to ANA T2 check-in by 06:50.',
    },
    {
      LegID: 'FLT_3', Type: 'DomFlight', Route: 'Sapporo (CTS) → Tokyo (HND)', Date: '2027-10-28',
      DepTime: '09:30 JST', ArrTime: '11:10 JST', CarrierOrVendor: 'ANA (Multi-city leg 3)',
      FlightOrModel: 'NH 54 · Boeing 787-9 (1h 40m)', TerminalOrPickup: 'New Chitose Domestic Terminal (T-D)',
      Dropoff: 'Haneda Terminal 2', PNR: '', Status: 'WindowOpen',
      BaggageOrLuggage: '2 pieces (⚠️ weight not stated — confirm 23 kg/pc or 25 kg total)', SeatOrOptions: 'Partner airline seat fees may apply · 0 KrisFlyer miles',
      PaidBy: 'me', PaymentMode: "UOB Lady's Card", CostCurrency: 'SGD', CostAmount: 0, CostSGD: 0,
      EmailTag: '', AttachmentURL: '', ParentNote: 'Morning flight back to Tokyo Haneda T2 — take the ~07:15 JR Rapid Airport train from Sapporo Station (~37 min).',
      Notes: 'Included in multi-city Economy Value fare (FLT_1). Verify 2-piece baggage weight rule with SQ/ANA before departure.',
    },
    {
      LegID: 'FLT_4', Type: 'IntlFlight', Route: 'Tokyo (HND) → Singapore (SIN)', Date: '2027-10-31',
      DepTime: '16:40 JST', ArrTime: '23:20 SGT', CarrierOrVendor: 'Singapore Airlines (Multi-city leg 4)',
      FlightOrModel: 'SQ 633 · A350-900 (7h 40m)', TerminalOrPickup: 'Haneda Terminal 3 (depart Ginza ~13:30)',
      Dropoff: 'Singapore Changi Airport', PNR: '', Status: 'WindowOpen',
      BaggageOrLuggage: '25 kg checked / adult', SeatOrOptions: 'Free standard seat selection · 1,647 KrisFlyer mi/adult',
      PaidBy: 'me', PaymentMode: "UOB Lady's Card", CostCurrency: 'SGD', CostAmount: 0, CostSGD: 0,
      EmailTag: '', AttachmentURL: '', ParentNote: 'Afternoon flight home from Haneda T3 — leisurely final morning in Ginza before heading to the airport.',
      Notes: 'Included in multi-city Economy Value fare (FLT_1). Total KrisFlyer earned: 3,294 mi/adult (1,647 × 2 SQ legs).',
    },
    {
      LegID: 'CAR_1', Type: 'RentalCar', Route: 'CTS Airport → Furano → Noboribetsu → Lake Toya → Hakodate', Date: '2027-10-16',
      DepTime: '10:30 JST (Oct 16)', ArrTime: '15:00 JST (Oct 22)', CarrierOrVendor: 'Toyota Rent a Car (JP Website · 20% Off)',
      FlightOrModel: 'W3 / W4 8-Seater MPV (Noah / Voxy / Alphard — 5 adults + 5 suitcases)', TerminalOrPickup: 'New Chitose Airport Poplar/Suzuran Branch (free shuttle from T-D)',
      Dropoff: 'Hakodate Station / Hakodate Airport Branch (One-way drop)', PNR: '', Status: 'Waiting',
      BaggageOrLuggage: '5 large suitcases + daypacks (fold 3rd row! Do NOT book 5-seat SUV)', SeatOrOptions: 'ETC Card + 7-Day Hokkaido Expressway Pass (HEP) · Request Studless Winter Tires (mid/late Oct Furano/mountain passes) · Full CDW + NOC waiver',
      PaidBy: 'me', PaymentMode: 'UOB Visa Signature', CostCurrency: 'JPY', CostAmount: 115000, CostSGD: 930.65,
      EmailTag: '', AttachmentURL: '', ParentNote: 'Spacious 8-seater Toyota MPV with plenty of legroom and trunk space for our scenic 7-day Hokkaido autumn road trip from New Chitose to Hakodate.',
      Notes: 'MUST book on JP website (rent.toyota.co.jp) for 20% off — opens 6 months ahead on Apr 16, 2027 (Apr 15 23:00 SGT). Parents/siblings rental car contribution = S$0 (covered by Me).',
    },
    {
      LegID: 'TRN_1', Type: 'Train', Route: 'Hakodate Station → Sapporo Station', Date: '2027-10-25',
      DepTime: '10:05 JST (est.)', ArrTime: '13:50 JST (est.)', CarrierOrVendor: 'JR Hokkaido · Limited Express Hokuto',
      FlightOrModel: 'Limited Express Hokuto (~3h 45m – 4h · Reserved Seats)', TerminalOrPickup: 'JR Hakodate Station (4 min walk from TOKYU STAY)',
      Dropoff: 'JR Sapporo Station (4 min walk to THE GATE HOTEL)', PNR: '', Status: 'Waiting',
      BaggageOrLuggage: 'Book oversized luggage / rear-row seats for 5 suitcases', SeatOrOptions: 'Reserve 1 month prior (Sep 25, 2027 10:00 JST / 09:00 SGT) on JR-EAST Train Reservation (Eki-net)',
      PaidBy: 'me', PaymentMode: 'UOB Visa Signature', CostCurrency: 'JPY', CostAmount: 47200, CostSGD: 381.97,
      EmailTag: '', AttachmentURL: '', ParentNote: 'Scenic coastal express train straight from Hakodate to Sapporo — sit back, enjoy ekiben lunch boxes, and no highway driving.',
      Notes: 'Est. ¥9,440/adult × 5 = ¥47,200 (check Eki-net Tokudane 30–40% early discount!).',
    },
  ];

  // =========================================================================
  // 17-DAY ITINERARY SEED (Flight-Aligned + Mid/Late-Oct Sunset Times + MapCodes)
  // =========================================================================
  const DEFAULT_ITINERARY = [
    { Day: 1, Date: '2027-10-15', Location: 'Singapore → Tokyo (Haneda T2)', HotelStopID: 1, SunsetJST: '17:04 JST', CheckInOut: 'Check-in ~23:00 (Haneda Excel T2)', MealTimings: 'SQ 634 inflight meal; late-night conbini at Haneda T2', Activities: 'Fly SQ 634 (SIN 13:55 → HND T3 21:55). Transfer T3 → T2 (~15 min). Overnight at Haneda Excel.', StopsJSON: JSON.stringify([{ name: 'Changi Airport Terminal 2 (SQ 634)', time: '13:55', category: 'transit', mapsQuery: 'Changi Airport Terminal 2' }, { name: 'Haneda Airport Terminal 3 Arrival', time: '21:55', category: 'transit', mapsQuery: 'Haneda Airport Terminal 3' }, { name: 'Haneda Excel Hotel Tokyu (Terminal 2)', time: '23:00', category: 'hotel', mapsQuery: 'Haneda Excel Hotel Tokyu' }]), ReservationTarget: 'Notify Haneda Excel of ~23:00 arrival', ResWindowDate: '2027-10-01', ResStatus: 'Pending', ResRef: '', DriveLegMapCode: 'T3→T2 Free Shuttle / Keikyu', ParkingNotes: 'No car yet', Notes: 'Keep overnight essentials in 1 carry-on so large suitcases stay zipped.' },
    { Day: 2, Date: '2027-10-16', Location: 'Haneda → CTS → Furano / Biei', HotelStopID: 2, SunsetJST: '16:40 JST', CheckInOut: 'Out ~06:45 · In ~15:00 (La Vista Furano)', MealTimings: 'Early airport breakfast T2; Furano lunch; Yonaki Soba 21:30', Activities: 'Fly NH 53 (HND 08:00 → CTS 09:30). Pick up Toyota MPV at CTS (~10:30). Scenic drive to Furano (~2h 15m). Afternoon Ningle Terrace (lit up at ~16:40 sunset!).', StopsJSON: JSON.stringify([{ name: 'New Chitose Airport Toyota Rent a Car', time: '10:30', category: 'transit', mapsQuery: 'Toyota Rent a Car New Chitose Airport' }, { name: 'La Vista Furano Hills', time: '14:30', category: 'hotel', mapsQuery: 'La Vista Furano Hills' }, { name: 'Ningle Terrace (lit up at dusk)', time: '16:15', category: 'sight', mapsQuery: 'Ningle Terrace Furano' }]), ReservationTarget: 'Furano Dinner (Kumagera / Yuiga Doxon)', ResWindowDate: '2027-09-15', ResStatus: 'Pending', ResRef: '', DriveLegMapCode: 'CTS → Furano · ~2h 15m (120 km) · MapCode 349 032 238*72', ParkingNotes: 'La Vista Furano parking ¥1,000/nt', Notes: 'Early 09:30 CTS arrival gives generous daylight before 16:40 sunset!' },
    { Day: 3, Date: '2027-10-17', Location: 'Furano / Biei Loop', HotelStopID: 2, SunsetJST: '16:38 JST', CheckInOut: 'Stay Night 2/2 (La Vista Furano)', MealTimings: 'La Vista Seafood Breakfast Buffet 06:30–09:30', Activities: 'Biei Patchwork Road loop, Shirogane Blue Pond & Shirahige Falls (autumn koyo!), Shikisai-no-Oka, Farm Tomita, Furano Cheese Factory. Rooftop onsen + private bath.', StopsJSON: JSON.stringify([{ name: 'Shirogane Blue Pond', time: '09:30', category: 'sight', mapsQuery: 'Shirogane Blue Pond Biei' }, { name: 'Shirahige Waterfall', time: '10:30', category: 'sight', mapsQuery: 'Shirahige Waterfall Biei' }, { name: 'Shikisai-no-Oka', time: '12:00', category: 'sight', mapsQuery: 'Shikisai-no-Oka Biei' }, { name: 'Farm Tomita', time: '14:00', category: 'sight', mapsQuery: 'Farm Tomita Nakafurano' }, { name: 'Furano Cheese Factory', time: '15:30', category: 'food', mapsQuery: 'Furano Cheese Factory' }]), ReservationTarget: 'Biei lunch (Junpei / Cafe) or Furano dinner', ResWindowDate: '2027-09-15', ResStatus: 'Pending', ResRef: '', DriveLegMapCode: 'Blue Pond: 349 568 888*00 · Shirahige: 796 182 604*66', ParkingNotes: 'Blue Pond ¥500 parking', Notes: 'Start early — outdoor koyo light fades fast after 16:00.' },
    { Day: 4, Date: '2027-10-18', Location: 'Furano → Noboribetsu', HotelStopID: 3, SunsetJST: '16:43 JST', CheckInOut: 'Out 09:30 · In 15:00 (Tamanoyu)', MealTimings: 'Hotel BF · Kaiseki Dinner seating ~18:00/18:30 (Tamanoyu)', Activities: 'Drive Furano → Noboribetsu (~3h 15m via Doto/Doo Expressway). Check into Tamanoyu by 15:00. Walk Jigokudani (Hell Valley) & Oyunuma Natural Footbath before 16:43 sunset. Robata Kaiseki dinner + milky sulfur onsen.', StopsJSON: JSON.stringify([{ name: 'Takinoya Bekkan Tamanoyu', time: '14:30', category: 'hotel', mapsQuery: 'Takinoya Bekkan Tamanoyu Noboribetsu' }, { name: 'Jigokudani (Hell Valley)', time: '15:15', category: 'sight', mapsQuery: 'Noboribetsu Jigokudani Hell Valley' }, { name: 'Oyunuma River Natural Footbath', time: '16:00', category: 'sight', mapsQuery: 'Oyunuma River Natural Footbath Noboribetsu' }]), ReservationTarget: 'Tamanoyu Kaiseki dinner seating & dietary notes', ResWindowDate: '2027-09-18', ResStatus: 'Pending', ResRef: '', DriveLegMapCode: 'Furano → Noboribetsu · ~3h 15m (210 km) · MapCode 603 288 308*44', ParkingNotes: 'Tamanoyu free onsite parking', Notes: 'Must arrive before 17:30 for kaiseki dinner service.' },
    { Day: 5, Date: '2027-10-19', Location: 'Noboribetsu (Relax / Upopoy)', HotelStopID: 3, SunsetJST: '16:41 JST', CheckInOut: 'Stay Night 2/2 (Tamanoyu)', MealTimings: 'Ryokan Japanese Breakfast · Night 2 Kaiseki Dinner', Activities: 'Unrushed onsen & koyo day. Optional: Upopoy (National Ainu Museum & Park, ~35 min drive) or Noboribetsu Date Jidaimura (Ninja Village) + Onsen street stroll. Evening private sulfur bath.', StopsJSON: JSON.stringify([{ name: 'Upopoy National Ainu Museum & Park', time: '10:30', category: 'sight', mapsQuery: 'Upopoy National Ainu Museum Shiraoi' }, { name: 'Noboribetsu Onsen Gokuraku Shopping Street', time: '15:00', category: 'sight', mapsQuery: 'Gokuraku Shopping Street Noboribetsu' }]), ReservationTarget: 'Upopoy performance / museum tickets (optional)', ResWindowDate: '2027-09-20', ResStatus: 'Pending', ResRef: '', DriveLegMapCode: 'Upopoy: 603 200 112*74 (~35 min each way)', ParkingNotes: 'Upopoy ¥500 parking', Notes: 'Great low-pace recovery day for Parents.' },
    { Day: 6, Date: '2027-10-20', Location: 'Noboribetsu → Lake Toya', HotelStopID: 4, SunsetJST: '16:41 JST', CheckInOut: 'Out 10:00 · In 15:00 (Nonokaze Club)', MealTimings: 'Ryokan BF · Nonokaze Le Vent Buffet Dinner ~18:00', Activities: 'Short scenic drive to Lake Toya (~1 hr via Orofure Pass — epic autumn colors!). Lakeside café lunch, Silo Observatory, check into Nonokaze Club. 9F infinity onsen, buffet dinner, and 20:45 Lake Toya evening fireworks!', StopsJSON: JSON.stringify([{ name: 'Silo Observatory (Lake Toya Panorama)', time: '12:30', category: 'sight', mapsQuery: 'Silo Observatory Lake Toya' }, { name: 'The Lake View Toya Nonokaze Resort', time: '15:00', category: 'hotel', mapsQuery: 'The Lake View Toya Nonokaze Resort' }, { name: 'Lake Toya Long-Run Fireworks (20:45)', time: '20:45', category: 'sight', mapsQuery: 'Lake Toya Onsen Promenade' }]), ReservationTarget: 'Confirm Oct 20–21 fireworks schedule (runs Apr–Oct 31!)', ResWindowDate: '2027-09-20', ResStatus: 'Pending', ResRef: '', DriveLegMapCode: 'Noboribetsu → Toya · ~1h 00m (55 km) · MapCode 321 519 422*03', ParkingNotes: 'Nonokaze free outdoor/valet parking', Notes: 'Orofure Pass peak koyo is typically mid-October!' },
    { Day: 7, Date: '2027-10-21', Location: 'Lake Toya', HotelStopID: 4, SunsetJST: '16:40 JST', CheckInOut: 'Stay Night 2/2 (Nonokaze Club)', MealTimings: 'Nonokaze Breakfast · Night 2 Le Vent Buffet Dinner', Activities: 'Usuzan Ropeway (volcanic crater + Lake Toya vista), Showa Shinzan, Lake Toya sightseeing cruise or lakeside walk, Lake Hill Farm gelato. Evening onsen & fireworks.', StopsJSON: JSON.stringify([{ name: 'Usuzan Ropeway & Showa Shinzan', time: '09:30', category: 'sight', mapsQuery: 'Usuzan Ropeway Hokkaido' }, { name: 'Lake Hill Farm Gelato', time: '13:30', category: 'food', mapsQuery: 'Lake Hill Farm Toyako' }, { name: 'Lake Toya Lakeside Sculpture Walk', time: '15:00', category: 'sight', mapsQuery: 'Toyako Gurutto Sculpture Park' }]), ReservationTarget: 'None required (check ropeway wind status)', ResWindowDate: '', ResStatus: 'Not Needed', ResRef: '', DriveLegMapCode: 'Usuzan Ropeway: 321 433 655*30 (~12 min from hotel)', ParkingNotes: 'Ropeway parking ¥500', Notes: 'Enjoy calm lake morning reflections right from the 56 m² Club rooms.' },
    { Day: 8, Date: '2027-10-22', Location: 'Lake Toya → Hakodate (Return Car)', HotelStopID: 5, SunsetJST: '16:41 JST', CheckInOut: 'Out 10:00 · In 15:00 (TOKYU STAY)', MealTimings: 'Nonokaze BF · Lucky Pierrot / Hakodate seafood dinner', Activities: 'Drive Lake Toya → Hakodate (~2h 30m). Drop luggage at TOKYU STAY Hakodate, refuel & return Toyota MPV in Hakodate (~15:00). Take Mt. Hakodate Ropeway before sunset (~16:15) for twilight + million-dollar night view!', StopsJSON: JSON.stringify([{ name: 'TOKYU STAY Hakodate-Asaichi Akari no Yu', time: '14:00', category: 'hotel', mapsQuery: 'Tokyu Stay Hakodate Asaichi Akari no Yu' }, { name: 'Toyota Rent a Car Hakodate Drop-off', time: '15:00', category: 'transit', mapsQuery: 'Toyota Rent a Car Hakodate Station' }, { name: 'Mt. Hakodate Ropeway (Twilight & Night View)', time: '16:10', category: 'sight', mapsQuery: 'Mt. Hakodate Ropeway' }]), ReservationTarget: 'Hakodate Izakaya / Uni Murakami dinner', ResWindowDate: '2027-09-01', ResStatus: 'Pending', ResRef: '', DriveLegMapCode: 'Toya → Hakodate · ~2h 30m (165 km) · MapCode 86 072 197*25', ParkingNotes: 'Return car — no overnight Hakodate parking needed!', Notes: 'Mid-trip laundry night using TOKYU STAY in-room washer-dryers!' },
    { Day: 9, Date: '2027-10-23', Location: 'Hakodate (Market, Motomachi, Bay)', HotelStopID: 5, SunsetJST: '16:40 JST', CheckInOut: 'Stay Night 2/3 (TOKYU STAY)', MealTimings: 'Hakodate Morning Market kaisen-don BF (right outside hotel!)', Activities: 'Hakodate Morning Market (fresh uni/ikura/crab & squid fishing), Kanemori Red Brick Warehouses, Motomachi Historic District & Hachiman-zaka slope, Goryokaku Tower (optional).', StopsJSON: JSON.stringify([{ name: 'Hakodate Morning Market (Asaichi)', time: '08:00', category: 'food', mapsQuery: 'Hakodate Morning Market' }, { name: 'Kanemori Red Brick Warehouse', time: '10:30', category: 'sight', mapsQuery: 'Kanemori Red Brick Warehouse Hakodate' }, { name: 'Motomachi & Hachiman-zaka Slope', time: '13:30', category: 'sight', mapsQuery: 'Hachiman-zaka Slope Hakodate' }, { name: 'Goryokaku Tower', time: '15:30', category: 'sight', mapsQuery: 'Goryokaku Tower Hakodate' }]), ReservationTarget: 'Uni Murakami / Kantaro Sushi / Kikuyo Shokudo', ResWindowDate: '2027-09-01', ResStatus: 'Pending', ResRef: '', DriveLegMapCode: 'Tram / Walking day (no car)', ParkingNotes: 'N/A', Notes: 'Use IC card (Apple Wallet Suica) on Hakodate streetcars.' },
    { Day: 10, Date: '2027-10-24', Location: 'Hakodate · Onuma Park Day Trip', HotelStopID: 5, SunsetJST: '16:38 JST', CheckInOut: 'Stay Night 3/3 (TOKYU STAY)', MealTimings: 'Morning Market / Café · Hakodate Shio Ramen', Activities: 'Easy 25-min JR train to Onuma Quasi-National Park (peak autumn foliage around Mt. Komagatake & island bridges!). Flat lakeside walking loop or boat cruise. Return to Hakodate for final seafood dinner.', StopsJSON: JSON.stringify([{ name: 'Onuma Quasi-National Park', time: '09:30', category: 'sight', mapsQuery: 'Onuma Quasi-National Park Hokkaido' }, { name: 'Daimon Yokocho / Hakodate Ramen', time: '18:00', category: 'food', mapsQuery: 'Hakodate Hikari no Yatai Daimon Yokocho' }]), ReservationTarget: 'Optional: Hakodate final dinner reservation', ResWindowDate: '2027-09-15', ResStatus: 'Pending', ResRef: '', DriveLegMapCode: 'JR Hakodate → Onuma-Koen (~25 min)', ParkingNotes: 'N/A', Notes: 'Flat, parent-friendly scenic bridges.' },
    { Day: 11, Date: '2027-10-25', Location: 'Hakodate → Sapporo (Hokuto Train)', HotelStopID: 6, SunsetJST: '16:33 JST', CheckInOut: 'Out 09:30 · In 14:30 (THE GATE HOTEL)', MealTimings: 'Ekiben train lunch · Sapporo Soup Curry / Jingisukan dinner', Activities: 'Board Limited Express Hokuto from JR Hakodate (~4 hr scenic coastal train, no driving!). Arrive JR Sapporo Station, 4-min underground walk to THE GATE HOTEL Sapporo. Evening Odori / Susukino stroll.', StopsJSON: JSON.stringify([{ name: 'JR Hakodate Station (Ltd Exp Hokuto)', time: '10:05', category: 'transit', mapsQuery: 'Hakodate Station' }, { name: 'THE GATE HOTEL Sapporo by HULIC', time: '14:30', category: 'hotel', mapsQuery: 'THE GATE HOTEL Sapporo by HULIC' }, { name: 'Susukino / Tanukikoji Shopping Arcade', time: '17:30', category: 'food', mapsQuery: 'Tanukikoji Shopping Street Sapporo' }]), ReservationTarget: 'JR Hokuto seats (opens Sep 25, 10:00 JST) + Sapporo Dinner (Suage / Daruma / Nemuro Hanamaru)', ResWindowDate: '2027-09-25', ResStatus: 'Pending', ResRef: '', DriveLegMapCode: 'JR Limited Express Hokuto (~3h 45m)', ParkingNotes: 'N/A', Notes: 'Use Takkyubin luggage forwarding from Hakodate if you prefer hands-free train boarding.' },
    { Day: 12, Date: '2027-10-26', Location: 'Sapporo · Otaru & Yoichi Day Trip', HotelStopID: 6, SunsetJST: '16:32 JST', CheckInOut: 'Stay Night 2/3 (THE GATE HOTEL)', MealTimings: 'Otaru Sankaku Market seafood · LeTAO cheesecake', Activities: 'JR Rapid Airport train to Otaru (~35 min). Otaru Canal, Sakaimachi Street, Music Box Museum, LeTAO Main Store, and optional Nikka Whisky Yoichi Distillery (book free tour 1–2 mo ahead!). Evening canal gas lamps at ~16:32 sunset.', StopsJSON: JSON.stringify([{ name: 'Nikka Whisky Yoichi Distillery', time: '10:00', category: 'sight', mapsQuery: 'Nikka Whisky Yoichi Distillery' }, { name: 'Otaru Sankaku Market', time: '12:30', category: 'food', mapsQuery: 'Sankaku Market Otaru' }, { name: 'Otaru Music Box Museum & LeTAO Main Store', time: '14:30', category: 'sight', mapsQuery: 'Otaru Music Box Museum' }, { name: 'Otaru Canal (Dusk Illumination)', time: '16:30', category: 'sight', mapsQuery: 'Otaru Canal Hokkaido' }]), ReservationTarget: 'Nikka Whisky Yoichi Distillery Free Guided Tour (strict reservation!)', ResWindowDate: '2027-09-01', ResStatus: 'Pending', ResRef: '', DriveLegMapCode: 'JR Sapporo → Otaru (~35m) → Yoichi (~25m)', ParkingNotes: 'N/A', Notes: 'Yoichi tour slots book out fast — set reminder ~1–2 months ahead!' },
    { Day: 13, Date: '2027-10-27', Location: 'Sapporo Peak-Colour Day', HotelStopID: 6, SunsetJST: '16:30 JST', CheckInOut: 'Stay Night 3/3 (THE GATE HOTEL)', MealTimings: 'Nijo Market seafood · Sapporo Crab / Kaitenzushi feast', Activities: 'Peak golden autumn day: Hokkaido University Ginkgo Avenue (Ichonamiki — peak late Oct!), Nakajima Park, Odori Park, Nijo Market, and Mt. Moiwa Ropeway night view (arrive before 16:30 sunset).', StopsJSON: JSON.stringify([{ name: 'Hokkaido University Ginkgo Avenue', time: '09:00', category: 'sight', mapsQuery: 'Hokkaido University Ginkgo Avenue Sapporo' }, { name: 'Nijo Market', time: '11:30', category: 'food', mapsQuery: 'Nijo Market Sapporo' }, { name: 'Odori Park & Sapporo TV Tower', time: '13:30', category: 'sight', mapsQuery: 'Odori Park Sapporo' }, { name: 'Mt. Moiwa Ropeway Night View', time: '16:15', category: 'sight', mapsQuery: 'Mt. Moiwa Ropeway Sapporo' }]), ReservationTarget: 'Sapporo farewell dinner (Crab / Nemuro Hanamaru / Kaiseki)', ResWindowDate: '2027-09-20', ResStatus: 'Pending', ResRef: '', DriveLegMapCode: 'Subway / Walking + Moiwa Ropeway', ParkingNotes: 'N/A', Notes: 'Pack bags tonight for early ~07:15 airport train tomorrow!' },
    { Day: 14, Date: '2027-10-28', Location: 'Sapporo (CTS) → Tokyo (Ginza)', HotelStopID: 7, SunsetJST: '16:48 JST', CheckInOut: 'Out ~07:05 · In 14:00 (Ginza Hotel)', MealTimings: 'CTS breakfast/snacks · Ginza lunch & dinner', Activities: 'Take ~07:15 JR Rapid Airport from JR Sapporo to CTS (~37 min). Fly NH 54 (CTS 09:30 → HND T2 11:10). Transfer to Ginza (~35 min), drop bags at hotel, afternoon Ginza shopping & dining.', StopsJSON: JSON.stringify([{ name: 'JR Sapporo → New Chitose Airport (NH 54)', time: '07:15', category: 'transit', mapsQuery: 'New Chitose Airport Domestic Terminal' }, { name: 'Haneda Airport Terminal 2 Arrival', time: '11:10', category: 'transit', mapsQuery: 'Haneda Airport Terminal 2' }, { name: 'Hotel Gracery Ginza (or Sotetsu Fresa)', time: '12:30', category: 'hotel', mapsQuery: 'Hotel Gracery Ginza Tokyo' }, { name: 'Ginza Six & Chuo-dori Stroll', time: '14:30', category: 'sight', mapsQuery: 'GINZA SIX Tokyo' }]), ReservationTarget: 'Tokyo Night 1 Dinner (Tabelog / TableCheck 1–2 mo ahead)', ResWindowDate: '2027-09-01', ResStatus: 'Pending', ResRef: '', DriveLegMapCode: 'CTS→HND (NH 54) · HND→Ginza (~35 min taxi/train)', ParkingNotes: 'No car in Tokyo', Notes: 'Confirm NH 54 2-piece baggage weight limit before check-in.' },
    { Day: 15, Date: '2027-10-29', Location: 'Tokyo (Free Day 1)', HotelStopID: 7, SunsetJST: '16:47 JST', CheckInOut: 'Stay Night 2/3 (Ginza)', MealTimings: 'Tsukiji Outer Market / Tokyo dining', Activities: 'Free Tokyo day — ideas: Tsukiji Outer Market (10 min walk from Ginza!), Shibuya Sky / Meiji Shrine / Harajuku, or Imperial Palace East Gardens & Tokyo Station Character Street.', StopsJSON: JSON.stringify([{ name: 'Tsukiji Outer Market', time: '08:30', category: 'food', mapsQuery: 'Tsukiji Outer Market Tokyo' }, { name: 'Tokyo Free Day (Sync from Brother Wanderlog)', time: '11:00', category: 'sight', mapsQuery: 'Ginza Tokyo' }]), ReservationTarget: 'Hard-to-book Tokyo restaurant / Shibuya Sky (4 weeks prior)', ResWindowDate: '2027-09-29', ResStatus: 'Pending', ResRef: '', DriveLegMapCode: 'Tokyo Metro / JR (Apple Wallet Suica)', ParkingNotes: 'N/A', Notes: 'Import Brother’s Wanderlog stops directly into Days 15–16!' },
    { Day: 16, Date: '2027-10-30', Location: 'Tokyo (Free Day 2)', HotelStopID: 7, SunsetJST: '16:46 JST', CheckInOut: 'Stay Night 3/3 (Ginza)', MealTimings: 'Tokyo farewell dinner (Yakiniku / Sushi / Tonkatsu)', Activities: 'Free Tokyo day — last-minute shopping (Ginza Itoya, Uniqlo Flagship, Don Quijote, tax-free pharmacies), Asakusa / teamLab / Yanaka, and family farewell dinner.', StopsJSON: JSON.stringify([{ name: 'Ginza Uniqlo Flagship & Itoya', time: '10:30', category: 'sight', mapsQuery: 'UNIQLO TOKYO Ginza' }, { name: 'Tokyo Farewell Family Dinner', time: '18:30', category: 'food', mapsQuery: 'Ginza Tokyo' }]), ReservationTarget: 'Farewell family dinner (5 pax — book 1–2 mo ahead)', ResWindowDate: '2027-09-01', ResStatus: 'Pending', ResRef: '', DriveLegMapCode: 'Tokyo Metro / Walking', ParkingNotes: 'N/A', Notes: 'Weigh suitcases tonight (25 kg limit per adult on SQ 633).' },
    { Day: 17, Date: '2027-10-31', Location: 'Tokyo (HND T3) → Singapore', HotelStopID: 7, SunsetJST: '16:45 JST', CheckInOut: 'Out 11:00 (store bags until ~13:30)', MealTimings: 'Relaxed Ginza lunch · Haneda T3 duty-free snacks', Activities: 'Check out 11:00, final Ginza coffee/lunch, depart for Haneda T3 by ~13:30 (Limousine Bus or Asakusa Line / Monorail). Fly SQ 633 (HND T3 16:40 → SIN 23:20). Home sweet home!', StopsJSON: JSON.stringify([{ name: 'Depart Ginza for Haneda Terminal 3', time: '13:30', category: 'transit', mapsQuery: 'Haneda Airport Terminal 3' }, { name: 'SQ 633 Depart Haneda T3 → Singapore', time: '16:40', category: 'transit', mapsQuery: 'Haneda Airport Terminal 3' }]), ReservationTarget: 'Airport Limousine Bus / Jumbo Taxi (5 pax + 5 suitcases)', ResWindowDate: '2027-10-01', ResStatus: 'Pending', ResRef: '', DriveLegMapCode: 'Ginza → Haneda T3 (~30–40 min)', ParkingNotes: 'N/A', Notes: 'Consider pre-booking 1 Alphard/HiAce airport transfer for 5 adults + 5 full suitcases to Haneda T3!' },
  ];

  // =========================================================================
  // PRE-SEEDED READINESS CHECKLIST (Accounts, Docs, Driving, Tech, Packing)
  // =========================================================================
  const DEFAULT_CHECKLIST = [
    { TaskID: 'CHK_01', Phase: 'Pre-Booking Accounts', Category: 'Accounts', Title: 'Register Free Tokyu Comfort Members (Stop 1 Haneda Excel)', Owner: 'me', DueDate: '2027-01-15', Status: 'Todo', LinkOrRef: 'https://www.tokyuhotels.co.jp/en/comfort/', Notes: 'Needed before Stop 1 Oct 2027 window opens' },
    { TaskID: 'CHK_02', Phase: 'Pre-Booking Accounts', Category: 'Accounts', Title: "Register Free Dormy's Member (Stop 2 La Vista Furano)", Owner: 'me', DueDate: '2026-12-15', Status: 'Todo', LinkOrRef: 'https://dormy-hotels.com/', Notes: 'Open NOW for Oct 2027 — check member discount' },
    { TaskID: 'CHK_03', Phase: 'Pre-Booking Accounts', Category: 'Accounts', Title: 'Register Free Noguchi Kanko N Point (-5% Stop 4 Nonokaze)', Owner: 'me', DueDate: '2027-02-01', Status: 'Todo', LinkOrRef: 'https://book.noguchi-g.com/', Notes: 'Verified 5% off across both 2p & 3p Club rooms' },
    { TaskID: 'CHK_04', Phase: 'Pre-Booking Accounts', Category: 'Accounts', Title: 'Register Free Tokyu Stay Member (-10% Stop 5 Hakodate)', Owner: 'me', DueDate: '2027-02-01', Status: 'Todo', LinkOrRef: 'https://www.tokyustay.co.jp/en/', Notes: 'Beats JAPANiCAN by -¥5,000+ on Brothers room' },
    { TaskID: 'CHK_05', Phase: 'Pre-Booking Accounts', Category: 'Accounts', Title: 'Register Free THE GATE HOTEL Member (-3% Stop 6 Sapporo)', Owner: 'me', DueDate: '2027-02-01', Status: 'Todo', LinkOrRef: 'https://www.gate-hotel.jp/en/sapporo/', Notes: 'Needed for 90-day Early Bird 31 m² Triple' },
    { TaskID: 'CHK_06', Phase: 'Pre-Booking Accounts', Category: 'Accounts', Title: 'Register Free THE FUJITA MEMBERS (Stop 7A Gracery) & Sotetsu Club (7C)', Owner: 'me', DueDate: '2026-12-15', Status: 'Todo', LinkOrRef: 'https://en.gracery.com/ginza/', Notes: 'Gracery Oct 2027 is OPEN NOW; Sotetsu Club ready if Sister picks 7C' },
    { TaskID: 'CHK_07', Phase: 'Pre-Booking Accounts', Category: 'Accounts', Title: 'Create Toyota Rent a Car JP Account (20% off JP site) + Eki-net Account', Owner: 'me', DueDate: '2027-03-15', Status: 'Todo', LinkOrRef: 'https://rent.toyota.co.jp/', Notes: 'Car window opens Apr 16, 2027 (6 mo ahead); Eki-net for Hokuto train' },
    { TaskID: 'CHK_08', Phase: '6–12 Months', Category: 'Docs', Title: 'Check Passport Validity for All 5 Travelers (Valid past Apr 2028)', Owner: 'all', DueDate: '2027-03-01', Status: 'Todo', LinkOrRef: '', Notes: 'Ensure ≥6 months validity beyond Oct 31, 2027' },
    { TaskID: 'CHK_09', Phase: '6–12 Months', Category: 'Finance', Title: 'Confirm SQ 634 / NH 53 / NH 54 / SQ 633 Multi-City Booking & Seats', Owner: 'me', DueDate: '2027-02-01', Status: 'Todo', LinkOrRef: 'https://www.singaporeair.com/', Notes: 'Check NH 54 2-piece baggage weight limit & group seating' },
    { TaskID: 'CHK_10', Phase: '1–3 Months', Category: 'Driving', Title: 'Apply 1949 Geneva Convention IDP (AA Singapore) for All Drivers', Owner: 'drivers', DueDate: '2027-08-15', Status: 'Todo', LinkOrRef: 'https://www.aas.com.sg/', Notes: 'CRITICAL: Japan ONLY accepts 1949 Geneva IDP (bring physical SG licence too!)' },
    { TaskID: 'CHK_11', Phase: '1–3 Months', Category: 'Insurance', Title: 'Buy Travel Insurance (Parents medical coverage + Rental Car Excess)', Owner: 'me', DueDate: '2027-08-31', Status: 'Todo', LinkOrRef: '', Notes: 'Verify pre-existing conditions coverage for Parents & rental excess coverage' },
    { TaskID: 'CHK_12', Phase: '1–3 Months', Category: 'Driving', Title: 'Confirm Toyota JP Booking: ETC Card, 7-Day HEP & Studless Winter Tires', Owner: 'me', DueDate: '2027-09-15', Status: 'Todo', LinkOrRef: 'https://rent.toyota.co.jp/', Notes: 'Mid/late-Oct snow/frost possible on Furano/Orofure mountain passes!' },
    { TaskID: 'CHK_13', Phase: 'Pre-Departure', Category: 'Connectivity', Title: 'Submit Visit Japan Web (Immigration & Customs QR for all 5 adults)', Owner: 'all', DueDate: '2027-10-08', Status: 'Todo', LinkOrRef: 'https://services.digital.go.jp/en/visit-japan-web/', Notes: 'Save offline QR screenshots before boarding SQ 634' },
    { TaskID: 'CHK_14', Phase: 'Pre-Departure', Category: 'Connectivity', Title: 'Buy Japan eSIMs & Top Up Apple Wallet Suica / PASMO Cards', Owner: 'all', DueDate: '2027-10-10', Status: 'Todo', LinkOrRef: '', Notes: 'Suica works seamlessly on Sapporo subway, Hakodate trams, Tokyo Metro & Haneda!' },
    { TaskID: 'CHK_15', Phase: 'Pre-Departure', Category: 'Docs', Title: 'Re-check All 7 Hotel Free-Cancel Cutoffs & Print/Save Confirmations', Owner: 'me', DueDate: '2027-10-01', Status: 'Todo', LinkOrRef: '', Notes: 'Verify late check-in (~23:00) for Haneda Excel & kaiseki dietary notes for Tamanoyu' },
  ];

  // =========================================================================
  // PURE CANONICAL BUDGET, PAYMENT-MODE & DUAL-LEDGER ENGINE
  // =========================================================================
  function round2(n) {
    return Math.round((Number(n) || 0) * 100) / 100;
  }

  function toNum(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : (fallback || 0);
  }

  /**
   * Computes canonical planned hotel baseline from the 14 HotelBookings rows,
   * preserving exact parity with picker_module.js Mode 2 + brothersAbsorbTokyoTwin.
   *
   * Rules:
   *  - Parents+Sister 3p room: 2/3 -> Parents Coverage (ALWAYS paid by Me); 1/3 -> Sibling Pool.
   *  - Brothers 2p room: 100% -> Sibling Pool.
   *  - Stop 7 Tokyo Twin (when brothersAbsorbTokyoTwin = true & DoubleBenchmarkJPY > 0):
   *      Sister pays matching Double per-sibling share: (DoubleBenchmark + 1/3 * ParentsRoom) / 3
   *      Each Brother absorbs 50% of (BrothersTwin - DoubleBenchmark) on top of Double share.
   *      Guarantees: sister + 2 * brother === siblingPool (exact to 1 JPY / 0.01 SGD).
   */
  function computePlannedHotels(hotelBookings, fxRate, brothersAbsorbTokyoTwin) {
    const fx = toNum(fxRate, 123.57) || 123.57;
    const absorb = String(brothersAbsorbTokyoTwin) !== 'false';
    const byStop = {};

    (hotelBookings || []).forEach((row) => {
      const sid = Number(row.StopID);
      if (!sid) return;
      if (!byStop[sid]) byStop[sid] = { stopId: sid, city: row.City, hotelName: row.HotelName, parents: null, brothers: null };
      if (String(row.RoomGroup).toLowerCase().includes('parent')) byStop[sid].parents = row;
      else byStop[sid].brothers = row;
    });

    const stops = [];
    let totalParentsCoverageJPY = 0;
    let totalMeHotelJPY = 0;
    let totalBro2HotelJPY = 0;
    let totalSisterHotelJPY = 0;
    let totalActualParentsJPY = 0;
    let totalActualMeJPY = 0;
    let totalActualBro2JPY = 0;
    let totalActualSisterJPY = 0;
    let totalOnsiteTaxJPY = 0;
    let bookedRoomCount = 0;
    let totalRoomCount = (hotelBookings || []).length;

    Object.keys(byStop).map(Number).sort((a, b) => a - b).forEach((sid) => {
      const s = byStop[sid];
      const pRow = s.parents || {};
      const bRow = s.brothers || {};
      const pPlanJPY = toNum(pRow.PlannedJPY, 0);
      const bPlanJPY = toNum(bRow.PlannedJPY, 0);
      const dbBenchJPY = toNum(bRow.DoubleBenchmarkJPY, 0);

      const calcSplit = (pAmt, bAmt) => {
        const parentsCov = (pAmt * 2) / 3;
        const sisRoomInPool = pAmt / 3;
        const siblingPool = sisRoomInPool + bAmt;
        let sisShare = siblingPool / 3;
        let broShare = siblingPool / 3;
        let isTokyoTwinSplit = false;

        if (sid === 7 && absorb && dbBenchJPY > 0 && bAmt > dbBenchJPY) {
          const dbPool = sisRoomInPool + dbBenchJPY;
          sisShare = dbPool / 3;
          const twinPremium = bAmt - dbBenchJPY;
          broShare = sisShare + twinPremium / 2;
          isTokyoTwinSplit = true;
        }
        return { parentsCov, siblingPool, meShare: broShare, bro2Share: broShare, sisShare, isTokyoTwinSplit };
      };

      const planned = calcSplit(pPlanJPY, bPlanJPY);

      // Actual uses ActualJPY if entered, otherwise falls back to PlannedJPY for live projection
      const pHasActual = pRow.ActualJPY !== '' && pRow.ActualJPY !== null && pRow.ActualJPY !== undefined && Number(pRow.ActualJPY) > 0;
      const bHasActual = bRow.ActualJPY !== '' && bRow.ActualJPY !== null && bRow.ActualJPY !== undefined && Number(bRow.ActualJPY) > 0;
      const pEffJPY = pHasActual ? toNum(pRow.ActualJPY, pPlanJPY) : pPlanJPY;
      const bEffJPY = bHasActual ? toNum(bRow.ActualJPY, bPlanJPY) : bPlanJPY;
      const actual = calcSplit(pEffJPY, bEffJPY);

      const isBookedStatus = (st) => ['BookedFreeCancel', 'Rechecked', 'PaidLocked'].includes(String(st));
      if (isBookedStatus(pRow.Status)) bookedRoomCount++;
      if (isBookedStatus(bRow.Status)) bookedRoomCount++;

      const stopTaxJPY = toNum(pRow.OnsiteTaxEstJPY, 0) + toNum(bRow.OnsiteTaxEstJPY, 0);
      totalOnsiteTaxJPY += stopTaxJPY;

      totalParentsCoverageJPY += planned.parentsCov;
      totalMeHotelJPY += planned.meShare;
      totalBro2HotelJPY += planned.bro2Share;
      totalSisterHotelJPY += planned.sisShare;

      totalActualParentsJPY += actual.parentsCov;
      totalActualMeJPY += actual.meShare;
      totalActualBro2JPY += actual.bro2Share;
      totalActualSisterJPY += actual.sisShare;

      stops.push({
        stopId: sid,
        city: s.city,
        hotelName: s.hotelName,
        plannedTotalJPY: pPlanJPY + bPlanJPY,
        actualOrProjJPY: pEffJPY + bEffJPY,
        hasActual: pHasActual || bHasActual,
        plannedParentsSGD: round2(planned.parentsCov / fx),
        plannedMeSGD: round2(planned.meShare / fx),
        plannedBro2SGD: round2(planned.bro2Share / fx),
        plannedSisterSGD: round2(planned.sisShare / fx),
        plannedPoolSGD: round2(planned.siblingPool / fx),
        actualParentsSGD: round2(actual.parentsCov / fx),
        actualMeSGD: round2(actual.meShare / fx),
        actualBro2SGD: round2(actual.bro2Share / fx),
        actualSisterSGD: round2(actual.sisShare / fx),
        isTokyoTwinSplit: planned.isTokyoTwinSplit,
        onsiteTaxJPY: stopTaxJPY,
      });
    });

    return {
      fx,
      stops,
      bookedRoomCount,
      totalRoomCount,
      onsiteTaxTotalJPY: totalOnsiteTaxJPY,
      onsiteTaxTotalSGD: round2(totalOnsiteTaxJPY / fx),
      planned: {
        parentsCoverageSGD: round2(totalParentsCoverageJPY / fx),
        meShareSGD: round2(totalMeHotelJPY / fx),
        bro2ShareSGD: round2(totalBro2HotelJPY / fx),
        sisterShareSGD: round2(totalSisterHotelJPY / fx),
        siblingPoolSGD: round2((totalMeHotelJPY + totalBro2HotelJPY + totalSisterHotelJPY) / fx),
        grandTotalSGD: round2((totalParentsCoverageJPY + totalMeHotelJPY + totalBro2HotelJPY + totalSisterHotelJPY) / fx),
      },
      projected: {
        parentsCoverageSGD: round2(totalActualParentsJPY / fx),
        meShareSGD: round2(totalActualMeJPY / fx),
        bro2ShareSGD: round2(totalActualBro2JPY / fx),
        sisterShareSGD: round2(totalActualSisterJPY / fx),
        siblingPoolSGD: round2((totalActualMeJPY + totalActualBro2JPY + totalActualSisterJPY) / fx),
        grandTotalSGD: round2((totalActualParentsJPY + totalActualMeJPY + totalActualBro2JPY + totalActualSisterJPY) / fx),
      },
    };
  }

  /**
   * Allocates a single expense row into exact SGD shares for:
   *  - meShareSGD (Organizer's own personal share)
   *  - parentsShareSGD (Parents' share — ALWAYS attributed to Me's total cost!)
   *  - bro2ShareSGD (Brother 2's liability)
   *  - sisterShareSGD (Sister's liability)
   */
  function allocateExpense(exp, defaultFx) {
    const fx = toNum(exp.FXRateUsed, 0) || toNum(defaultFx, 123.57) || 123.57;
    const currency = String(exp.Currency || 'SGD').toUpperCase();
    const orig = toNum(exp.OriginalAmount, 0);
    const amountSGD = toNum(exp.AmountSGD, 0) > 0
      ? round2(toNum(exp.AmountSGD, 0))
      : round2(currency === 'JPY' ? orig / fx : orig);

    const rule = String(exp.SplitRule || 'Equal_3_Siblings');
    let me = 0, parents = 0, bro2 = 0, sister = 0;

    if (rule === 'Custom') {
      me = round2(toNum(exp.MeShareSGD, 0));
      parents = round2(toNum(exp.ParentsShareSGD, 0));
      bro2 = round2(toNum(exp.Bro2ShareSGD, 0));
      sister = round2(toNum(exp.SisterShareSGD, 0));
    } else if (rule === 'Hotel_ParentsAndSister_3p') {
      parents = round2((amountSGD * 2) / 3);
      const sisPool = round2(amountSGD - parents);
      bro2 = round2(sisPool / 3);
      sister = round2(sisPool / 3);
      me = round2(sisPool - bro2 - sister);
    } else if (rule === 'Hotel_Brothers_TokyoTwin') {
      // Optional TwinPremiumSGD (or JPY) absorbed 50/50 strictly by 2 Brothers
      const premSGD = toNum(exp.TwinPremiumSGD, 0);
      const base = Math.max(0, amountSGD - premSGD);
      sister = round2(base / 3);
      bro2 = round2(base / 3 + premSGD / 2);
      me = round2(amountSGD - sister - bro2);
    } else if (rule === 'Equal_3_Siblings' || rule === 'Hotel_Brothers_2p') {
      bro2 = round2(amountSGD / 3);
      sister = round2(amountSGD / 3);
      me = round2(amountSGD - bro2 - sister);
    } else if (rule === 'Equal_5_Adults') {
      parents = round2((amountSGD * 2) / 5);
      bro2 = round2(amountSGD / 5);
      sister = round2(amountSGD / 5);
      me = round2(amountSGD - parents - bro2 - sister);
    } else if (rule === 'Parents_Only') {
      parents = amountSGD;
    } else if (rule === 'Me_Only') {
      me = amountSGD;
    } else if (rule === 'Brothers_Only') {
      bro2 = round2(amountSGD / 2);
      me = round2(amountSGD - bro2);
    } else if (rule === 'Bro2_Only') {
      bro2 = amountSGD;
    } else if (rule === 'Sister_Only') {
      sister = amountSGD;
    } else {
      me = amountSGD;
    }

    return {
      amountSGD,
      meShareSGD: me,
      parentsShareSGD: parents,
      bro2ShareSGD: bro2,
      sisterShareSGD: sister,
      myTotalLiabilitySGD: round2(me + parents), // Organizer covers own share + Parents ALWAYS
    };
  }

  /**
   * Master Dual-Ledger Calculator:
   *  - Computes "My Total Spend" (My Own Share + Parents' Coverage + Outflow vs. Net Out-of-Pocket)
   *  - Computes "What Siblings Owe Me" (Bro 2 & Sister itemized balances minus direct spend & repayments)
   *  - Computes Payment Mode spend totals & monthly card cap utilization
   *  - Computes weighted average FX Lock-In rate
   */
  function evaluateDualLedger(state) {
    const settings = Object.assign({}, DEFAULT_SETTINGS, state.settings || {});
    const fx = toNum(settings.fxRate, 123.57) || 123.57;
    const hotelSummary = computePlannedHotels(state.hotelBookings || [], fx, settings.brothersAbsorbTokyoTwin);

    // Planned non-hotel baselines from FlightsTransport (SQ/ANA S$1,399.50/adult × 5, Rental Car covered by Me, Hokuto Train ÷ 5)
    const flightPerAdult = 1399.50;
    const carRow = (state.flightsTransport || []).find((t) => t.LegID === 'CAR_1') || {};
    const carEstSGD = toNum(carRow.CostSGD, 0) || round2(toNum(carRow.CostAmount, 115000) / fx);
    const trnRow = (state.flightsTransport || []).find((t) => t.LegID === 'TRN_1') || {};
    const trnPerAdultSGD = round2((toNum(trnRow.CostSGD, 0) || round2(toNum(trnRow.CostAmount, 47200) / fx)) / 5);

    const plannedBaseline = {
      meOwnSGD: round2(hotelSummary.planned.meShareSGD + flightPerAdult + trnPerAdultSGD),
      parentsCoverageSGD: round2(hotelSummary.planned.parentsCoverageSGD + flightPerAdult * 2 + carEstSGD + trnPerAdultSGD * 2),
      bro2SGD: round2(hotelSummary.planned.bro2ShareSGD + flightPerAdult + trnPerAdultSGD),
      sisterSGD: round2(hotelSummary.planned.sisterShareSGD + flightPerAdult + trnPerAdultSGD),
    };
    plannedBaseline.myTrueTotalSGD = round2(plannedBaseline.meOwnSGD + plannedBaseline.parentsCoverageSGD);

    // Actual logged expenses
    let actualMeOwn = 0, actualParentsCov = 0, actualBro2Fair = 0, actualSisterFair = 0;
    let paidByMe = 0, paidByBro2 = 0, paidBySister = 0, paidByParents = 0;
    const byPaymentMode = {};
    const byPaymentModeMonth = {};
    const byCategory = {};

    (state.expenses || []).forEach((exp) => {
      if (String(exp.Status || 'Paid') === 'Cancelled') return;
      const alloc = allocateExpense(exp, fx);
      actualMeOwn += alloc.meShareSGD;
      actualParentsCov += alloc.parentsShareSGD;
      actualBro2Fair += alloc.bro2ShareSGD;
      actualSisterFair += alloc.sisterShareSGD;

      const payer = String(exp.PaidBy || 'me').toLowerCase();
      if (payer === 'me') paidByMe += alloc.amountSGD;
      else if (payer === 'bro2') paidByBro2 += alloc.amountSGD;
      else if (payer === 'sister') paidBySister += alloc.amountSGD;
      else paidByParents += alloc.amountSGD;

      const mode = String(exp.PaymentMode || 'Unspecified');
      if (!byPaymentMode[mode]) byPaymentMode[mode] = { mode, count: 0, totalSGD: 0, totalJPY: 0 };
      byPaymentMode[mode].count += 1;
      byPaymentMode[mode].totalSGD = round2(byPaymentMode[mode].totalSGD + alloc.amountSGD);
      if (String(exp.Currency).toUpperCase() === 'JPY') {
        byPaymentMode[mode].totalJPY += toNum(exp.OriginalAmount, 0);
      }

      const ym = String(exp.Date || '').slice(0, 7) || 'Undated';
      const mk = `${mode}|${ym}`;
      if (!byPaymentModeMonth[mk]) byPaymentModeMonth[mk] = { mode, month: ym, totalSGD: 0 };
      byPaymentModeMonth[mk].totalSGD = round2(byPaymentModeMonth[mk].totalSGD + alloc.amountSGD);

      const cat = String(exp.Category || 'Other');
      byCategory[cat] = round2((byCategory[cat] || 0) + alloc.amountSGD);
    });

    // Settlements (repayments logged from Siblings -> Me, or Me -> Sibling)
    let bro2RepaidToMe = 0;
    let sisterRepaidToMe = 0;
    (state.settlements || []).forEach((st) => {
      const amt = toNum(st.AmountSGD, 0);
      const fr = String(st.FromPerson || '').toLowerCase();
      const to = String(st.ToPerson || '').toLowerCase();
      if (fr === 'bro2' && to === 'me') bro2RepaidToMe += amt;
      if (fr === 'me' && to === 'bro2') bro2RepaidToMe -= amt;
      if (fr === 'sister' && to === 'me') sisterRepaidToMe += amt;
      if (fr === 'me' && to === 'sister') sisterRepaidToMe -= amt;
    });

    // Net Owed to Me (Positive = Sibling owes Me; Negative = I owe Sibling)
    const bro2NetOwedToMe = round2(actualBro2Fair - paidByBro2 - bro2RepaidToMe);
    const sisterNetOwedToMe = round2(actualSisterFair - paidBySister - sisterRepaidToMe);
    const totalOwedToMe = round2(bro2NetOwedToMe + sisterNetOwedToMe);

    // FX Lock-ins summary
    let fxTotalSGD = 0, fxTotalJPY = 0, fxRemJPY = 0;
    (state.fxLockins || []).forEach((b) => {
      fxTotalSGD += toNum(b.SGDAmount, 0);
      fxTotalJPY += toNum(b.JPYAmount, 0);
      fxRemJPY += toNum(b.RemainingJPY, b.JPYAmount);
    });
    const weightedLockedFx = fxTotalSGD > 0 ? round2(fxTotalJPY / fxTotalSGD) : null;

    // Card Cap alerts against PaymentModes config
    const modeConfigMap = {};
    (state.paymentModes || DEFAULT_PAYMENT_MODES).forEach((m) => { modeConfigMap[m.Label] = m; });
    const cardCapStatus = Object.values(byPaymentModeMonth).map((entry) => {
      const cfg = modeConfigMap[entry.mode] || {};
      const cap = toNum(cfg.MonthlyCapSGD, 0);
      return {
        mode: entry.mode,
        month: entry.month,
        spentSGD: entry.totalSGD,
        capSGD: cap,
        pctOfCap: cap > 0 ? Math.round((entry.totalSGD / cap) * 100) : 0,
        overCap: cap > 0 && entry.totalSGD > cap,
      };
    });

    const myActualTrueTotal = round2(actualMeOwn + actualParentsCov);
    const myNetOutOfPocket = round2(paidByMe - bro2RepaidToMe - sisterRepaidToMe);

    return {
      fx,
      hotelSummary,
      plannedBaseline,
      mySpend: {
        plannedMyOwnSGD: plannedBaseline.meOwnSGD,
        plannedParentsCovSGD: plannedBaseline.parentsCoverageSGD,
        plannedTrueTotalSGD: plannedBaseline.myTrueTotalSGD,
        actualMyOwnSGD: round2(actualMeOwn),
        actualParentsCovSGD: round2(actualParentsCov),
        actualTrueTotalSGD: myActualTrueTotal,
        totalPaidByMeSGD: round2(paidByMe),
        repaymentsReceivedSGD: round2(bro2RepaidToMe + sisterRepaidToMe),
        expectedReimbursementsSGD: totalOwedToMe,
        myNetOutOfPocketSGD: myNetOutOfPocket,
      },
      siblings: {
        bro2: {
          id: 'bro2',
          name: settings.bro2Name,
          plannedTotalSGD: plannedBaseline.bro2SGD,
          plannedHotelSGD: hotelSummary.planned.bro2ShareSGD,
          actualFairShareSGD: round2(actualBro2Fair),
          paidDirectlySGD: round2(paidByBro2),
          repaidToMeSGD: round2(bro2RepaidToMe),
          netOwedToMeSGD: bro2NetOwedToMe,
        },
        sister: {
          id: 'sister',
          name: settings.sisterName,
          plannedTotalSGD: plannedBaseline.sisterSGD,
          plannedHotelSGD: hotelSummary.planned.sisterShareSGD,
          actualFairShareSGD: round2(actualSisterFair),
          paidDirectlySGD: round2(paidBySister),
          repaidToMeSGD: round2(sisterRepaidToMe),
          netOwedToMeSGD: sisterNetOwedToMe,
        },
        totalOwedToMeSGD: totalOwedToMe,
      },
      paymentBreakdown: Object.values(byPaymentMode).sort((a, b) => b.totalSGD - a.totalSGD),
      cardCapStatus,
      byCategory,
      fxLockinsSummary: {
        totalSGD: round2(fxTotalSGD),
        totalJPY: Math.round(fxTotalJPY),
        remainingJPY: Math.round(fxRemJPY),
        weightedRate: weightedLockedFx,
      },
    };
  }

  // =========================================================================
  // WANDERLOG FREE PARSER & GOOGLE MY MAPS KML EXPORTER (BROWSER + NODE)
  // =========================================================================
  function parseWanderlogPaste(rawText) {
    const tripStart = new Date('2027-10-15T00:00:00Z');
    const monthsShort = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
    const monthsLong = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
    const dateToDay = {};
    for (let d = 1; d <= 17; d++) {
      const dtObj = new Date(tripStart.getTime() + (d - 1) * 86400000);
      const mIdx = dtObj.getUTCMonth();
      const dom = dtObj.getUTCDate();
      dateToDay[`${monthsShort[mIdx]} ${dom}`] = d;
      dateToDay[`${monthsLong[mIdx]} ${dom}`] = d;
      dateToDay[`${mIdx + 1}/${dom}`] = d;
    }

    const skip = new Set(['add a place', 'notes', 'directions', 'view on map', 'sign up', 'log in', 'wanderlog', 'itinerary', 'overview', 'explore', 'budget', 'checklist', 'show more', 'read more', 'open in google maps', 'book', 'save']);
    const days = {};
    for (let d = 1; d <= 17; d++) days[d] = [];
    let currentDay = null;

    String(rawText || '').split(/\r?\n/).forEach((rawLine) => {
      const ln = rawLine.trim();
      if (!ln || ln.length <= 1) return;
      const low = ln.toLowerCase();
      if (skip.has(low)) return;

      const mDay = low.match(/^day\s*(\d{1,2})\b/);
      if (mDay) {
        const dn = parseInt(mDay[1], 10);
        if (dn >= 1 && dn <= 17) { currentDay = dn; return; }
      }

      if (ln.length <= 45) {
        for (const dk of Object.keys(dateToDay)) {
          if (new RegExp(`\\b${dk.replace('/', '\\/')}\\b`, 'i').test(low)) {
            currentDay = dateToDay[dk];
            return;
          }
        }
      }

      if (!currentDay) return;

      let time = '';
      let body = ln;
      const mTime = ln.match(/^(\d{1,2}:\d{2}\s*(?:AM|PM|am|pm)?)\s*[-–—:]?\s*(.+)$/);
      if (mTime) {
        time = mTime[1].trim();
        body = mTime[2].trim();
      }

      const parts = body.split(/\s+[—–|]\s+|\s+-\s+/);
      const name = (parts[0] || '').replace(/^[•*\d.\s-]+/, '').trim();
      const note = parts.slice(1).join(' · ').trim();
      if (!name || name.length < 2) return;

      let category = 'sight';
      if (/ramen|sushi|izakaya|kaiseki|cafe|coffee|dinner|lunch|breakfast|market|curry|restaurant|letao|nijo|asaichi|gelato|bakery/i.test(low)) category = 'food';
      else if (/hotel|ryokan|check-?in|la vista|tamanoyu|nonokaze|tokyu|gate hotel|gracery|sotetsu/i.test(low)) category = 'hotel';
      else if (/flight|sq\s*63|nh\s*5|train|hokuto|drive|car|airport|cts|haneda|station/i.test(low)) category = 'transit';

      days[currentDay].push({ name, time, note, category, mapsQuery: `${name}, Japan` });
    });

    return days;
  }

  function escapeXml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function generateGoogleMyMapsKml(itineraryRows, tripTitle) {
    const colors = ['ff354a9e', 'ff475a2e', 'ff714e6b', 'ff24639a', 'ff575b57'];
    const lines = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<kml xmlns="http://www.opengis.net/kml/2.2">',
      '<Document>',
      `  <name>${escapeXml(tripTitle || 'Hokkaido + Tokyo 2027')}</name>`,
      '  <description>Import into FREE Google My Maps (mymaps.google.com) — zero Wanderlog Pro needed</description>',
    ];
    colors.forEach((c, idx) => {
      lines.push(`  <Style id="s${idx}"><IconStyle><color>${c}</color><scale>1.1</scale></IconStyle></Style>`);
    });

    // Group into 7 regional stop layers (stays strictly within Google My Maps 10-layer free limit!)
    const regionGroups = [
      { name: '1. Haneda & Furano / Biei (Days 1–3)', days: [1, 2, 3], style: 's0' },
      { name: '2. Noboribetsu Onsen (Days 4–5)', days: [4, 5], style: 's1' },
      { name: '3. Lake Toya (Days 6–7)', days: [6, 7], style: 's2' },
      { name: '4. Hakodate & Onuma (Days 8–10)', days: [8, 9, 10], style: 's3' },
      { name: '5. Sapporo & Otaru / Yoichi (Days 11–13)', days: [11, 12, 13], style: 's0' },
      { name: '6. Tokyo & Ginza (Days 14–17)', days: [14, 15, 16, 17], style: 's1' },
    ];

    regionGroups.forEach((grp) => {
      lines.push('  <Folder>');
      lines.push(`    <name>${escapeXml(grp.name)}</name>`);
      (itineraryRows || []).filter((r) => grp.days.includes(Number(r.Day))).forEach((dayRow) => {
        let stops = [];
        try { stops = JSON.parse(dayRow.StopsJSON || '[]'); } catch (_) {}
        stops.forEach((st) => {
          lines.push('    <Placemark>');
          lines.push(`      <name>${escapeXml(`D${dayRow.Day}: ${st.name}`)}</name>`);
          lines.push(`      <description>${escapeXml(`${dayRow.Date} ${st.time || ''} ${st.note || ''}`.trim())}</description>`);
          lines.push(`      <styleUrl>#${grp.style}</styleUrl>`);
          lines.push(`      <address>${escapeXml(st.mapsQuery || `${st.name}, Japan`)}</address>`);
          lines.push('    </Placemark>');
        });
      });
      lines.push('  </Folder>');
    });

    lines.push('</Document>', '</kml>');
    return lines.join('\n');
  }

  function buildWanderlogEmailSummary(hotelBookings, flightsTransport) {
    const lines = [
      'Subject: Hokkaido + Tokyo 2027 — Flights & Hotels (Forward to plans@wanderlog.com)',
      '',
      '=== FLIGHTS ===',
    ];
    (flightsTransport || []).filter((t) => t.Type === 'IntlFlight' || t.Type === 'DomFlight').forEach((f) => {
      lines.push(`${f.Date} | ${f.FlightOrModel} | ${f.Route} | Dep ${f.DepTime} -> Arr ${f.ArrTime} | ${f.TerminalOrPickup} -> ${f.Dropoff}${f.PNR ? ' | PNR: ' + f.PNR : ''}`);
    });
    lines.push('', '=== HOTELS (7 STOPS) ===');
    const seen = new Set();
    (hotelBookings || []).forEach((h) => {
      if (seen.has(h.StopID)) return;
      seen.add(h.StopID);
      lines.push(`Stop ${h.StopID}: ${h.HotelName} (${h.HotelNameJP}) | Check-in ${h.CheckIn} ${h.CheckInTime} -> Check-out ${h.CheckOut} ${h.CheckOutTime} | ${h.AddressJP}${h.BookingRef ? ' | Conf: ' + h.BookingRef : ''}`);
    });
    return lines.join('\n');
  }

  // =========================================================================
  // PARENTS ZERO-COST SANITIZER (Client-side mirror of Apps Script ?action=parents)
  // =========================================================================
  const PARENTS_HOTEL_INFO_URLS = {
    1: 'https://www.tokyuhotels.co.jp/en/haneda-e/stay/room/index.html',
    2: 'https://dormy-hotels.com/dormyinn/hotels/furano/',
    3: 'https://www.tamanoyu.biz/rooms/',
    4: 'https://en.nonokaze-resort.com/room',
    5: 'https://www.tokyustay.co.jp/en/hotel/hakodate-asaichi-hokkaido/room/',
    6: 'https://www.gate-hotel.jp/en/sapporo/',
    7: 'https://en.gracery.com/ginza/room/',
    '7C': 'https://en.sotetsu-hotels.com/fresa-inn/ginza3/rooms/',
  };

  function stripCurrencyTokens(str) {
    return String(str || '')
      .replace(/(?:S\$|¥|￥)\s*[0-9,]+(?:\.[0-9]+)?(?:\s*\/\s*\w+)?/gi, '')
      .replace(/\b(?:SGD|JPY)\s*[0-9,]+(?:\.[0-9]+)?/gi, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  function sanitizeForParentsView(fullState) {
    const s = Object.assign({}, DEFAULT_SETTINGS, fullState.settings || {});
    return {
      view: 'parents',
      settings: {
        tripTitle: s.tripTitle,
        tripDates: s.tripDates,
        meName: s.meName,
        bro2Name: s.bro2Name,
        sisterName: s.sisterName,
        parent1Name: s.parent1Name,
        parent2Name: s.parent2Name,
        stop7ActiveCode: s.stop7ActiveCode,
        googleMyMapsEmbedUrl: s.googleMyMapsEmbedUrl,
        wanderlogShareUrl: s.wanderlogShareUrl,
      },
      hotels: (fullState.hotelBookings || []).map((h) => {
        const sid = Number(h.StopID);
        const infoUrl = (sid === 7 && String(h.HotelName || '').toLowerCase().includes('sotetsu'))
          ? PARENTS_HOTEL_INFO_URLS['7C']
          : (PARENTS_HOTEL_INFO_URLS[sid] || '');
        return {
          BookingKey: h.BookingKey,
          StopID: h.StopID,
          City: h.City,
          HotelName: h.HotelName,
          HotelNameJP: h.HotelNameJP,
          AddressJP: h.AddressJP,
          MapCode: h.MapCode,
          PhoneJP: h.PhoneJP,
          RoomGroup: h.RoomGroup,
          RoomType: stripCurrencyTokens(h.RoomType),
          MealPlan: h.MealPlan,
          Status: ['BookedFreeCancel', 'Rechecked', 'PaidLocked'].includes(h.Status) ? 'Confirmed' : 'Planned',
          CheckIn: h.CheckIn,
          CheckOut: h.CheckOut,
          CheckInTime: h.CheckInTime,
          CheckOutTime: h.CheckOutTime,
          OfficialURL: infoUrl,
          Notes: stripCurrencyTokens(h.ParentNote || ''),
        };
      }),
      transport: (fullState.flightsTransport || []).map((t) => ({
        LegID: t.LegID,
        Type: t.Type,
        Route: t.Route,
        Date: t.Date,
        DepTime: t.DepTime,
        ArrTime: t.ArrTime,
        CarrierOrVendor: stripCurrencyTokens(t.CarrierOrVendor).replace(/\(\s*JP Website[^)]*\)/i, '').trim(),
        FlightOrModel: stripCurrencyTokens(t.FlightOrModel),
        TerminalOrPickup: t.TerminalOrPickup,
        Dropoff: t.Dropoff,
        Status: ['Booked', 'Confirmed'].includes(t.Status) ? 'Confirmed' : 'Planned',
        BaggageOrLuggage: t.BaggageOrLuggage,
        SeatOrOptions: stripCurrencyTokens(t.SeatOrOptions),
        Notes: stripCurrencyTokens(t.ParentNote || ''),
      })),
      itinerary: (fullState.itinerary || []).map((d) => ({
        Day: d.Day,
        Date: d.Date,
        Location: d.Location,
        HotelStopID: d.HotelStopID,
        SunsetJST: d.SunsetJST,
        CheckInOut: d.CheckInOut,
        MealTimings: d.MealTimings,
        Activities: stripCurrencyTokens(d.Activities),
        StopsJSON: d.StopsJSON,
        ReservationTarget: d.ReservationTarget,
        ResStatus: d.ResStatus,
        DriveLegMapCode: d.DriveLegMapCode,
        Notes: stripCurrencyTokens(d.Notes),
      })),
    };
  }

  // =========================================================================
  // BROWSER STATE STORE, CLOUD SYNC & HELPERS
  // =========================================================================
  function createDefaultState() {
    return {
      settings: Object.assign({}, DEFAULT_SETTINGS),
      bookingRadar: [],
      hotelBookings: JSON.parse(JSON.stringify(DEFAULT_HOTEL_BOOKINGS)),
      flightsTransport: JSON.parse(JSON.stringify(DEFAULT_FLIGHTS_TRANSPORT)),
      itinerary: JSON.parse(JSON.stringify(DEFAULT_ITINERARY)),
      expenses: [],
      settlements: [],
      fxLockins: [],
      checklist: JSON.parse(JSON.stringify(DEFAULT_CHECKLIST)),
      paymentModes: JSON.parse(JSON.stringify(DEFAULT_PAYMENT_MODES)),
      bookingWindowsMeta: null,
      liveFxSource: 'Baseline',
      cloudConnected: false,
      lastSyncedAt: null,
    };
  }

  function loadLocalState() {
    const base = createDefaultState();
    try {
      if (typeof localStorage === 'undefined') return base;
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return base;
      const parsed = JSON.parse(raw);
      return Object.assign(base, parsed, {
        settings: Object.assign({}, base.settings, parsed.settings || {}),
      });
    } catch (_) {
      return base;
    }
  }

  function saveLocalState(st) {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
          settings: st.settings,
          bookingRadar: st.bookingRadar,
          hotelBookings: st.hotelBookings,
          flightsTransport: st.flightsTransport,
          itinerary: st.itinerary,
          expenses: st.expenses,
          settlements: st.settlements,
          fxLockins: st.fxLockins,
          checklist: st.checklist,
          paymentModes: st.paymentModes,
          lastSyncedAt: st.lastSyncedAt,
        }));
      }
    } catch (_) {}
  }

  async function fetchLiveFx() {
    try {
      const r1 = await fetch('https://api.frankfurter.dev/v2/rate/sgd/jpy', { cache: 'no-cache' });
      if (r1.ok) {
        const j = await r1.json();
        const rate = Number(j.rate || (j.rates && j.rates.JPY));
        if (rate > 80 && rate < 200) return { rate: round2(rate), source: 'Frankfurter Live' };
      }
    } catch (_) {}
    try {
      const r2 = await fetch('https://open.er-api.com/v6/latest/SGD', { cache: 'no-cache' });
      if (r2.ok) {
        const j = await r2.json();
        const rate = Number(j.rates && j.rates.JPY);
        if (rate > 80 && rate < 200) return { rate: round2(rate), source: 'ER-API Live' };
      }
    } catch (_) {}
    return null;
  }

  async function fetchBookingWindowsJson(customUrl) {
    const urls = [
      customUrl || BOOKING_WINDOWS_URL,
      'https://raw.githubusercontent.com/surfs1973/download_center/refs/heads/main/booking_windows_2027.json',
    ];
    for (const u of urls) {
      try {
        const r = await fetch(u, { cache: 'no-cache' });
        if (r.ok) return await r.json();
      } catch (_) {}
    }
    return null;
  }

  const TRIP_CATALOG_URL = 'trip_catalog_2027.json';

  async function fetchTripCatalogJson(customUrl) {
    const urls = [
      customUrl || TRIP_CATALOG_URL,
      'https://raw.githubusercontent.com/surfs1973/download_center/refs/heads/main/trip_catalog_2027.json',
    ];
    for (const u of urls) {
      try {
        const r = await fetch(u, { cache: 'no-cache' });
        if (r.ok) return await r.json();
      } catch (_) {}
    }
    return null;
  }

  function applyStop7PresetToHotels(hotels, code, presetsMap) {
    const presets = presetsMap || STOP7_PRESETS;
    const p = presets && presets[code];
    if (!p || !Array.isArray(hotels)) return hotels;
    return hotels.map((row) => {
      if (row.BookingKey === 'S7_PARENTS') {
        return Object.assign({}, row, {
          HotelName: p.hotelName, HotelNameJP: p.hotelNameJP, AddressJP: p.addressJP, MapCode: p.mapCode,
          PhoneJP: p.phoneJP, RoomType: p.parentsRoomType, PlannedJPY: p.parentsPlannedJPY,
          Channel: p.channel, MemberAccount: p.memberAccount, CheckInTime: p.checkInTime, CheckOutTime: p.checkOutTime,
          FreeCancelCutoff: p.freeCancelRule, SpecialRequests: p.specialRequests, ParentNote: p.parentNote,
          OfficialURL: p.officialUrl, OnsiteTaxEstJPY: Math.round(p.parentsPlannedJPY * 0.03),
        });
      }
      if (row.BookingKey === 'S7_BROTHERS') {
        return Object.assign({}, row, {
          HotelName: p.hotelName, HotelNameJP: p.hotelNameJP, AddressJP: p.addressJP, MapCode: p.mapCode,
          PhoneJP: p.phoneJP, RoomType: p.brothersRoomType, PlannedJPY: p.brothersPlannedJPY,
          DoubleBenchmarkJPY: p.brothersDoubleBenchmarkJPY,
          Channel: p.channel, MemberAccount: p.memberAccount, CheckInTime: p.checkInTime, CheckOutTime: p.checkOutTime,
          FreeCancelCutoff: p.freeCancelRule, SpecialRequests: p.specialRequests, ParentNote: p.parentNote,
          OfficialURL: p.officialUrl, OnsiteTaxEstJPY: Math.round(p.brothersPlannedJPY * 0.03),
        });
      }
      return row;
    });
  }

  function mergeRowsByKey(baseRows, cloudRows, keyField, preserveNonEmptyKeys) {
    const protect = new Set(preserveNonEmptyKeys || []);
    const cloudMap = {};
    const seen = new Set();
    (cloudRows || []).forEach((r) => {
      const k = String(r && r[keyField] != null ? r[keyField] : '').trim();
      if (k) cloudMap[k] = r;
    });
    const merged = (baseRows || []).map((b) => {
      const k = String(b && b[keyField] != null ? b[keyField] : '').trim();
      seen.add(k);
      const c = cloudMap[k];
      if (!c) return Object.assign({}, b);
      const out = Object.assign({}, b);
      Object.keys(c).forEach((field) => {
        const val = c[field];
        if (val === undefined || val === null) return;
        if (protect.has(field) && String(val).trim() === '') return;
        out[field] = val;
      });
      return out;
    });
    (cloudRows || []).forEach((c) => {
      const k = String(c && c[keyField] != null ? c[keyField] : '').trim();
      if (k && !seen.has(k)) merged.push(Object.assign({}, c));
    });
    return merged;
  }

  function mergeCatalogWithCloud(state, cloudData, catalog) {
    const cat = catalog || {};
    const activeApiUrl = (state && state.settings && state.settings.apiUrl) || '';
    if (cloudData && cloudData.settings && Object.keys(cloudData.settings).length) {
      Object.assign(state.settings, cloudData.settings);
      if (!state.settings.apiUrl && activeApiUrl) state.settings.apiUrl = activeApiUrl;
    }

    const basePaymentModes = JSON.parse(JSON.stringify(cat.paymentModes || DEFAULT_PAYMENT_MODES));
    state.paymentModes = (cloudData && cloudData.paymentModes && cloudData.paymentModes.length)
      ? mergeRowsByKey(basePaymentModes, cloudData.paymentModes, 'ModeID', ['Label', 'Type'])
      : basePaymentModes;

    let baseHotels = JSON.parse(JSON.stringify(cat.hotelBookings || DEFAULT_HOTEL_BOOKINGS));
    if (state.settings && state.settings.stop7ActiveCode) {
      baseHotels = applyStop7PresetToHotels(baseHotels, state.settings.stop7ActiveCode, cat.stop7Presets || STOP7_PRESETS);
    }
    state.hotelBookings = mergeRowsByKey(
      baseHotels,
      (cloudData && cloudData.hotelBookings) || [],
      'BookingKey',
      ['City', 'HotelName', 'HotelNameJP', 'AddressJP', 'MapCode', 'PhoneJP', 'RoomGroup', 'RoomType', 'MealPlan', 'Channel', 'OfficialURL', 'ParentNote']
    );

    const baseTransport = JSON.parse(JSON.stringify(cat.flightsTransport || DEFAULT_FLIGHTS_TRANSPORT));
    state.flightsTransport = mergeRowsByKey(
      baseTransport,
      (cloudData && cloudData.flightsTransport) || [],
      'LegID',
      ['Type', 'Route', 'Date', 'DepTime', 'ArrTime', 'CarrierOrVendor', 'FlightOrModel', 'TerminalOrPickup', 'Dropoff', 'BaggageOrLuggage', 'SeatOrOptions', 'ParentNote']
    );

    const baseItinerary = JSON.parse(JSON.stringify(cat.itinerary || DEFAULT_ITINERARY));
    state.itinerary = mergeRowsByKey(
      baseItinerary,
      (cloudData && cloudData.itinerary) || [],
      'Day',
      ['Date', 'Location', 'HotelStopID', 'SunsetJST', 'CheckInOut', 'MealTimings', 'DriveLegMapCode', 'StopsJSON']
    );

    const baseChecklist = JSON.parse(JSON.stringify(cat.checklist || DEFAULT_CHECKLIST));
    state.checklist = (cloudData && cloudData.checklist && cloudData.checklist.length)
      ? mergeRowsByKey(baseChecklist, cloudData.checklist, 'TaskID', ['Phase', 'Category', 'Title'])
      : baseChecklist;

    if (cloudData && Array.isArray(cloudData.expenses)) state.expenses = cloudData.expenses;
    if (cloudData && Array.isArray(cloudData.settlements)) state.settlements = cloudData.settlements;
    if (cloudData && Array.isArray(cloudData.fxLockins)) state.fxLockins = cloudData.fxLockins;

    if (cloudData && Array.isArray(cloudData.bookingRadar) && cloudData.bookingRadar.length) {
      state.bookingRadar = cloudData.bookingRadar;
    }

    // Apply radar booked flags & custom radar rows persisted in Settings
    const bookedSet = new Set(
      String((state.settings && state.settings.radarBookedIds) || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    );
    if (state.settings && state.settings.customRadarJSON) {
      try {
        const customRows = JSON.parse(state.settings.customRadarJSON);
        if (Array.isArray(customRows)) {
          const existingIds = new Set((state.bookingRadar || []).map((r) => r.ItemID));
          customRows.forEach((cr) => {
            if (cr && cr.ItemID && !existingIds.has(cr.ItemID)) {
              state.bookingRadar.push(cr);
              existingIds.add(cr.ItemID);
            }
          });
        }
      } catch (_) {}
    }
    (state.bookingRadar || []).forEach((r) => {
      if (bookedSet.has(r.ItemID)) r.Status = 'BOOKED';
    });

    return state;
  }

  function mergeParentsCatalogAndCloud(catalog, parentsPayload) {
    const cat = catalog || {};
    const pSettings = (parentsPayload && parentsPayload.settings) || {};
    const stop7Code = pSettings.stop7ActiveCode || '7A';

    let baseHotels = JSON.parse(JSON.stringify(cat.hotelBookings || DEFAULT_HOTEL_BOOKINGS));
    baseHotels = applyStop7PresetToHotels(baseHotels, stop7Code, cat.stop7Presets || STOP7_PRESETS);

    const baseSafe = sanitizeForParentsView({
      settings: Object.assign({}, DEFAULT_SETTINGS, pSettings),
      hotelBookings: baseHotels,
      flightsTransport: JSON.parse(JSON.stringify(cat.flightsTransport || DEFAULT_FLIGHTS_TRANSPORT)),
      itinerary: JSON.parse(JSON.stringify(cat.itinerary || DEFAULT_ITINERARY)),
    });

    if (!parentsPayload || !parentsPayload.ok || parentsPayload.view !== 'parents') return baseSafe;

    const mergedHotels = mergeRowsByKey(
      baseSafe.hotels,
      parentsPayload.hotels || [],
      'BookingKey',
      ['StopID', 'City', 'HotelName', 'HotelNameJP', 'AddressJP', 'MapCode', 'PhoneJP', 'RoomGroup', 'RoomType', 'MealPlan', 'CheckIn', 'CheckOut', 'CheckInTime', 'CheckOutTime', 'OfficialURL', 'Notes']
    ).map((h) => Object.assign({}, h, {
      RoomType: stripCurrencyTokens(h.RoomType),
      Notes: stripCurrencyTokens(h.Notes),
    }));

    const mergedTransport = mergeRowsByKey(
      baseSafe.transport,
      parentsPayload.transport || [],
      'LegID',
      ['Type', 'Route', 'Date', 'DepTime', 'ArrTime', 'CarrierOrVendor', 'FlightOrModel', 'TerminalOrPickup', 'Dropoff', 'BaggageOrLuggage', 'SeatOrOptions', 'Notes']
    ).map((t) => Object.assign({}, t, {
      CarrierOrVendor: stripCurrencyTokens(t.CarrierOrVendor),
      FlightOrModel: stripCurrencyTokens(t.FlightOrModel),
      SeatOrOptions: stripCurrencyTokens(t.SeatOrOptions),
      Notes: stripCurrencyTokens(t.Notes),
    }));

    const mergedItinerary = mergeRowsByKey(
      baseSafe.itinerary,
      parentsPayload.itinerary || [],
      'Day',
      ['Date', 'Location', 'HotelStopID', 'SunsetJST', 'CheckInOut', 'MealTimings', 'Activities', 'StopsJSON', 'ReservationTarget', 'DriveLegMapCode']
    ).map((d) => Object.assign({}, d, {
      Activities: stripCurrencyTokens(d.Activities),
      Notes: stripCurrencyTokens(d.Notes),
    }));

    return {
      ok: true,
      view: 'parents',
      serverTimeIso: parentsPayload.serverTimeIso || new Date().toISOString(),
      settings: Object.assign({}, baseSafe.settings, pSettings),
      hotels: mergedHotels,
      transport: mergedTransport,
      itinerary: mergedItinerary,
    };
  }

  async function apiGet(apiUrl, action) {
    if (!apiUrl) return null;
    const sep = apiUrl.includes('?') ? '&' : '?';
    const res = await fetch(`${apiUrl}${sep}action=${encodeURIComponent(action || 'bootstrap')}`, { cache: 'no-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || 'Apps Script error');
    return data;
  }

  async function apiPost(apiUrl, payload) {
    if (!apiUrl) return { ok: true, localOnly: true };
    const res = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || 'Apps Script save failed');
    return data;
  }

  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = (err) => reject(err);
      reader.readAsDataURL(file);
    });
  }

  function buildGmailSearchUrl(tagOrRef) {
    const q = String(tagOrRef || '').trim();
    if (!q) return '';
    if (/^https?:\/\//i.test(q)) return q;
    return `https://mail.google.com/mail/u/0/#search/${encodeURIComponent(q)}`;
  }

  function formatSgd(n) {
    const v = round2(n);
    const sign = v < 0 ? '−' : '';
    return `${sign}S$${Math.abs(v).toLocaleString('en-SG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function formatJpy(n) {
    const v = Math.round(toNum(n, 0));
    return `¥${v.toLocaleString('en-US')}`;
  }

  function getPersonLabel(personId, settings) {
    const s = Object.assign({}, DEFAULT_SETTINGS, settings || {});
    const id = String(personId || '').toLowerCase();
    if (id === 'me') return s.meName;
    if (id === 'bro2') return s.bro2Name;
    if (id === 'sister') return s.sisterName;
    if (id === 'parents') return `${s.parent1Name} & ${s.parent2Name}`;
    if (id === 'drivers') return `${s.meName} & ${s.bro2Name} (Drivers)`;
    if (id === 'all') return 'All 5 Travelers';
    return personId || s.meName;
  }

  function escHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function daysUntil(isoDateStr) {
    if (!isoDateStr || isoDateStr === 'OPEN NOW') return 0;
    const m = String(isoDateStr).match(/^(\d{4}-\d{2}-\d{2})/);
    if (!m) return null;
    const target = new Date(m[1] + 'T00:00:00+08:00');
    const now = new Date();
    return Math.ceil((target.getTime() - now.getTime()) / 86400000);
  }

  const API = {
    DEFAULT_SPREADSHEET_ID,
    DEFAULT_CONFIRMATIONS_FOLDER_ID,
    DEFAULT_SETTINGS,
    DEFAULT_PAYMENT_MODES,
    STOP7_PRESETS,
    DEFAULT_HOTEL_BOOKINGS,
    DEFAULT_FLIGHTS_TRANSPORT,
    DEFAULT_ITINERARY,
    DEFAULT_CHECKLIST,
    round2,
    toNum,
    computePlannedHotels,
    allocateExpense,
    evaluateDualLedger,
    parseWanderlogPaste,
    generateGoogleMyMapsKml,
    buildWanderlogEmailSummary,
    sanitizeForParentsView,
    createDefaultState,
    loadLocalState,
    saveLocalState,
    fetchLiveFx,
    fetchBookingWindowsJson,
    fetchTripCatalogJson,
    applyStop7PresetToHotels,
    mergeCatalogWithCloud,
    mergeParentsCatalogAndCloud,
    apiGet,
    apiPost,
    fileToBase64,
    buildGmailSearchUrl,
    formatSgd,
    formatJpy,
    getPersonLabel,
    escHtml,
    daysUntil,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  } else {
    root.TripDashboardCore = API;
  }
})(typeof window !== 'undefined' ? window : globalThis);
