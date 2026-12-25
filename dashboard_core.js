/**
 * Hokkaido + Tokyo 2027 - Trip Master Dashboard Core Engine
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
  const CAR_RENTAL_WINDOWS_URL = 'car_rental_windows_2027.json';
  const STORAGE_KEY = 'hokkaido_2027_master_dashboard_v1';

  // In Node.js unit-test mode, load the canonical SSOT rate registries synchronously
  // so createDefaultState() hydrates directly from booking_windows_2027.json & car_rental_windows_2027.json.
  let NODE_SSOT_BW = null;
  let NODE_SSOT_CAR = null;
  if (typeof module !== 'undefined' && module.exports && typeof require === 'function') {
    try {
      NODE_SSOT_BW = require('./booking_windows_2027.json');
    } catch (_) {
      NODE_SSOT_BW = null;
    }
    try {
      NODE_SSOT_CAR = require('./car_rental_windows_2027.json');
    } catch (_) {
      NODE_SSOT_CAR = null;
    }
  }

  const STOP_DEFAULT_RATE_KEYS = {
    1: '1A',
    2: '2A_BF',
    3: '3B_STD',
    4: '4A',
    5: '5A',
    6: '6A',
    7: '7A_twin_ro',
  };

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
    fxRateLocked: 'FALSE',
    sharedPotConfigJSON: '',
    prepayPlanJSON: '',
    stop7ActiveCode: '7A', // '7A' (Gracery Ginza) | '7C' (Sotetsu Fresa Connecting)
    apiUrl: DEFAULT_API_URL,
    spreadsheetId: DEFAULT_SPREADSHEET_ID,
    confirmationsFolderId: DEFAULT_CONFIRMATIONS_FOLDER_ID,
    wanderlogShareUrl: '',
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
  // Rates & Tokyo 3% onsite taxes are hydrated directly from booking_windows_2027.json.rates[rateKey]
  // =========================================================================
  const STOP7_PRESETS = {
    '7A': {
      code: '7A',
      rateKey: '7A_twin_ro',
      hotelName: 'Hotel Gracery Ginza',
      hotelNameJP: 'ホテルグレイスリー銀座',
      addressJP: '〒104-0061 東京都中央区銀座7-10-1',
      mapCode: '675 568*55',
      phoneJP: '+81 3-6686-1000',
      officialUrl: 'https://go-fujita-kanko.reservation.jp/en/hotels/fkg002/rooms?checkin_date=20271028&checkout_date=20271031&adults=2&rooms=1',
      officialUrl3p: 'https://go-fujita-kanko.reservation.jp/en/hotels/fkg002/rooms?checkin_date=20271028&checkout_date=20271031&adults=3&rooms=1',
      officialUrl2p: 'https://go-fujita-kanko.reservation.jp/en/hotels/fkg002/rooms?checkin_date=20271028&checkout_date=20271031&adults=2&rooms=1',
      channel: 'Official (THE FUJITA MEMBERS)',
      memberAccount: 'THE FUJITA MEMBERS (Free, 60d EB)',
      checkInTime: '14:00',
      checkOutTime: '11:00',
      freeCancelRule: 'Free cancel up to 2 days prior (Oct 26, 2027)',
      parentsRoomType: '23 m² Standard Triple (3× 110 cm beds)',
      brothersRoomType: '23 m² Standard Twin (2× 110 cm beds)',
      mealPlan: 'Room Only',
      parentNote: 'Prime Ginza 6–7 chome location (3 min to Ginza Station). Standard Triple with 3 real 110 cm beds.',
      specialRequests: 'Request adjacent/same-floor rooms; standard daily cleaning; store luggage on Oct 28 arrival (~12:00).',
    },
    '7C': {
      code: '7C',
      rateKey: '7C_twin_ro',
      hotelName: 'Sotetsu Fresa Inn Ginza-Sanchome',
      hotelNameJP: '相鉄フレッサイン 銀座三丁目',
      addressJP: '〒104-0061 東京都中央区銀座3-8-4',
      mapCode: '675 659*22',
      phoneJP: '+81 3-6891-2031',
      officialUrl: 'https://booking.sotetsu-hotels.com/booking/result?code=aee7177899af9f6a74435a25e749215a&checkin=2027%2F10%2F28&checkout=2027%2F10%2F31&type=rooms&is_day_use=false&rooms=%5B%7B%22adults%22%3A2%7D%5D&locale=en&currency=JPY',
      officialUrl3p: 'https://booking.sotetsu-hotels.com/booking/result?code=aee7177899af9f6a74435a25e749215a&checkin=2027%2F10%2F28&checkout=2027%2F10%2F31&type=rooms&is_day_use=false&order=price_low_to_high&is_including_occupied=false&rooms=%5B%7B%22adults%22%3A3%7D%5D&locale=en&currency=JPY&mcp_currency=JPY',
      officialUrl2p: 'https://booking.sotetsu-hotels.com/booking/result?code=aee7177899af9f6a74435a25e749215a&checkin=2027%2F10%2F28&checkout=2027%2F10%2F31&type=rooms&is_day_use=false&order=price_low_to_high&is_including_occupied=false&rooms=%5B%7B%22adults%22%3A2%7D%5D&locale=en&currency=JPY&mcp_currency=JPY',
      channel: 'Official (Sotetsu Hotels Club)',
      memberAccount: 'Sotetsu Hotels Club (Free Member)',
      checkInTime: '15:00',
      checkOutTime: '11:00',
      freeCancelRule: 'Free cancel until 2 days prior (Oct 26, 2027)',
      parentsRoomType: 'Connecting Rooms (18.6 m² + 15.3 m², internal door & 2 bathrooms)',
      brothersRoomType: '18.6 m² Superior Twin (2× 120 cm Serta beds)',
      mealPlan: 'Room Only',
      parentNote: 'Ginza 3-chome (2 min to Ginza Station). Connecting rooms with internal door & 2 private bathrooms!',
      specialRequests: 'Confirm connecting door unlocked; place blue door tag for daily cleaning; luggage drop Oct 28.',
    },
  };

  // =========================================================================
  // LOCKED 7-STOP HOTEL BOOKINGS SEED (14 Dual-Room Rows · Pure Logistics)
  // PlannedJPY, OnsiteTaxEstJPY, and EstimateSource hydrate from booking_windows_2027.json.rates
  // =========================================================================
  const DEFAULT_HOTEL_BOOKINGS = [
    // Stop 1 - Haneda Excel Hotel Tokyu (1N, Oct 15-16)
    {
      BookingKey: 'S1_PARENTS', StopID: 1, RateKey: '1A', RatePax: '3p', City: 'Tokyo (Haneda T2)', HotelName: 'Haneda Excel Hotel Tokyu',
      HotelNameJP: '羽田エクセルホテル東急', AddressJP: '〒144-0041 東京都大田区羽田空港3-4-2 第2ターミナル2F',
      MapCode: '2 498 552*14', PhoneJP: '+81 3-5756-6000', RoomGroup: 'Parents+Sister',
      RoomType: '29 m² Triple (2× 110 cm beds + 97 cm extra)', MealPlan: 'Room Only', Status: 'Waiting',
      Channel: 'Official (Tokyu Hotels)', MemberAccount: 'Tokyu Comfort Members (Free)', BookingRef: '',
      CheckIn: '2027-10-15', CheckOut: '2027-10-16', CheckInTime: '14:00 (Late ~23:00)', CheckOutTime: '11:00 (Early ~07:45)',
      PlannedJPY: 0, ActualJPY: '', Currency: 'JPY', ActualSGD: '',
      PaymentTiming: 'PayAtProperty', PaymentMode: 'UOB Visa Signature', PaidBy: 'me',
      FreeCancelCutoff: '2027-10-14 14:59 JST', SpecialRequests: 'Late check-in ~23:00 after SQ 634 landing at T3; request adjacent to Brothers room.',
      OnsiteTaxEstJPY: 0, EmailTag: '', AttachmentURL: '', AttachmentName: '', FallbackUsed: 'FALSE',
      OfficialURL: 'https://book.tokyuhotels.co.jp/booking/result?code=0b6a556ae1463cddac3da4f466983148&checkin=2027%2F10%2F15&checkout=2027%2F10%2F16&adults=3&room_count=1&locale=en&currency=JPY',
      ParentNote: 'Directly inside Haneda Terminal 2 departure lobby, letting us step straight out to check in for our 09:00 ANA flight to Sapporo.', Notes: 'Tokyo 3% accommodation tax (effective Apr 2027) applies onsite.',
    },
    {
      BookingKey: 'S1_BROTHERS', StopID: 1, RateKey: '1A', RatePax: '2p', City: 'Tokyo (Haneda T2)', HotelName: 'Haneda Excel Hotel Tokyu',
      HotelNameJP: '羽田エクセルホテル東急', AddressJP: '〒144-0041 東京都大田区羽田空港3-4-2 第2ターミナル2F',
      MapCode: '2 498 552*14', PhoneJP: '+81 3-5756-6000', RoomGroup: 'Brothers',
      RoomType: '23 m² Standard Twin (2× 110 cm beds)', MealPlan: 'Room Only', Status: 'Waiting',
      Channel: 'Official (Tokyu Hotels)', MemberAccount: 'Tokyu Comfort Members (Free)', BookingRef: '',
      CheckIn: '2027-10-15', CheckOut: '2027-10-16', CheckInTime: '14:00 (Late ~23:00)', CheckOutTime: '11:00 (Early ~07:45)',
      PlannedJPY: 0, ActualJPY: '', Currency: 'JPY', ActualSGD: '',
      PaymentTiming: 'PayAtProperty', PaymentMode: 'UOB Visa Signature', PaidBy: 'me',
      FreeCancelCutoff: '2027-10-14 14:59 JST', SpecialRequests: 'Late check-in ~23:00 after SQ 634.',
      OnsiteTaxEstJPY: 0, EmailTag: '', AttachmentURL: '', AttachmentName: '', FallbackUsed: 'FALSE',
      OfficialURL: 'https://book.tokyuhotels.co.jp/booking/result?code=0b6a556ae1463cddac3da4f466983148&checkin=2027%2F10%2F15&checkout=2027%2F10%2F16&adults=2&room_count=1&locale=en&currency=JPY',
      ParentNote: 'Inside Haneda Terminal 2.', Notes: '',
    },
    // Stop 2 - La Vista Furano Hills (2N, Oct 16-18)
    {
      BookingKey: 'S2_PARENTS', StopID: 2, RateKey: '2A_BF', RatePax: '3p', City: 'Furano / Biei', HotelName: 'La Vista Furano Hills',
      HotelNameJP: '天然温泉 紫雲の湯 ラビスタ富良野ヒルズ', AddressJP: '〒076-0026 北海道富良野市朝日町5-14',
      MapCode: '349 032 238*72', PhoneJP: '+81 167-23-8666', RoomGroup: 'Parents+Sister',
      RoomType: '37 m² Deluxe Twin (2× 120 cm + 100 cm extra)', MealPlan: 'Breakfast Incl.', Status: 'WindowOpen',
      Channel: 'Official (Dormy Hotels)', MemberAccount: "Dormy's Free Member", BookingRef: '',
      CheckIn: '2027-10-16', CheckOut: '2027-10-18', CheckInTime: '15:00', CheckOutTime: '11:00',
      PlannedJPY: 0, ActualJPY: '', Currency: 'JPY', ActualSGD: '',
      PaymentTiming: 'PayAtProperty', PaymentMode: 'UOB Visa Signature', PaidBy: 'me',
      FreeCancelCutoff: '2027-10-15 23:59 JST', SpecialRequests: 'Parking needed (1 MPV, ¥1,000/nt); high floor if possible; confirm famous seafood breakfast buffet.',
      OnsiteTaxEstJPY: 0, EmailTag: '', AttachmentURL: '', AttachmentName: '', FallbackUsed: 'FALSE',
      OfficialURL: 'https://dormy-hotels.com/reserve/search-plan-room?checkin=2027%2F10%2F16&number_of_nights=2&search_by_tag=plan&keyword=%E5%A4%A9%E7%84%B6%E6%B8%A9%E6%B3%89%20%E7%B4%AB%E9%9B%B2%E3%81%AE%E6%B9%AF%20%E3%83%A9%E3%83%93%E3%82%B9%E3%82%BF%E5%AF%8C%E8%89%AF%E9%87%8E%E3%83%92%E3%83%AB%E3%82%BA&number_of_rooms=1&tags=&brands=&order_by=&stock_check=false&hotelId=246&planId=1195&number_of_adults[]=3&number_of_children_need_futons[]=0&number_of_children_no_need_futons[]=0',
      ParentNote: '9F rooftop natural onsen + 3 free private family baths, free late-night Yonaki Soba ramen, and Hokkaido seafood breakfast buffet.', Notes: 'Check Official Dormy vs JAPANiCAN live Oct 2027 rate.',
    },
    {
      BookingKey: 'S2_BROTHERS', StopID: 2, RateKey: '2A_BF', RatePax: '2p', City: 'Furano / Biei', HotelName: 'La Vista Furano Hills',
      HotelNameJP: '天然温泉 紫雲の湯 ラビスタ富良野ヒルズ', AddressJP: '〒076-0026 北海道富良野市朝日町5-14',
      MapCode: '349 032 238*72', PhoneJP: '+81 167-23-8666', RoomGroup: 'Brothers',
      RoomType: '18 m² Hollywood Twin (2× 110 cm beds)', MealPlan: 'Breakfast Incl.', Status: 'WindowOpen',
      Channel: 'Official (Dormy Hotels)', MemberAccount: "Dormy's Free Member", BookingRef: '',
      CheckIn: '2027-10-16', CheckOut: '2027-10-18', CheckInTime: '15:00', CheckOutTime: '11:00',
      PlannedJPY: 0, ActualJPY: '', Currency: 'JPY', ActualSGD: '',
      PaymentTiming: 'PayAtProperty', PaymentMode: 'UOB Visa Signature', PaidBy: 'me',
      FreeCancelCutoff: '2027-10-15 23:59 JST', SpecialRequests: 'Same floor as Parents+Sister room.',
      OnsiteTaxEstJPY: 0, EmailTag: '', AttachmentURL: '', AttachmentName: '', FallbackUsed: 'FALSE',
      OfficialURL: 'https://dormy-hotels.com/reserve/search-plan-room?checkin=2027%2F10%2F16&number_of_nights=2&search_by_tag=plan&keyword=%E5%A4%A9%E7%84%B6%E6%B8%A9%E6%B3%89%20%E7%B4%AB%E9%9B%B2%E3%81%AE%E6%B9%AF%20%E3%83%A9%E3%83%93%E3%82%B9%E3%82%BF%E5%AF%8C%E8%89%AF%E9%87%8E%E3%83%92%E3%83%AB%E3%82%BA&number_of_rooms=1&tags=&brands=&order_by=&stock_check=false&hotelId=246&planId=1195&number_of_adults[]=2&number_of_children_need_futons[]=0&number_of_children_no_need_futons[]=0',
      ParentNote: 'Same hotel as Parents+Sister.', Notes: '',
    },
    // Stop 3 - Takinoya Bekkan Tamanoyu (2N, Oct 18-20) - CRITICAL SCARCITY
    {
      BookingKey: 'S3_PARENTS', StopID: 3, RateKey: '3B_STD', RatePax: '3p', City: 'Noboribetsu', HotelName: 'Takinoya Bekkan Tamanoyu',
      HotelNameJP: '滝乃家別館 玉乃湯', AddressJP: '〒059-0551 北海道登別市登別温泉町31番地',
      MapCode: '603 288 308*44', PhoneJP: '+81 143-84-3332', RoomGroup: 'Parents+Sister',
      RoomType: 'Priority 1: 3p Two-Room Jap-West (~40 m² w/ unit bath)', MealPlan: 'Half Board · Std Kaiseki', Status: 'Waiting',
      Channel: 'Official (Tamanoyu 489pro)', MemberAccount: 'No membership required (Book minute 1!)', BookingRef: '',
      CheckIn: '2027-10-18', CheckOut: '2027-10-20', CheckInTime: '15:00 (Arrive ≤17:30)', CheckOutTime: '10:00',
      PlannedJPY: 0, ActualJPY: '', Currency: 'JPY', ActualSGD: '',
      PaymentTiming: 'PayNow', PaymentMode: 'UOB Visa Signature', PaidBy: 'me',
      FreeCancelCutoff: 'TBD (check 7–14 days prior)', SpecialRequests: 'CRITICAL: Secure 1 of 3 en-suite rooms FIRST! Note kaiseki dietary preferences & free onsite parking.',
      OnsiteTaxEstJPY: 0, EmailTag: '', AttachmentURL: '', AttachmentName: '', FallbackUsed: 'FALSE',
      OfficialURL: 'https://www.489pro.com/asp/489/menu.asp?id=01000034&ty=ser&list=YES&liop=1',
      ParentNote: 'Cozy 24-room traditional ryokan in the heart of Noboribetsu Onsen, featuring a milky white sulfur hot spring, private family bath, and robata hearth kaiseki dinners.', Notes: 'Includes ¥300/pax/nt Noboribetsu bathing tax + Hokkaido accommodation tax onsite.',
    },
    {
      BookingKey: 'S3_BROTHERS', StopID: 3, RateKey: '3B_STD', RatePax: '2p', City: 'Noboribetsu', HotelName: 'Takinoya Bekkan Tamanoyu',
      HotelNameJP: '滝乃家別館 玉乃湯', AddressJP: '〒059-0551 北海道登別市登別温泉町31番地',
      MapCode: '603 288 308*44', PhoneJP: '+81 143-84-3332', RoomGroup: 'Brothers',
      RoomType: 'Priority 2: 2p Two-Room Jap-West w/ bath (Fallback: Regular room + public bath)', MealPlan: 'Half Board · Std Kaiseki', Status: 'Waiting',
      Channel: 'Official (Tamanoyu 489pro)', MemberAccount: 'Fallback to 10-tatami / Jap-West Twin if 2nd en-suite sold out', BookingRef: '',
      CheckIn: '2027-10-18', CheckOut: '2027-10-20', CheckInTime: '15:00 (Arrive ≤17:30)', CheckOutTime: '10:00',
      PlannedJPY: 0, ActualJPY: '', Currency: 'JPY', ActualSGD: '',
      PaymentTiming: 'PayNow', PaymentMode: 'UOB Visa Signature', PaidBy: 'me',
      FreeCancelCutoff: 'TBD (check 7–14 days prior)', SpecialRequests: 'If 2nd en-suite unavailable, book regular non-ensuite room & use public sulfur bath/private family bath.',
      OnsiteTaxEstJPY: 0, EmailTag: '', AttachmentURL: '', AttachmentName: '', FallbackUsed: 'FALSE',
      OfficialURL: 'https://www.489pro.com/asp/489/menu.asp?id=01000034&ty=ser&list=YES&liop=1',
      ParentNote: 'Same cozy 24-room ryokan.', Notes: 'Toggle FallbackUsed if booked regular room (using public bath).',
    },
    // Stop 4 - The Lake View Toya Nonokaze Resort (2N, Oct 20-22)
    {
      BookingKey: 'S4_PARENTS', StopID: 4, RateKey: '4A', RatePax: '3p', City: 'Lake Toya', HotelName: 'The Lake View Toya Nonokaze Resort',
      HotelNameJP: 'ザ レイクビューTOYA 乃の風リゾート', AddressJP: '〒049-5721 北海道虻田郡洞爺湖町洞爺湖温泉29-1',
      MapCode: '321 519 422*03', PhoneJP: '+81 570-026571', RoomGroup: 'Parents+Sister',
      RoomType: '56 m² Nonokaze Club Jap-West (Lake View)', MealPlan: 'Half Board · Buffet', Status: 'Waiting',
      Channel: 'Official (Noguchi Kanko)', MemberAccount: 'Noguchi Kanko Free N Point (-5%)', BookingRef: '',
      CheckIn: '2027-10-20', CheckOut: '2027-10-22', CheckInTime: '15:00', CheckOutTime: '11:00',
      PlannedJPY: 0, ActualJPY: '', Currency: 'JPY', ActualSGD: '',
      PaymentTiming: 'PayAtProperty', PaymentMode: 'UOB Visa Signature', PaidBy: 'me',
      FreeCancelCutoff: '7 days prior (2027-10-13 23:59 JST)', SpecialRequests: 'Same Club wing as Brothers; free onsite parking; confirm 20:45 Lake Toya evening fireworks view!',
      OnsiteTaxEstJPY: 0, EmailTag: '', AttachmentURL: '', AttachmentName: '', FallbackUsed: 'FALSE',
      OfficialURL: 'https://book.noguchi-g.com/booking/result?code=2e3b7560ba862e0c2aee8924912b97ae&checkin=2027%2F10%2F20&checkout=2027%2F10%2F22&adults=3&room_count=1&locale=en&currency=JPY',
      ParentNote: 'Spacious 56 m² Club Lake-View room with panoramic Lake Toya views, 9F rooftop infinity onsen, Le Vent buffet dinner, and nightly lakeside fireworks (20:45).', Notes: 'Excludes onsite Toyako/Hokkaido tax + ¥100/pax/nt bathing tax.',
    },
    {
      BookingKey: 'S4_BROTHERS', StopID: 4, RateKey: '4A', RatePax: '2p', City: 'Lake Toya', HotelName: 'The Lake View Toya Nonokaze Resort',
      HotelNameJP: 'ザ レイクビューTOYA 乃の風リゾート', AddressJP: '〒049-5721 北海道虻田郡洞爺湖町洞爺湖温泉29-1',
      MapCode: '321 519 422*03', PhoneJP: '+81 570-026571', RoomGroup: 'Brothers',
      RoomType: '56 m² Nonokaze Club Deluxe Twin (Lake View)', MealPlan: 'Half Board · Buffet', Status: 'Waiting',
      Channel: 'Official (Noguchi Kanko)', MemberAccount: 'Noguchi Kanko Free N Point (-5%)', BookingRef: '',
      CheckIn: '2027-10-20', CheckOut: '2027-10-22', CheckInTime: '15:00', CheckOutTime: '11:00',
      PlannedJPY: 0, ActualJPY: '', Currency: 'JPY', ActualSGD: '',
      PaymentTiming: 'PayAtProperty', PaymentMode: 'UOB Visa Signature', PaidBy: 'me',
      FreeCancelCutoff: '7 days prior (2027-10-13 23:59 JST)', SpecialRequests: 'Same Club floor as Parents+Sister.',
      OnsiteTaxEstJPY: 0, EmailTag: '', AttachmentURL: '', AttachmentName: '', FallbackUsed: 'FALSE',
      OfficialURL: 'https://book.noguchi-g.com/booking/result?code=2e3b7560ba862e0c2aee8924912b97ae&checkin=2027%2F10%2F20&checkout=2027%2F10%2F22&adults=2&room_count=1&locale=en&currency=JPY',
      ParentNote: '56 m² Nonokaze Club Deluxe Twin.', Notes: '',
    },
    // Stop 5 - TOKYU STAY Hakodate-Asaichi Akari no Yu (3N, Oct 22-25)
    {
      BookingKey: 'S5_PARENTS', StopID: 5, RateKey: '5A', RatePax: '3p', City: 'Hakodate', HotelName: 'TOKYU STAY Hakodate-Asaichi Akari no Yu',
      HotelNameJP: '東急ステイ函館朝市 灯の湯', AddressJP: '〒040-0064 北海道函館市大手町22-1-1',
      MapCode: '86 072 197*25', PhoneJP: '+81 138-27-7109', RoomGroup: 'Parents+Sister',
      RoomType: '33 m² Corner Twin (3p, washer-dryer & kitchenette)', MealPlan: 'Room Only', Status: 'WindowOpen',
      Channel: 'Official (Tokyu Stay Member -10%)', MemberAccount: 'Tokyu Stay Free Member (-10%)', BookingRef: '',
      CheckIn: '2027-10-22', CheckOut: '2027-10-25', CheckInTime: '15:00', CheckOutTime: '11:00',
      PlannedJPY: 0, ActualJPY: '', Currency: 'JPY', ActualSGD: '',
      PaymentTiming: 'PayNow', PaymentMode: 'UOB Visa Signature', PaidBy: 'me',
      FreeCancelCutoff: 'TBD (check 2–3 days prior)', SpecialRequests: 'Confirm daily towel/trash refresh (standard Tokyu Stay policy); great mid-trip laundry stop!',
      OnsiteTaxEstJPY: 0, EmailTag: '', AttachmentURL: '', AttachmentName: '', FallbackUsed: 'FALSE',
      OfficialURL: 'https://reservation.tokyustay.co.jp/en?areaId=241&hotelCode=96eddbf21f9513b9cd91ca04a60da74e&numberRoomGuest=0%255Bindex%255D%3D1%260%255BnumberOfAdult%255D%3D3%260%255BnumberOfChildren%255D%3D0&checkIn=2027-10-22&checkOut=2027-10-25',
      ParentNote: 'Right beside Hakodate Morning Market & 4 min walk to JR Hakodate Station. Includes in-room washer-dryer and top-floor rooftop open-air onsen.', Notes: 'Rental car returned on Oct 22 upon arrival in Hakodate.',
    },
    {
      BookingKey: 'S5_BROTHERS', StopID: 5, RateKey: '5A', RatePax: '2p', City: 'Hakodate', HotelName: 'TOKYU STAY Hakodate-Asaichi Akari no Yu',
      HotelNameJP: '東急ステイ函館朝市 灯の湯', AddressJP: '〒040-0064 北海道函館市大手町22-1-1',
      MapCode: '86 072 197*25', PhoneJP: '+81 138-27-7109', RoomGroup: 'Brothers',
      RoomType: '19 m² Standard Twin (washer-dryer & mini kitchen)', MealPlan: 'Room Only', Status: 'WindowOpen',
      Channel: 'Official (Tokyu Stay Member -10%)', MemberAccount: 'Tokyu Stay Free Member (-10%)', BookingRef: '',
      CheckIn: '2027-10-22', CheckOut: '2027-10-25', CheckInTime: '15:00', CheckOutTime: '11:00',
      PlannedJPY: 0, ActualJPY: '', Currency: 'JPY', ActualSGD: '',
      PaymentTiming: 'PayAtProperty', PaymentMode: 'UOB Visa Signature', PaidBy: 'me',
      FreeCancelCutoff: '1–2 days prior', SpecialRequests: 'Same floor as Parents+Sister if possible.',
      OnsiteTaxEstJPY: 0, EmailTag: '', AttachmentURL: '', AttachmentName: '', FallbackUsed: 'FALSE',
      OfficialURL: 'https://reservation.tokyustay.co.jp/en?areaId=241&hotelCode=96eddbf21f9513b9cd91ca04a60da74e&numberRoomGuest=0%255Bindex%255D%3D1%260%255BnumberOfAdult%255D%3D2%260%255BnumberOfChildren%255D%3D0&checkIn=2027-10-22&checkOut=2027-10-25',
      ParentNote: '19 m² Standard Twin with washer-dryer.', Notes: 'Book 2+ Nights Member Rate (-10%) on Official.',
    },
    // Stop 6 - THE GATE HOTEL Sapporo by HULIC (3N, Oct 25-28)
    {
      BookingKey: 'S6_PARENTS', StopID: 6, RateKey: '6A', RatePax: '3p', City: 'Sapporo', HotelName: 'THE GATE HOTEL Sapporo by HULIC',
      HotelNameJP: 'ザ・ゲートホテル札幌 by HULIC', AddressJP: '〒060-0003 北海道札幌市中央区北3条西3丁目1-44',
      MapCode: '9 522 396*17', PhoneJP: '+81 11-206-4588', RoomGroup: 'Parents+Sister',
      RoomType: '31 m² Scenic Hollywood Triple', MealPlan: 'Room Only', Status: 'WindowOpen',
      Channel: 'Official (THE GATE HOTEL -3% 90d EB)', MemberAccount: 'THE GATE HOTEL Free Member', BookingRef: '',
      CheckIn: '2027-10-25', CheckOut: '2027-10-28', CheckInTime: '14:00', CheckOutTime: '11:00 (Early ~07:10)',
      PlannedJPY: 0, ActualJPY: '', Currency: 'JPY', ActualSGD: '',
      PaymentTiming: 'PayAtProperty', PaymentMode: 'UOB Visa Signature', PaidBy: 'me',
      FreeCancelCutoff: 'TBD (check 2 days prior)', SpecialRequests: 'Scarce Triple inventory: book promptly when Oct 2027 opens! Early checkout Oct 28 for 09:30 NH 54.',
      OnsiteTaxEstJPY: 0, EmailTag: '', AttachmentURL: '', AttachmentName: '', FallbackUsed: 'FALSE',
      OfficialURL: 'https://go-gate-hotel.reservation.jp/en/hotels/gate-sapporo/rooms?checkin_date=20271025&checkout_date=20271028&adults=3&children=0&rooms=1&currency=JPY',
      ParentNote: 'Brand-new stylish hotel (opened Dec 2025) connected directly to Sapporo underground walkway, just 4 min walk to JR Sapporo Station.', Notes: 'Excludes onsite Hokkaido + Sapporo accommodation tax.',
    },
    {
      BookingKey: 'S6_BROTHERS', StopID: 6, RateKey: '6A', RatePax: '2p', City: 'Sapporo', HotelName: 'THE GATE HOTEL Sapporo by HULIC',
      HotelNameJP: 'ザ・ゲートホテル札幌 by HULIC', AddressJP: '〒060-0003 北海道札幌市中央区北3条西3丁目1-44',
      MapCode: '9 522 396*17', PhoneJP: '+81 11-206-4588', RoomGroup: 'Brothers',
      RoomType: '26 m² Essential Twin (2 separate beds)', MealPlan: 'Room Only', Status: 'WindowOpen',
      Channel: 'Official (THE GATE HOTEL)', MemberAccount: 'THE GATE HOTEL Free Member', BookingRef: '',
      CheckIn: '2027-10-25', CheckOut: '2027-10-28', CheckInTime: '14:00', CheckOutTime: '11:00 (Early ~07:10)',
      PlannedJPY: 0, ActualJPY: '', Currency: 'JPY', ActualSGD: '',
      PaymentTiming: 'PayNow', PaymentMode: 'UOB Visa Signature', PaidBy: 'me',
      FreeCancelCutoff: 'TBD', SpecialRequests: 'Request same floor as Parents+Sister.',
      OnsiteTaxEstJPY: 0, EmailTag: '', AttachmentURL: '', AttachmentName: '', FallbackUsed: 'FALSE',
      OfficialURL: 'https://go-gate-hotel.reservation.jp/en/hotels/gate-sapporo/rooms?checkin_date=20271025&checkout_date=20271028&adults=2&children=0&rooms=1&currency=JPY',
      ParentNote: '26 m² Essential Twin.', Notes: '',
    },
    // Stop 7 - Hotel Gracery Ginza (3N, Oct 28-31) [Locked In]
    {
      BookingKey: 'S7_PARENTS', StopID: 7, RateKey: '7A_twin_ro', RatePax: '3p', City: 'Tokyo (Ginza)', HotelName: STOP7_PRESETS['7A'].hotelName,
      HotelNameJP: STOP7_PRESETS['7A'].hotelNameJP, AddressJP: STOP7_PRESETS['7A'].addressJP,
      MapCode: STOP7_PRESETS['7A'].mapCode, PhoneJP: STOP7_PRESETS['7A'].phoneJP, RoomGroup: 'Parents+Sister',
      RoomType: STOP7_PRESETS['7A'].parentsRoomType, MealPlan: 'Room Only', Status: 'WindowOpen',
      Channel: STOP7_PRESETS['7A'].channel, MemberAccount: STOP7_PRESETS['7A'].memberAccount, BookingRef: '',
      CheckIn: '2027-10-28', CheckOut: '2027-10-31', CheckInTime: '14:00', CheckOutTime: '11:00',
      PlannedJPY: 0, ActualJPY: '', Currency: 'JPY', ActualSGD: '',
      PaymentTiming: 'PayAtProperty', PaymentMode: 'UOB Visa Signature', PaidBy: 'me',
      FreeCancelCutoff: '2027-10-26 23:59 JST', SpecialRequests: STOP7_PRESETS['7A'].specialRequests,
      OnsiteTaxEstJPY: 0, EmailTag: '', AttachmentURL: '', AttachmentName: '', FallbackUsed: 'FALSE',
      OfficialURL: 'https://go-fujita-kanko.reservation.jp/en/hotels/fkg002/rooms?checkin_date=20271028&checkout_date=20271031&adults=3&rooms=1',
      ParentNote: STOP7_PRESETS['7A'].parentNote, Notes: 'Locked in: Hotel Gracery Ginza (Mode 2 · 3+2). Book via Official THE FUJITA MEMBERS.',
    },
    {
      BookingKey: 'S7_BROTHERS', StopID: 7, RateKey: '7A_twin_ro', RatePax: '2p', City: 'Tokyo (Ginza)', HotelName: STOP7_PRESETS['7A'].hotelName,
      HotelNameJP: STOP7_PRESETS['7A'].hotelNameJP, AddressJP: STOP7_PRESETS['7A'].addressJP,
      MapCode: STOP7_PRESETS['7A'].mapCode, PhoneJP: STOP7_PRESETS['7A'].phoneJP, RoomGroup: 'Brothers',
      RoomType: STOP7_PRESETS['7A'].brothersRoomType, MealPlan: 'Room Only', Status: 'WindowOpen',
      Channel: STOP7_PRESETS['7A'].channel, MemberAccount: STOP7_PRESETS['7A'].memberAccount, BookingRef: '',
      CheckIn: '2027-10-28', CheckOut: '2027-10-31', CheckInTime: '14:00', CheckOutTime: '11:00',
      PlannedJPY: 0, ActualJPY: '', Currency: 'JPY', ActualSGD: '',
      PaymentTiming: 'PayAtProperty', PaymentMode: 'UOB Visa Signature', PaidBy: 'me',
      FreeCancelCutoff: '2027-10-26 23:59 JST', SpecialRequests: 'Same floor as Parents+Sister if possible.',
      OnsiteTaxEstJPY: 0, EmailTag: '', AttachmentURL: '', AttachmentName: '', FallbackUsed: 'FALSE',
      OfficialURL: 'https://go-fujita-kanko.reservation.jp/en/hotels/fkg002/rooms?checkin_date=20271028&checkout_date=20271031&adults=2&rooms=1',
      ParentNote: '23 m² Standard Twin.', Notes: 'Brothers share the 2p room 50/50 (room-based occupancy split).',
    },
  ];

  // =========================================================================
  // PRE-SEEDED FLIGHTS (EXACT SQ/ANA MULTI-CITY) + SELF-DRIVE + HOKUTO TRAIN
  // =========================================================================
  const DEFAULT_FLIGHTS_TRANSPORT = [
    {
      LegID: 'FLT_1', Type: 'IntlFlight', Route: 'Singapore (SIN) → Tokyo (HND)', Date: '2027-10-15',
      DepTime: '13:55 SGT', ArrTime: '21:55 JST', CarrierOrVendor: 'Singapore Airlines',
      FlightOrModel: 'SQ 634 · A350-900 Medium Haul · Economy (N) (7h 00m)', TerminalOrPickup: 'Changi Terminal 2',
      Dropoff: 'Haneda Intl Terminal 3 → Shuttle/Keikyu to T2 (~15m)', PNR: '', Status: 'Confirmed',
      BaggageOrLuggage: '25 kg checked / adult', SeatOrOptions: 'Economy (N) · Free standard seat selection · 1,647 KrisFlyer mi/adult',
      PaidBy: 'self', PaymentMode: "UOB Lady's Card", CostCurrency: 'SGD', CostAmount: 6996.50, CostSGD: 6996.50,
      EmailTag: '', AttachmentURL: '', ParentNote: 'Confirmed non-stop Singapore Airlines afternoon flight to Haneda (A350-900 Medium Haul). Easy transfer from T3 to our T2 airport hotel.',
      Notes: 'Confirmed multi-city Economy Value ticket for 5 adults (SQ 634 / NH 55 / NH 54 / SQ 633). Everyone paid for their own ticket.',
    },
    {
      LegID: 'FLT_2', Type: 'DomFlight', Route: 'Tokyo (HND) → Sapporo (CTS)', Date: '2027-10-16',
      DepTime: '09:00 JST', ArrTime: '10:35 JST', CarrierOrVendor: 'All Nippon Airways (ANA · Multi-city leg 2)',
      FlightOrModel: 'NH 55 · Boeing 777-200 · Economy (W) (1h 35m)', TerminalOrPickup: 'Haneda Intl Terminal 2 (Hotel lobby level!)',
      Dropoff: 'New Chitose Terminal D', PNR: '', Status: 'Confirmed',
      BaggageOrLuggage: '25 kg checked / adult', SeatOrOptions: 'Economy (W) · Operated by ANA · Partner seat rules apply',
      PaidBy: 'self', PaymentMode: "UOB Lady's Card", CostCurrency: 'SGD', CostAmount: 0, CostSGD: 0,
      EmailTag: '', AttachmentURL: '', ParentNote: 'Confirmed morning hop from Terminal 2 (same building as our hotel!) landing at Sapporo New Chitose Terminal D at 10:35.',
      Notes: 'Confirmed Economy (W) on multi-city ticket (FLT_1). Walk out of Haneda Excel directly to ANA T2 check-in by ~07:45.',
    },
    {
      LegID: 'FLT_3', Type: 'DomFlight', Route: 'Sapporo (CTS) → Tokyo (HND)', Date: '2027-10-28',
      DepTime: '09:30 JST', ArrTime: '11:10 JST', CarrierOrVendor: 'All Nippon Airways (ANA · Multi-city leg 3)',
      FlightOrModel: 'NH 54 · Boeing 787-9 · Economy (W) (1h 40m)', TerminalOrPickup: 'New Chitose Terminal D',
      Dropoff: 'Haneda Intl Terminal 2', PNR: '', Status: 'Confirmed',
      BaggageOrLuggage: '2 pieces (confirm 23 kg/pc or 25 kg total with SQ/ANA)', SeatOrOptions: 'Economy (W) · Operated by ANA · Partner seat rules apply',
      PaidBy: 'self', PaymentMode: "UOB Lady's Card", CostCurrency: 'SGD', CostAmount: 0, CostSGD: 0,
      EmailTag: '', AttachmentURL: '', ParentNote: 'Confirmed morning flight back to Tokyo Haneda T2. Take the ~07:15 JR Rapid Airport train from Sapporo Station (~37 min).',
      Notes: 'Confirmed Economy (W) on multi-city ticket (FLT_1). Verify 2-piece baggage weight rule with SQ/ANA before departure.',
    },
    {
      LegID: 'FLT_4', Type: 'IntlFlight', Route: 'Tokyo (HND) → Singapore (SIN)', Date: '2027-10-31',
      DepTime: '16:40 JST', ArrTime: '23:20 SGT', CarrierOrVendor: 'Singapore Airlines (Multi-city leg 4)',
      FlightOrModel: 'SQ 633 · A350-900 Medium Haul · Economy (N) (7h 40m)', TerminalOrPickup: 'Haneda Intl Terminal 3 (depart Ginza ~13:30)',
      Dropoff: 'Singapore Changi Airport', PNR: '', Status: 'Confirmed',
      BaggageOrLuggage: '25 kg checked / adult', SeatOrOptions: 'Economy (N) · Free standard seat selection · 1,647 KrisFlyer mi/adult',
      PaidBy: 'self', PaymentMode: "UOB Lady's Card", CostCurrency: 'SGD', CostAmount: 0, CostSGD: 0,
      EmailTag: '', AttachmentURL: '', ParentNote: 'Confirmed afternoon flight home from Haneda T3 (A350-900 Medium Haul), leaving a leisurely final morning in Ginza before heading to the airport.',
      Notes: 'Confirmed Economy (N) on multi-city ticket (FLT_1). Total KrisFlyer earned: 3,294 mi/adult (1,647 × 2 SQ legs).',
    },
    {
      LegID: 'CAR_1', Type: 'RentalCar', Route: 'CTS Airport → Furano → Noboribetsu → Lake Toya → Hakodate Station', Date: '2027-10-16',
      DepTime: '11:15 JST (Oct 16)', ArrTime: '15:00 JST (Oct 22)', CarrierOrVendor: 'Toyota Rent a Car (JP Website · 20% Off)',
      FlightOrModel: 'W3 / W4 8-Seater MPV (Noah / Voxy / Serena / Alphard · 5 adults + 6 suitcases)', TerminalOrPickup: 'New Chitose Airport Poplar/Suzuran Branch (free shuttle from T-D)',
      Dropoff: 'Hakodate Ekimae Branch (~3 min walk to JR Hakodate Station & TOKYU STAY)', PNR: '', Status: 'Waiting',
      BaggageOrLuggage: '6 large suitcases + daypacks (fold 3rd row! Noah / Serena / Alphard class)', SeatOrOptions: 'ETC Card + 7-Day Hokkaido Expressway Pass (HEP) · Request Studless Winter Tires (mid/late Oct Furano/mountain passes) · Full CDW + NOC waiver',
      PaidBy: 'me', PaymentMode: 'UOB Visa Signature', CostCurrency: 'JPY', CostAmount: 115000, CostSGD: 930.65,
      EmailTag: '', AttachmentURL: '', ParentNote: 'Spacious 8-seater MPV (Noah / Serena / Alphard class) with plenty of legroom and trunk space for 5 adults + 6 suitcases on our 7-day Hokkaido autumn road trip from New Chitose to Hakodate Station.',
      Notes: 'Compare Toyota JP (20% off), Nissan (Serena), JR Rent-A-Car Hokkaido, and ORIX; all have branches right by JR Hakodate Station (~2–3 min walk to TOKYU STAY). Opens ~6 months ahead (Apr 16, 2027).',
    },
    {
      LegID: 'TRN_1', Type: 'Train', Route: 'Hakodate Station → Sapporo Station', Date: '2027-10-25',
      DepTime: '10:05 JST (est.)', ArrTime: '13:50 JST (est.)', CarrierOrVendor: 'JR Hokkaido · Limited Express Hokuto',
      FlightOrModel: 'Limited Express Hokuto (~3h 45m – 4h · Reserved Seats)', TerminalOrPickup: 'JR Hakodate Station (4 min walk from TOKYU STAY)',
      Dropoff: 'JR Sapporo Station (4 min walk to THE GATE HOTEL)', PNR: '', Status: 'Waiting',
      BaggageOrLuggage: 'Book oversized luggage / rear-row seats for 6 suitcases', SeatOrOptions: 'Reserve 1 month prior (Sep 25, 2027 10:00 JST / 09:00 SGT) on JR-EAST Train Reservation (Eki-net)',
      PaidBy: 'me', PaymentMode: 'UOB Visa Signature', CostCurrency: 'JPY', CostAmount: 48850, CostSGD: 395.32,
      EmailTag: '', AttachmentURL: '', ParentNote: 'Scenic coastal express train straight from Hakodate to Sapporo. Sit back, enjoy ekiben lunch boxes, and skip the highway driving.',
      Notes: 'Official JR Hokkaido fixed fare ¥9,770/adult (¥6,600 base + ¥3,170 reserved) × 5 = ¥48,850 (check Eki-net Tokudane early discount!).',
    },
  ];

  const CAR_RENTAL_PROVIDERS = [
    {
      id: 'toyota',
      shortName: 'Toyota JP',
      vendorName: 'Toyota Rent a Car (JP Website · 20% Off)',
      models: 'W3 / W4 8-Seater MPV (Noah / Voxy / Alphard)',
      pickup: 'New Chitose Airport Poplar/Suzuran Branch (free shuttle from T-D)',
      dropoff: 'Hakodate Ekimae Branch (~3 min walk to JR Hakodate Station & TOKYU STAY)',
      hakodateWalk: '~3 min walk to Hakodate Sta.',
      windowLabel: '6 mo prior (Apr 16, 2027)',
      perk: '20% off on JP site · Credit card only',
      officialUrl: 'https://rent.toyota.co.jp/',
      altUrl: 'https://rent.toyota.co.jp/eng/',
      altLabel: 'EN Site',
    },
    {
      id: 'nissan',
      shortName: 'Nissan',
      vendorName: 'Nissan Rent a Car (Hakodate Station Drop)',
      models: 'W4 / W5 8-Seater MPV (Serena e-POWER / Elgrand)',
      pickup: 'Nissan New Chitose Airport Branch (08:00–20:00, free shuttle)',
      dropoff: 'Nissan Hakodate Station Branch (22-15 Wakamatsu-cho · 09:00–19:00 · ~2 min walk)',
      hakodateWalk: '~2 min walk to Hakodate Sta.',
      windowLabel: '~6 mo prior (Apr 16, 2027)',
      perk: 'Serena dual tailgate · ETC & HEP available',
      officialUrl: 'https://nissan-rentacar.com/en/',
      altUrl: 'https://nissan-rentacar.com/shops/3B4C1',
      altLabel: 'Hakodate Branch',
    },
    {
      id: 'jr',
      shortName: 'JR Ekiren',
      vendorName: 'JR Rent-A-Car Hokkaido (Ekiren)',
      models: 'WA / WB 7–8 Seater MPV (Noah / Voxy / Serena / Alphard)',
      pickup: 'JR Rent-A-Car New Chitose Airport (08:30–20:00, free shuttle)',
      dropoff: 'JR Hakodate Station Office (13-21 Wakamatsu-cho · 08:00–19:00 · right by station)',
      hakodateWalk: '1 min (beside Hakodate Sta.)',
      windowLabel: '~3–6 mo prior',
      perk: 'Closest drop-off to JR Hakodate Station · One-way OK',
      officialUrl: 'https://www.jrh-rentacar.jp/en',
      altUrl: 'https://www.ekiren.co.jp/global/en/office/detail/A00101',
      altLabel: 'Hakodate Office',
    },
    {
      id: 'orix',
      shortName: 'ORIX',
      vendorName: 'ORIX Rent-A-Car (Hakodate Ekimae Drop)',
      models: 'WA / WB 8-Seater MPV (Noah / Voxy / Serena / Stepwgn / Alphard)',
      pickup: 'ORIX New Chitose Airport Rental Site (08:00–20:00, free shuttle)',
      dropoff: 'ORIX Hakodate Ekimae Rental Site (23-6 Wakamatsu-cho · 08:00–19:00 · 2 min walk)',
      hakodateWalk: '2 min walk to Hakodate Sta.',
      windowLabel: '~6 mo prior (Apr 16, 2027)',
      perk: 'Hokkaido seasonal promos & HEP bundles',
      officialUrl: 'https://car.orix.co.jp/eng/',
      altUrl: 'https://car.orix.co.jp/eng/shops/?md=view&shops_pk=11',
      altLabel: 'Hakodate Branch',
    },
    {
      id: 'nippon',
      shortName: 'Nippon',
      vendorName: 'Nippon Rent-A-Car (Hakodate Station Drop)',
      models: 'Minivan Class 7–10 Seater MPV (Serena / Voxy / Stepwgn / HiAce)',
      pickup: 'Nippon New Chitose Airport Office (07:00–22:00 Apr–Oct, free shuttle from T-D Gate 3)',
      dropoff: 'Nippon Hakodate Station Office (22-5 Wakamatsu-cho · 08:00–19:00 · ~3 min walk)',
      hakodateWalk: '~3 min walk to Hakodate Sta.',
      windowLabel: '210 days prior (Mar 26, 2027)',
      perk: 'JP Free Members Club discount & EN 15% off 6+ day coupon (longterm15)',
      officialUrl: 'https://www.nipponrentacar.co.jp/',
      altUrl: 'https://www.nipponrentacar.co.jp/en/nrglobal/',
      altLabel: 'EN Site',
    },
  ];

  // =========================================================================
  // 17-DAY ITINERARY SEED (Flight-Aligned + Mid/Late-Oct Sunset Times + MapCodes)
  // =========================================================================
  const DEFAULT_ITINERARY = [
    { Day: 1, Date: '2027-10-15', Location: 'Singapore → Tokyo (Haneda T2)', HotelStopID: 1, SunsetJST: '17:04 JST', CheckInOut: '', MealTimings: '', Activities: '', StopsJSON: '[]', ReservationTarget: '', ResWindowDate: '', ResStatus: '', ResRef: '', DriveLegMapCode: '', ParkingNotes: '', Notes: '' },
    { Day: 2, Date: '2027-10-16', Location: 'Haneda → CTS → Furano / Biei', HotelStopID: 2, SunsetJST: '16:40 JST', CheckInOut: '', MealTimings: '', Activities: '', StopsJSON: '[]', ReservationTarget: '', ResWindowDate: '', ResStatus: '', ResRef: '', DriveLegMapCode: '', ParkingNotes: '', Notes: '' },
    { Day: 3, Date: '2027-10-17', Location: 'Furano / Biei', HotelStopID: 2, SunsetJST: '16:38 JST', CheckInOut: '', MealTimings: '', Activities: '', StopsJSON: '[]', ReservationTarget: '', ResWindowDate: '', ResStatus: '', ResRef: '', DriveLegMapCode: '', ParkingNotes: '', Notes: '' },
    { Day: 4, Date: '2027-10-18', Location: 'Furano → Noboribetsu', HotelStopID: 3, SunsetJST: '16:43 JST', CheckInOut: '', MealTimings: '', Activities: '', StopsJSON: '[]', ReservationTarget: '', ResWindowDate: '', ResStatus: '', ResRef: '', DriveLegMapCode: '', ParkingNotes: '', Notes: '' },
    { Day: 5, Date: '2027-10-19', Location: 'Noboribetsu', HotelStopID: 3, SunsetJST: '16:41 JST', CheckInOut: '', MealTimings: '', Activities: '', StopsJSON: '[]', ReservationTarget: '', ResWindowDate: '', ResStatus: '', ResRef: '', DriveLegMapCode: '', ParkingNotes: '', Notes: '' },
    { Day: 6, Date: '2027-10-20', Location: 'Noboribetsu → Lake Toya', HotelStopID: 4, SunsetJST: '16:41 JST', CheckInOut: '', MealTimings: '', Activities: '', StopsJSON: '[]', ReservationTarget: '', ResWindowDate: '', ResStatus: '', ResRef: '', DriveLegMapCode: '', ParkingNotes: '', Notes: '' },
    { Day: 7, Date: '2027-10-21', Location: 'Lake Toya', HotelStopID: 4, SunsetJST: '16:40 JST', CheckInOut: '', MealTimings: '', Activities: '', StopsJSON: '[]', ReservationTarget: '', ResWindowDate: '', ResStatus: '', ResRef: '', DriveLegMapCode: '', ParkingNotes: '', Notes: '' },
    { Day: 8, Date: '2027-10-22', Location: 'Lake Toya → Hakodate', HotelStopID: 5, SunsetJST: '16:41 JST', CheckInOut: '', MealTimings: '', Activities: '', StopsJSON: '[]', ReservationTarget: '', ResWindowDate: '', ResStatus: '', ResRef: '', DriveLegMapCode: '', ParkingNotes: '', Notes: '' },
    { Day: 9, Date: '2027-10-23', Location: 'Hakodate', HotelStopID: 5, SunsetJST: '16:40 JST', CheckInOut: '', MealTimings: '', Activities: '', StopsJSON: '[]', ReservationTarget: '', ResWindowDate: '', ResStatus: '', ResRef: '', DriveLegMapCode: '', ParkingNotes: '', Notes: '' },
    { Day: 10, Date: '2027-10-24', Location: 'Hakodate', HotelStopID: 5, SunsetJST: '16:38 JST', CheckInOut: '', MealTimings: '', Activities: '', StopsJSON: '[]', ReservationTarget: '', ResWindowDate: '', ResStatus: '', ResRef: '', DriveLegMapCode: '', ParkingNotes: '', Notes: '' },
    { Day: 11, Date: '2027-10-25', Location: 'Hakodate → Sapporo', HotelStopID: 6, SunsetJST: '16:33 JST', CheckInOut: '', MealTimings: '', Activities: '', StopsJSON: '[]', ReservationTarget: '', ResWindowDate: '', ResStatus: '', ResRef: '', DriveLegMapCode: '', ParkingNotes: '', Notes: '' },
    { Day: 12, Date: '2027-10-26', Location: 'Sapporo', HotelStopID: 6, SunsetJST: '16:32 JST', CheckInOut: '', MealTimings: '', Activities: '', StopsJSON: '[]', ReservationTarget: '', ResWindowDate: '', ResStatus: '', ResRef: '', DriveLegMapCode: '', ParkingNotes: '', Notes: '' },
    { Day: 13, Date: '2027-10-27', Location: 'Sapporo', HotelStopID: 6, SunsetJST: '16:30 JST', CheckInOut: '', MealTimings: '', Activities: '', StopsJSON: '[]', ReservationTarget: '', ResWindowDate: '', ResStatus: '', ResRef: '', DriveLegMapCode: '', ParkingNotes: '', Notes: '' },
    { Day: 14, Date: '2027-10-28', Location: 'Sapporo (CTS) → Tokyo (Ginza)', HotelStopID: 7, SunsetJST: '16:48 JST', CheckInOut: '', MealTimings: '', Activities: '', StopsJSON: '[]', ReservationTarget: '', ResWindowDate: '', ResStatus: '', ResRef: '', DriveLegMapCode: '', ParkingNotes: '', Notes: '' },
    { Day: 15, Date: '2027-10-29', Location: 'Tokyo (Ginza)', HotelStopID: 7, SunsetJST: '16:47 JST', CheckInOut: '', MealTimings: '', Activities: '', StopsJSON: '[]', ReservationTarget: '', ResWindowDate: '', ResStatus: '', ResRef: '', DriveLegMapCode: '', ParkingNotes: '', Notes: '' },
    { Day: 16, Date: '2027-10-30', Location: 'Tokyo (Ginza)', HotelStopID: 7, SunsetJST: '16:46 JST', CheckInOut: '', MealTimings: '', Activities: '', StopsJSON: '[]', ReservationTarget: '', ResWindowDate: '', ResStatus: '', ResRef: '', DriveLegMapCode: '', ParkingNotes: '', Notes: '' },
    { Day: 17, Date: '2027-10-31', Location: 'Tokyo (HND T3) → Singapore', HotelStopID: 7, SunsetJST: '16:45 JST', CheckInOut: '', MealTimings: '', Activities: '', StopsJSON: '[]', ReservationTarget: '', ResWindowDate: '', ResStatus: '', ResRef: '', DriveLegMapCode: '', ParkingNotes: '', Notes: '' },
  ];

  // =========================================================================
  // PRE-SEEDED READINESS CHECKLIST (Accounts, Docs, Driving, Tech, Packing)
  // =========================================================================
  const DEFAULT_CHECKLIST = [
    { TaskID: 'CHK_01', Phase: 'Pre-Booking Accounts', Category: 'Accounts', Title: 'Register Free Tokyu Comfort Members (Stop 1 Haneda Excel)', Owner: 'me', DueDate: '2027-01-15', Status: 'Todo', LinkOrRef: 'https://www.tokyuhotels.co.jp/en/comfort/', Notes: 'Needed before Stop 1 Oct 2027 window opens' },
    { TaskID: 'CHK_02', Phase: 'Pre-Booking Accounts', Category: 'Accounts', Title: "Register Free Dormy's Member (Stop 2 La Vista Furano)", Owner: 'me', DueDate: '2026-12-15', Status: 'Todo', LinkOrRef: 'https://dormy-hotels.com/', Notes: 'Open NOW for Oct 2027; check member discount' },
    { TaskID: 'CHK_03', Phase: 'Pre-Booking Accounts', Category: 'Accounts', Title: 'Register Free Noguchi Kanko N Point (-5% Stop 4 Nonokaze)', Owner: 'me', DueDate: '2027-02-01', Status: 'Todo', LinkOrRef: 'https://book.noguchi-g.com/', Notes: 'Verified 5% off across both 2p & 3p Club rooms' },
    { TaskID: 'CHK_04', Phase: 'Pre-Booking Accounts', Category: 'Accounts', Title: 'Register Free Tokyu Stay Member (-10% Stop 5 Hakodate)', Owner: 'me', DueDate: '2027-02-01', Status: 'Todo', LinkOrRef: 'https://www.tokyustay.co.jp/en/', Notes: 'Beats JAPANiCAN by -¥5,000+ on Brothers room' },
    { TaskID: 'CHK_05', Phase: 'Pre-Booking Accounts', Category: 'Accounts', Title: 'Register Free THE GATE HOTEL Member (-3% Stop 6 Sapporo)', Owner: 'me', DueDate: '2027-02-01', Status: 'Todo', LinkOrRef: 'https://www.gate-hotel.jp/en/sapporo/', Notes: 'Needed for 90-day Early Bird 31 m² Triple' },
    { TaskID: 'CHK_06', Phase: 'Pre-Booking Accounts', Category: 'Accounts', Title: 'Register Free THE FUJITA MEMBERS (Stop 7A Gracery Ginza)', Owner: 'me', DueDate: '2026-12-15', Status: 'Todo', LinkOrRef: 'https://en.gracery.com/ginza/', Notes: 'Gracery Ginza Oct 2027 is OPEN NOW (locked-in Stop 7 hotel)' },
    { TaskID: 'CHK_07', Phase: 'Pre-Booking Accounts', Category: 'Accounts', Title: 'Create Toyota Rent a Car JP Account (20% off JP site) + Eki-net Account', Owner: 'me', DueDate: '2027-03-15', Status: 'Todo', LinkOrRef: 'https://rent.toyota.co.jp/', Notes: 'Car window opens Apr 16, 2027 (6 mo ahead); Eki-net for Hokuto train' },
    { TaskID: 'CHK_08', Phase: '6–12 Months', Category: 'Docs', Title: 'Check Passport Validity for All 5 Travelers (Valid past Apr 2028)', Owner: 'all', DueDate: '2027-03-01', Status: 'Todo', LinkOrRef: '', Notes: 'Ensure ≥6 months validity beyond Oct 31, 2027' },
    { TaskID: 'CHK_09', Phase: '6–12 Months', Category: 'Finance', Title: 'Confirm SQ 634 / NH 55 / NH 54 / SQ 633 Multi-City Booking & Seats', Owner: 'me', DueDate: '2027-02-01', Status: 'Done', LinkOrRef: 'https://www.singaporeair.com/', Notes: 'Flights confirmed Dec 2026! Double-check NH 54 2-piece baggage weight limit & group seating' },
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
   * Computes canonical planned & projected hotel breakdown from the 14 HotelBookings rows
   * using the room-based occupancy split (Mode M2 · 3+2 everywhere):
   *
   * Room formula (T = Parents+Sister 3p room, D = Brothers 2p room):
   *  - sisterRoomJpy      = T / 3
   *  - eachBrotherRoomJpy = D / 2 (applies equally to Me & Bro 2)
   *  - parentsRoomJpy     = (2 * T) / 3 (covered by Me)
   *  - myTotalRoomJpy     = eachBrotherRoomJpy + parentsRoomJpy
   *  - siblingPoolRoomJpy = sisterRoomJpy + 2 * eachBrotherRoomJpy (=== D + T / 3)
   *
   * Onsite tax formula (per room occupancy - pTaxJPY = 3 * t_T, bTaxJPY = 2 * t_D):
   *  - sisterTaxJpy       = pTaxJPY / 3 (= t_T)
   *  - eachBrotherTaxJpy  = bTaxJPY / 2 (= t_D)
   *  - parentsTaxJpy      = (2 * pTaxJPY) / 3 (= 2 * t_T)
   *  - myTotalTaxJpy      = eachBrotherTaxJpy + parentsTaxJpy
   *
   * Rounding convention: exact unrounded JPY is summed across all 7 stops before
   * converting to SGD via round2(totalJPY / fx), avoiding cascading rounding drift.
   */
  function computePlannedHotels(hotelBookings, fxRate) {
    const fx = toNum(fxRate, 123.57) || 123.57;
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
    let totalTaxParentsJPY = 0;
    let totalTaxMeJPY = 0;
    let totalTaxBro2JPY = 0;
    let totalTaxSisterJPY = 0;
    let bookedRoomCount = 0;
    const totalRoomCount = (hotelBookings || []).length;

    Object.keys(byStop).map(Number).sort((a, b) => a - b).forEach((sid) => {
      const s = byStop[sid];
      const pRow = s.parents || {};
      const bRow = s.brothers || {};
      const pPlanJPY = toNum(pRow.PlannedJPY, 0);
      const bPlanJPY = toNum(bRow.PlannedJPY, 0);

      const calcRoomSplit = (T, D) => {
        const parentsCov = (T * 2) / 3;
        const sisShare = T / 3;
        const broShare = D / 2;
        const siblingPool = sisShare + 2 * broShare; // === D + T / 3
        const myTotal = broShare + parentsCov;       // === D / 2 + 2T / 3
        return { parentsCov, siblingPool, meShare: broShare, bro2Share: broShare, sisShare, myTotal };
      };

      const planned = calcRoomSplit(pPlanJPY, bPlanJPY);

      // Actual uses ActualJPY if entered, otherwise falls back to PlannedJPY for live projection
      const pHasActual = pRow.ActualJPY !== '' && pRow.ActualJPY !== null && pRow.ActualJPY !== undefined && Number(pRow.ActualJPY) > 0;
      const bHasActual = bRow.ActualJPY !== '' && bRow.ActualJPY !== null && bRow.ActualJPY !== undefined && Number(bRow.ActualJPY) > 0;
      const pEffJPY = pHasActual ? toNum(pRow.ActualJPY, pPlanJPY) : pPlanJPY;
      const bEffJPY = bHasActual ? toNum(bRow.ActualJPY, bPlanJPY) : bPlanJPY;
      const actual = calcRoomSplit(pEffJPY, bEffJPY);

      const isBookedStatus = (st) => ['BookedFreeCancel', 'Rechecked', 'PaidLocked'].includes(String(st));
      if (isBookedStatus(pRow.Status)) bookedRoomCount++;
      if (isBookedStatus(bRow.Status)) bookedRoomCount++;

      // On-site accommodation & onsen bathing taxes split strictly per room occupancy
      const pTaxJPY = toNum(pRow.OnsiteTaxEstJPY, 0);
      const bTaxJPY = toNum(bRow.OnsiteTaxEstJPY, 0);
      const stopTaxJPY = pTaxJPY + bTaxJPY;
      const stopTaxParentsJPY = (pTaxJPY * 2) / 3; // 2 * t_T
      const stopTaxSisterJPY = pTaxJPY / 3;         // t_T
      const stopTaxBroJPY = bTaxJPY / 2;            // t_D
      const stopTaxMyTotalJPY = stopTaxBroJPY + stopTaxParentsJPY;

      totalOnsiteTaxJPY += stopTaxJPY;
      totalTaxParentsJPY += stopTaxParentsJPY;
      totalTaxMeJPY += stopTaxBroJPY;
      totalTaxBro2JPY += stopTaxBroJPY;
      totalTaxSisterJPY += stopTaxSisterJPY;

      totalParentsCoverageJPY += planned.parentsCov;
      totalMeHotelJPY += planned.meShare;
      totalBro2HotelJPY += planned.bro2Share;
      totalSisterHotelJPY += planned.sisShare;

      totalActualParentsJPY += actual.parentsCov;
      totalActualMeJPY += actual.meShare;
      totalActualBro2JPY += actual.bro2Share;
      totalActualSisterJPY += actual.sisShare;

      const pBooked = pHasActual || isBookedStatus(pRow.Status);
      const bBooked = bHasActual || isBookedStatus(bRow.Status);
      const stopPriceSource = (pBooked && bBooked)
        ? 'booked'
        : ((pBooked || bBooked)
          ? 'partial_booked'
          : ((pRow.PriceSource === 'manual' || bRow.PriceSource === 'manual')
            ? 'manual'
            : ((pRow.LiveOfficialPriceApplied || bRow.LiveOfficialPriceApplied) ? 'live_official' : 'benchmark')));

      const pEstSrc = pRow.EstimateSource || '';
      const bEstSrc = bRow.EstimateSource || '';
      const stopEstimateSource = (pEstSrc && bEstSrc && pEstSrc !== bEstSrc)
        ? `${pEstSrc} / ${bEstSrc}`
        : (pEstSrc || bEstSrc || pRow.Channel || '');
      const stopLiveLabel = [pRow.LiveOfficialPriceLabel, bRow.LiveOfficialPriceLabel].filter(Boolean).join(' · ');
      const stopLiveProbedAt = pRow.LiveOfficialProbedAt || bRow.LiveOfficialProbedAt || '';

      stops.push({
        stopId: sid,
        city: s.city,
        hotelName: s.hotelName,
        priceSource: stopPriceSource,
        estimateSource: stopEstimateSource,
        livePriceLabel: stopLiveLabel,
        liveProbedAt: stopLiveProbedAt,
        plannedParentsRoomJPY: pPlanJPY,
        plannedBrothersRoomJPY: bPlanJPY,
        actualParentsRoomJPY: pHasActual ? pEffJPY : 0,
        actualBrothersRoomJPY: bHasActual ? bEffJPY : 0,
        pHasActual,
        bHasActual,
        plannedTotalJPY: pPlanJPY + bPlanJPY,
        actualOrProjJPY: pEffJPY + bEffJPY,
        hasActual: pHasActual || bHasActual,
        plannedParentsJPY: planned.parentsCov,
        plannedEachBrotherJPY: planned.meShare,
        plannedSisterJPY: planned.sisShare,
        plannedMyTotalJPY: planned.myTotal,
        plannedPoolJPY: planned.siblingPool,
        plannedParentsSGD: round2(planned.parentsCov / fx),
        plannedMeSGD: round2(planned.meShare / fx),
        plannedBro2SGD: round2(planned.bro2Share / fx),
        plannedEachBrotherSGD: round2(planned.meShare / fx),
        plannedSisterSGD: round2(planned.sisShare / fx),
        plannedMyTotalSGD: round2(planned.myTotal / fx),
        plannedPoolSGD: round2(planned.siblingPool / fx),
        plannedTotalSGD: round2((pPlanJPY + bPlanJPY) / fx),
        actualParentsJPY: actual.parentsCov,
        actualEachBrotherJPY: actual.meShare,
        actualSisterJPY: actual.sisShare,
        actualMyTotalJPY: actual.myTotal,
        actualPoolJPY: actual.siblingPool,
        actualParentsSGD: round2(actual.parentsCov / fx),
        actualMeSGD: round2(actual.meShare / fx),
        actualBro2SGD: round2(actual.bro2Share / fx),
        actualEachBrotherSGD: round2(actual.meShare / fx),
        actualSisterSGD: round2(actual.sisShare / fx),
        actualMyTotalSGD: round2(actual.myTotal / fx),
        actualPoolSGD: round2(actual.siblingPool / fx),
        actualOrProjTotalSGD: round2((pEffJPY + bEffJPY) / fx),
        onsiteTaxJPY: stopTaxJPY,
        onsiteTaxSGD: round2(stopTaxJPY / fx),
        onsiteTaxParentsJPY: stopTaxParentsJPY,
        onsiteTaxBroJPY: stopTaxBroJPY,
        onsiteTaxSisterJPY: stopTaxSisterJPY,
        onsiteTaxMyTotalJPY: stopTaxMyTotalJPY,
        onsiteTaxParentsSGD: round2(stopTaxParentsJPY / fx),
        onsiteTaxMeSGD: round2(stopTaxBroJPY / fx),
        onsiteTaxBro2SGD: round2(stopTaxBroJPY / fx),
        onsiteTaxSisterSGD: round2(stopTaxSisterJPY / fx),
        onsiteTaxMyTotalSGD: round2(stopTaxMyTotalJPY / fx),
      });
    });

    const taxParentsSGD = round2(totalTaxParentsJPY / fx);
    const taxMeSGD = round2(totalTaxMeJPY / fx);
    const taxBro2SGD = round2(totalTaxBro2JPY / fx);
    const taxSisterSGD = round2(totalTaxSisterJPY / fx);
    const taxMyTotalSGD = round2((totalTaxMeJPY + totalTaxParentsJPY) / fx);

    return {
      fx,
      stops,
      bookedRoomCount,
      totalRoomCount,
      onsiteTaxTotalJPY: totalOnsiteTaxJPY,
      onsiteTaxTotalSGD: round2(totalOnsiteTaxJPY / fx),
      onsiteTax: {
        totalJPY: totalOnsiteTaxJPY,
        totalSGD: round2(totalOnsiteTaxJPY / fx),
        parentsCoverageJPY: totalTaxParentsJPY,
        eachBrotherJPY: totalTaxMeJPY,
        sisterJPY: totalTaxSisterJPY,
        myTotalJPY: totalTaxMeJPY + totalTaxParentsJPY,
        parentsCoverageSGD: taxParentsSGD,
        meShareSGD: taxMeSGD,
        bro2ShareSGD: taxBro2SGD,
        eachBrotherSGD: taxMeSGD,
        sisterShareSGD: taxSisterSGD,
        myTotalSGD: taxMyTotalSGD,
      },
      planned: {
        parentsCoverageJPY: totalParentsCoverageJPY,
        eachBrotherJPY: totalMeHotelJPY,
        sisterJPY: totalSisterHotelJPY,
        myTotalJPY: totalMeHotelJPY + totalParentsCoverageJPY,
        siblingPoolJPY: totalMeHotelJPY + totalBro2HotelJPY + totalSisterHotelJPY,
        grandTotalJPY: totalParentsCoverageJPY + totalMeHotelJPY + totalBro2HotelJPY + totalSisterHotelJPY,
        parentsCoverageSGD: round2(totalParentsCoverageJPY / fx),
        meShareSGD: round2(totalMeHotelJPY / fx),
        bro2ShareSGD: round2(totalBro2HotelJPY / fx),
        eachBrotherSGD: round2(totalMeHotelJPY / fx),
        sisterShareSGD: round2(totalSisterHotelJPY / fx),
        myTotalSGD: round2((totalMeHotelJPY + totalParentsCoverageJPY) / fx),
        siblingPoolSGD: round2((totalMeHotelJPY + totalBro2HotelJPY + totalSisterHotelJPY) / fx),
        grandTotalSGD: round2((totalParentsCoverageJPY + totalMeHotelJPY + totalBro2HotelJPY + totalSisterHotelJPY) / fx),
      },
      projected: {
        parentsCoverageJPY: totalActualParentsJPY,
        eachBrotherJPY: totalActualMeJPY,
        sisterJPY: totalActualSisterJPY,
        myTotalJPY: totalActualMeJPY + totalActualParentsJPY,
        siblingPoolJPY: totalActualMeJPY + totalActualBro2JPY + totalActualSisterJPY,
        grandTotalJPY: totalActualParentsJPY + totalActualMeJPY + totalActualBro2JPY + totalActualSisterJPY,
        parentsCoverageSGD: round2(totalActualParentsJPY / fx),
        meShareSGD: round2(totalActualMeJPY / fx),
        bro2ShareSGD: round2(totalActualBro2JPY / fx),
        eachBrotherSGD: round2(totalActualMeJPY / fx),
        sisterShareSGD: round2(totalActualSisterJPY / fx),
        myTotalSGD: round2((totalActualMeJPY + totalActualParentsJPY) / fx),
        siblingPoolSGD: round2((totalActualMeJPY + totalActualBro2JPY + totalActualSisterJPY) / fx),
        grandTotalSGD: round2((totalActualParentsJPY + totalActualMeJPY + totalActualBro2JPY + totalActualSisterJPY) / fx),
      },
    };
  }

  // =========================================================================
  // SHARED TRIP POT ENGINE (PRE-TRIP ESTIMATOR, FUNDING & ON-TRIP TRACKER)
  // =========================================================================
  const DEFAULT_STARTER_ATTRACTIONS = [
    // Furano / Biei (Days 2-3)
    { id: 'wl_ningle_terrace', name: 'Ningle Terrace', day: 2, area: 'Furano', source: 'wanderlog', currency: 'JPY', costPerPax: 0, included: true },
    { id: 'st_furano_ropeway', name: 'Furano Ropeway (Autumn Views)', day: 3, area: 'Furano', source: 'starter', currency: 'JPY', costPerPax: 3100, included: true },
    { id: 'st_biei_gardens', name: 'Shikisai-no-Oka & Blue Pond', day: 3, area: 'Biei', source: 'starter', currency: 'JPY', costPerPax: 500, included: true },
    // Noboribetsu (Days 4-5)
    { id: 'st_hell_valley', name: 'Jigokudani (Hell Valley) & Footbath', day: 5, area: 'Noboribetsu', source: 'starter', currency: 'JPY', costPerPax: 0, included: true },
    { id: 'st_date_jidaimura', name: 'Noboribetsu Date Jidaimura', day: 5, area: 'Noboribetsu', source: 'starter', currency: 'JPY', costPerPax: 3300, included: true },
    // Lake Toya (Days 6-7)
    { id: 'st_usuzan_ropeway', name: 'Mt. Usu Ropeway', day: 6, area: 'Lake Toya', source: 'starter', currency: 'JPY', costPerPax: 2000, included: true },
    { id: 'st_toya_cruise', name: 'Lake Toya Sightseeing Cruise', day: 7, area: 'Lake Toya', source: 'starter', currency: 'JPY', costPerPax: 1600, included: true },
    // Hakodate (Days 8-10)
    { id: 'st_hakodate_ropeway', name: 'Mt. Hakodate Ropeway (Round-Trip)', day: 8, area: 'Hakodate', source: 'starter', currency: 'JPY', costPerPax: 1800, included: true },
    { id: 'st_goryokaku_tower', name: 'Goryokaku Tower', day: 9, area: 'Hakodate', source: 'starter', currency: 'JPY', costPerPax: 1200, included: true },
    { id: 'st_hakodate_tram', name: 'Hakodate Tram 1-Day Pass', day: 9, area: 'Hakodate', source: 'starter', currency: 'JPY', costPerPax: 600, included: true },
    // Sapporo / Otaru (Days 11-13)
    { id: 'st_moiwa_ropeway', name: 'Mt. Moiwa Ropeway & Cable Car', day: 11, area: 'Sapporo', source: 'starter', currency: 'JPY', costPerPax: 2100, included: true },
    { id: 'st_shiroi_koibito', name: 'Shiroi Koibito Park', day: 12, area: 'Sapporo', source: 'starter', currency: 'JPY', costPerPax: 800, included: true },
    { id: 'st_sapporo_tv', name: 'Sapporo TV Tower', day: 12, area: 'Sapporo', source: 'starter', currency: 'JPY', costPerPax: 1000, included: true },
    { id: 'st_otaru_cruise', name: 'Otaru Canal Cruise (Day Trip)', day: 13, area: 'Otaru', source: 'starter', currency: 'JPY', costPerPax: 1800, included: true },
    // Tokyo (Days 14-16)
    { id: 'st_teamlab', name: 'teamLab Planets / Borderless', day: 15, area: 'Tokyo', source: 'starter', currency: 'JPY', costPerPax: 4800, included: true },
    { id: 'st_shibuya_sky', name: 'Shibuya Sky Observation Deck', day: 15, area: 'Tokyo', source: 'starter', currency: 'JPY', costPerPax: 2700, included: true },
    { id: 'st_disneysea', name: 'Tokyo DisneySea (1-Day Passport)', day: 16, area: 'Tokyo', source: 'starter', currency: 'JPY', costPerPax: 10900, included: true },
  ];

  const POT_BOUNDARY_RULE_TEXT = 'Eat & Experience = Shared Pot (JPY 175,000/pax upfront, burn-to-zero; optional Day 16 Ginza A5 Wagyu only if excess remains at Day 14; Hard Stop at ¥0 -> balance goes negative for pay-as-we-go / end split; 1/5 refund only if a major ticket is cancelled and excess > ~S$500 / ¥62,000). Wear, Keep & Move (shopping, personal Suica/IC taps, insurance, eSIM) = Own card.';

  const DEFAULT_SHARED_POT_CONFIG = {
    version: 3,
    foodMode: 'day_types', // 'day_types' | 'flat'
    flatFoodPerPaxSGD: 860,
    dayTypes: {
      fullDays: { count: 9, rateSGD: 60 },
      bfDays: { count: 2, rateSGD: 40 },
      hbDays: { count: 4, rateSGD: 25 },
      flightDays: { count: 2, totalSGD: 40 },
      snackBufferSGD: 100,
    },
    attractionsSourceMode: 'all', // 'all' (Starter + Wanderlog + Custom) | 'wanderlog_only'
    attractions: DEFAULT_STARTER_ATTRACTIONS,
    includeHotelTaxesInPot: true,
    includeJrHokutoInPot: true,
    perPersonContributionJPY: 175000,
    cashPouchTargetJPY: 120000,
    cashPouchActualCountJPY: null, // null = uncounted / pre-trip (equals cashPouchTargetJPY)
    cashPouchCountUpdatedAt: '',
    fundingStatus: {
      cyFunded: false,
      qyFunded: false,
    },
    activeTripDayOverride: null,
  };

  function slugifyAttractionName(name) {
    return String(name || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48) || 'item';
  }

  function normalizeAttractionItem(raw, idx) {
    if (!raw || typeof raw !== 'object') return null;
    const name = String(raw.name || '').trim();
    if (!name) return null;
    const src = ['wanderlog', 'starter', 'custom'].includes(raw.source) ? raw.source : 'custom';
    const cur = String(raw.currency || 'JPY').toUpperCase() === 'SGD' ? 'SGD' : 'JPY';
    const id = String(raw.id || `${src === 'wanderlog' ? 'wl' : src === 'starter' ? 'st' : 'cu'}_${slugifyAttractionName(name)}_${idx || 0}`).trim();
    const dayNum = raw.day !== '' && raw.day !== null && raw.day !== undefined && Number.isFinite(Number(raw.day)) && Number(raw.day) > 0
      ? Math.round(Number(raw.day))
      : null;
    return {
      id,
      name,
      day: dayNum,
      area: String(raw.area || '').trim(),
      source: src,
      currency: cur,
      costPerPax: Math.max(0, round2(toNum(raw.costPerPax, 0))),
      included: raw.included !== false,
    };
  }

  function extractWanderlogSights(itinerary) {
    const seenNames = new Set();
    const out = [];
    (itinerary || []).forEach((dayRow) => {
      const dayNum = Number(dayRow && dayRow.Day) || null;
      const loc = String((dayRow && dayRow.Location) || '').trim();
      let stops = [];
      try {
        stops = typeof dayRow.StopsJSON === 'string'
          ? JSON.parse(dayRow.StopsJSON || '[]')
          : (Array.isArray(dayRow.StopsJSON) ? dayRow.StopsJSON : []);
      } catch (_) {
        stops = [];
      }
      if (!Array.isArray(stops)) return;
      stops.forEach((st) => {
        if (!st || typeof st !== 'object') return;
        const cat = String(st.category || 'sight').toLowerCase();
        if (cat !== 'sight') return;
        const name = String(st.name || '').trim();
        if (!name) return;
        const normKey = name.toLowerCase().replace(/\s+/g, ' ');
        if (seenNames.has(normKey)) return;
        seenNames.add(normKey);
        out.push({
          id: `wl_${slugifyAttractionName(name)}`,
          name,
          day: dayNum,
          area: loc.split('→').pop().trim().slice(0, 24),
          source: 'wanderlog',
          currency: 'JPY',
          costPerPax: 0,
          included: true,
        });
      });
    });
    return out;
  }

  function syncWanderlogAttractions(config, itinerary, options) {
    const opts = options || {};
    const baseCfg = Object.assign({}, config || {});
    const existing = Array.isArray(baseCfg.attractions)
      ? baseCfg.attractions.map((a, i) => normalizeAttractionItem(a, i)).filter(Boolean)
      : DEFAULT_STARTER_ATTRACTIONS.map((a, i) => normalizeAttractionItem(a, i));

    const wlSights = extractWanderlogSights(itinerary);
    const byId = {};
    const byNormName = {};
    existing.forEach((item) => {
      byId[item.id] = item;
      byNormName[item.name.toLowerCase().replace(/\s+/g, ' ')] = item;
    });

    let addedCount = 0;
    wlSights.forEach((ws) => {
      const normKey = ws.name.toLowerCase().replace(/\s+/g, ' ');
      const match = byId[ws.id] || byNormName[normKey];
      if (match) {
        // Promote matching item to wanderlog source and update day tag while keeping user's cost & toggle intact
        if (match.source === 'starter') match.source = 'wanderlog';
        if (ws.day && !match.day) match.day = ws.day;
        if (ws.area && !match.area) match.area = ws.area;
      } else {
        existing.push(ws);
        byId[ws.id] = ws;
        byNormName[normKey] = ws;
        addedCount += 1;
      }
    });

    baseCfg.attractions = existing;
    if (opts.sourceMode === 'wanderlog_only' || opts.sourceMode === 'all') {
      baseCfg.attractionsSourceMode = opts.sourceMode;
    }
    return { config: baseCfg, addedCount, wanderlogTotal: wlSights.length };
  }

  function parseSharedPotConfig(settings, itinerary) {
    const rawStr = settings && settings.sharedPotConfigJSON;
    let parsed = null;
    if (rawStr && typeof rawStr === 'string') {
      try {
        parsed = JSON.parse(rawStr);
      } catch (_) {
        parsed = null;
      }
    } else if (rawStr && typeof rawStr === 'object') {
      parsed = rawStr;
    }

    const p = (parsed && typeof parsed === 'object') ? parsed : {};
    const dt = (p.dayTypes && typeof p.dayTypes === 'object') ? p.dayTypes : {};
    const fsObj = (p.fundingStatus && typeof p.fundingStatus === 'object') ? p.fundingStatus : {};

    const hasSavedAttractions = Array.isArray(p.attractions);
    const rawAttractions = hasSavedAttractions
      ? p.attractions.map((a, i) => normalizeAttractionItem(a, i)).filter(Boolean)
      : DEFAULT_STARTER_ATTRACTIONS.map((a, i) => normalizeAttractionItem(a, i));

    const hasExplicitJpyContrib = p.perPersonContributionJPY !== undefined && p.perPersonContributionJPY !== null && p.perPersonContributionJPY !== '' && Number.isFinite(Number(p.perPersonContributionJPY));
    const perPersonContributionJPY = hasExplicitJpyContrib
      ? Math.max(0, Math.round(Number(p.perPersonContributionJPY)))
      : DEFAULT_SHARED_POT_CONFIG.perPersonContributionJPY;

    const hasManualCashCount = p.cashPouchActualCountJPY !== undefined && p.cashPouchActualCountJPY !== null && p.cashPouchActualCountJPY !== '' && Number.isFinite(Number(p.cashPouchActualCountJPY));
    const cashPouchActualCountJPY = hasManualCashCount
      ? Math.max(0, Math.round(Number(p.cashPouchActualCountJPY)))
      : null;

    const cfg = {
      version: 3,
      foodMode: p.foodMode === 'flat' ? 'flat' : (p.foodMode === 'day_types' ? 'day_types' : DEFAULT_SHARED_POT_CONFIG.foodMode),
      flatFoodPerPaxSGD: Math.max(0, round2(toNum(p.flatFoodPerPaxSGD, DEFAULT_SHARED_POT_CONFIG.flatFoodPerPaxSGD))),
      dayTypes: {
        fullDays: {
          count: Math.max(0, Math.round(toNum(dt.fullDays && dt.fullDays.count, DEFAULT_SHARED_POT_CONFIG.dayTypes.fullDays.count))),
          rateSGD: Math.max(0, round2(toNum(dt.fullDays && dt.fullDays.rateSGD, DEFAULT_SHARED_POT_CONFIG.dayTypes.fullDays.rateSGD))),
        },
        bfDays: {
          count: Math.max(0, Math.round(toNum(dt.bfDays && dt.bfDays.count, DEFAULT_SHARED_POT_CONFIG.dayTypes.bfDays.count))),
          rateSGD: Math.max(0, round2(toNum(dt.bfDays && dt.bfDays.rateSGD, DEFAULT_SHARED_POT_CONFIG.dayTypes.bfDays.rateSGD))),
        },
        hbDays: {
          count: Math.max(0, Math.round(toNum(dt.hbDays && dt.hbDays.count, DEFAULT_SHARED_POT_CONFIG.dayTypes.hbDays.count))),
          rateSGD: Math.max(0, round2(toNum(dt.hbDays && dt.hbDays.rateSGD, DEFAULT_SHARED_POT_CONFIG.dayTypes.hbDays.rateSGD))),
        },
        flightDays: {
          count: Math.max(0, Math.round(toNum(dt.flightDays && dt.flightDays.count, DEFAULT_SHARED_POT_CONFIG.dayTypes.flightDays.count))),
          totalSGD: Math.max(0, round2(toNum(dt.flightDays && dt.flightDays.totalSGD, DEFAULT_SHARED_POT_CONFIG.dayTypes.flightDays.totalSGD))),
        },
        snackBufferSGD: Math.max(0, round2(toNum(dt.snackBufferSGD, DEFAULT_SHARED_POT_CONFIG.dayTypes.snackBufferSGD))),
      },
      attractionsSourceMode: p.attractionsSourceMode === 'wanderlog_only' ? 'wanderlog_only' : 'all',
      attractions: rawAttractions,
      includeHotelTaxesInPot: p.includeHotelTaxesInPot !== undefined ? Boolean(p.includeHotelTaxesInPot) : DEFAULT_SHARED_POT_CONFIG.includeHotelTaxesInPot,
      includeJrHokutoInPot: p.includeJrHokutoInPot !== undefined ? Boolean(p.includeJrHokutoInPot) : DEFAULT_SHARED_POT_CONFIG.includeJrHokutoInPot,
      perPersonContributionJPY,
      cashPouchTargetJPY: Math.max(0, Math.round(toNum(p.cashPouchTargetJPY, DEFAULT_SHARED_POT_CONFIG.cashPouchTargetJPY))),
      cashPouchActualCountJPY,
      cashPouchCountUpdatedAt: String(p.cashPouchCountUpdatedAt || '').trim(),
      fundingStatus: {
        cyFunded: Boolean(fsObj.cyFunded),
        qyFunded: Boolean(fsObj.qyFunded),
        parentsContribute: Boolean(fsObj.parentsContribute),
        parentsContributionJPY: Math.max(0, Math.round(toNum(fsObj.parentsContributionJPY, 0))),
        parentsFunded: Boolean(fsObj.parentsFunded),
      },
      activeTripDayOverride: (p.activeTripDayOverride !== null && p.activeTripDayOverride !== undefined && p.activeTripDayOverride !== '' && Number(p.activeTripDayOverride) >= 1 && Number(p.activeTripDayOverride) <= 17)
        ? Math.round(Number(p.activeTripDayOverride))
        : null,
    };

    if (Array.isArray(itinerary) && itinerary.length > 0) {
      return syncWanderlogAttractions(cfg, itinerary).config;
    }
    return cfg;
  }

  function getExpenseAllocationType(exp) {
    if (!exp || typeof exp !== 'object') return 'custom';
    const allocField = String(exp.AllocationType || '').trim().toLowerCase();
    const rule = String(exp.SplitRule || '').trim();
    if (allocField === 'shared_pot' || rule === 'Shared_Pot') return 'shared_pot';
    if (allocField === 'zy_car' || rule === 'ZY_Car_Expense') return 'zy_car';
    return 'custom';
  }

  function computeTripDayProgress(activeTripDayOverride, nowDate) {
    const TOTAL_DAYS = 17;
    if (activeTripDayOverride !== null && activeTripDayOverride !== undefined && Number(activeTripDayOverride) >= 1 && Number(activeTripDayOverride) <= TOTAL_DAYS) {
      const d = Math.round(Number(activeTripDayOverride));
      const rem = TOTAL_DAYS - d + 1;
      return {
        currentDay: d,
        remainingDays: rem,
        totalDays: TOTAL_DAYS,
        isSimulated: true,
        label: `Day ${d} Check-In (${rem} day${rem === 1 ? '' : 's'} left)`,
      };
    }

    const now = nowDate instanceof Date ? nowDate : new Date();
    // Compute JST calendar date offset from 2027-10-15
    const jstMs = now.getTime() + 9 * 3600 * 1000;
    const jstDate = new Date(jstMs);
    const todayUtcMid = Date.UTC(jstDate.getUTCFullYear(), jstDate.getUTCMonth(), jstDate.getUTCDate());
    const startUtcMid = Date.UTC(2027, 9, 15); // Oct 15, 2027
    const diffDays = Math.floor((todayUtcMid - startUtcMid) / 86400000);

    if (diffDays < 0) {
      return {
        currentDay: 0,
        remainingDays: TOTAL_DAYS,
        totalDays: TOTAL_DAYS,
        isSimulated: false,
        label: `Pre-Trip (${TOTAL_DAYS} full trip days)`,
      };
    }
    if (diffDays >= TOTAL_DAYS) {
      return {
        currentDay: TOTAL_DAYS + 1,
        remainingDays: 0,
        totalDays: TOTAL_DAYS,
        isSimulated: false,
        label: 'Trip Complete (Final Settle-Up)',
      };
    }
    const curDay = diffDays + 1;
    const rem = TOTAL_DAYS - curDay + 1;
    return {
      currentDay: curDay,
      remainingDays: rem,
      totalDays: TOTAL_DAYS,
      isSimulated: false,
      label: `Live Day ${curDay} (${rem} day${rem === 1 ? '' : 's'} left)`,
    };
  }

  /**
   * Allocates a single expense row into exact SGD shares for:
   *  - meShareSGD (Organizer's own personal share)
   *  - parentsShareSGD (Parents' share - ALWAYS attributed to Me's total cost!)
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
    const amountJPY = currency === 'JPY'
      ? Math.round(orig)
      : Math.round(amountSGD * fx);

    const rule = String(exp.SplitRule || 'Equal_3_Siblings');
    const allocationType = getExpenseAllocationType(exp);
    let me = 0, parents = 0, bro2 = 0, sister = 0;

    if (rule === 'Shared_Pot' || allocationType === 'shared_pot') {
      // Strict 5-way flat split drawn from the Shared Trip Pot (ZY 3/5 [1 own + 2 parents], CY 1/5, QY 1/5)
      parents = round2((amountSGD * 2) / 5);
      bro2 = round2(amountSGD / 5);
      sister = round2(amountSGD / 5);
      me = round2(amountSGD - parents - bro2 - sister);
    } else if (rule === 'ZY_Car_Expense' || allocationType === 'zy_car') {
      // 100% ZY Own, S$0 siblings, S$0 parents, excluded from Shared Trip Pot
      me = amountSGD;
      parents = 0;
      bro2 = 0;
      sister = 0;
    } else if (rule === 'Custom') {
      me = round2(toNum(exp.MeShareSGD, 0));
      parents = round2(toNum(exp.ParentsShareSGD, 0));
      bro2 = round2(toNum(exp.Bro2ShareSGD, 0));
      sister = round2(toNum(exp.SisterShareSGD, 0));
    } else if (rule === 'Hotel_ParentsAndSister_3p') {
      // Room-based occupancy split: 2/3 Parents (covered by Me), 1/3 Sister, 0 Brothers
      parents = round2((amountSGD * 2) / 3);
      sister = round2(amountSGD - parents);
      me = 0;
      bro2 = 0;
    } else if (rule === 'Hotel_Brothers_2p' || rule === 'Hotel_Brothers_TokyoTwin' || rule === 'Brothers_Only') {
      // Room-based occupancy split: 50% Me, 50% Bro 2, 0 Sister (also handles legacy Hotel_Brothers_TokyoTwin rows)
      bro2 = round2(amountSGD / 2);
      me = round2(amountSGD - bro2);
      sister = 0;
      parents = 0;
    } else if (rule === 'Equal_3_Siblings') {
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
    } else if (rule === 'Bro2_Only') {
      bro2 = amountSGD;
    } else if (rule === 'Sister_Only') {
      sister = amountSGD;
    } else {
      me = amountSGD;
    }

    return {
      allocationType,
      amountSGD,
      amountJPY,
      meShareSGD: me,
      parentsShareSGD: parents,
      bro2ShareSGD: bro2,
      sisterShareSGD: sister,
      myTotalLiabilitySGD: round2(me + parents), // Organizer covers own share + Parents ALWAYS
    };
  }

  function evaluateSharedPot(state, hotelSummary, trnInfo, fx) {
    const cfg = parseSharedPotConfig(state && state.settings, state && state.itinerary);
    const rate = toNum(fx, 123.57) || 123.57;

    // 1. Food, Drinks & Snacks Base (Flat or Day-Types + Konbini/Street Snacks/Take-Home Food Buffer)
    const dt = cfg.dayTypes;
    const dayTypesTotalDays = dt.fullDays.count + dt.bfDays.count + dt.hbDays.count + dt.flightDays.count;
    const dayTypesMealsOnlySGD = round2(
      dt.fullDays.count * dt.fullDays.rateSGD +
      dt.bfDays.count * dt.bfDays.rateSGD +
      dt.hbDays.count * dt.hbDays.rateSGD +
      dt.flightDays.totalSGD
    );
    const snackBufferSGD = round2(toNum(dt.snackBufferSGD, 100));
    const dayTypesPerPaxSGD = round2(dayTypesMealsOnlySGD + snackBufferSGD);
    const foodPerPaxSGD = cfg.foodMode === 'day_types' ? dayTypesPerPaxSGD : cfg.flatFoodPerPaxSGD;
    const foodTotalSGD = round2(foodPerPaxSGD * 5);
    const foodTotalJPY = Math.round(foodTotalSGD * rate);

    // 2. Attractions List (Filtered by sourceMode: 'all' vs 'wanderlog_only')
    const visibleAttractions = cfg.attractionsSourceMode === 'wanderlog_only'
      ? cfg.attractions.filter((a) => a.source !== 'starter')
      : cfg.attractions;
    const wanderlogCount = cfg.attractions.filter((a) => a.source === 'wanderlog').length;

    let attrPerPaxExactSGD = 0;
    let attrPerPaxExactJPY = 0;
    let includedAttrCount = 0;
    const enrichedVisible = visibleAttractions.map((a) => {
      const perPaxSGD = a.currency === 'JPY' ? round2(a.costPerPax / rate) : round2(a.costPerPax);
      const perPaxJPY = a.currency === 'JPY' ? Math.round(a.costPerPax) : Math.round(a.costPerPax * rate);
      if (a.included) {
        includedAttrCount += 1;
        attrPerPaxExactSGD += a.currency === 'JPY' ? (a.costPerPax / rate) : a.costPerPax;
        attrPerPaxExactJPY += a.currency === 'JPY' ? a.costPerPax : (a.costPerPax * rate);
      }
      return Object.assign({}, a, {
        perPaxSGD,
        perPaxJPY,
        total5PaxSGD: round2(perPaxSGD * 5),
        total5PaxJPY: Math.round(perPaxJPY * 5),
      });
    });
    const attrPerPaxSGD = round2(attrPerPaxExactSGD);
    const attrPerPaxJPY = Math.round(attrPerPaxExactJPY);
    const attrTotal5PaxSGD = round2(attrPerPaxExactSGD * 5);
    const attrTotal5PaxJPY = Math.round(attrPerPaxExactJPY * 5);

    // 3. Fixed Group Items Folded into Pot
    const taxObj = (hotelSummary && hotelSummary.onsiteTax) || { totalJPY: 0, totalSGD: 0 };
    const taxesTotalJPY = Math.round(toNum(taxObj.totalJPY, 0));
    const taxesTotalSGD = round2(taxesTotalJPY / rate);
    const taxesPerPaxSGD = round2(taxesTotalSGD / 5);
    const taxesInPotPerPaxSGD = cfg.includeHotelTaxesInPot ? taxesPerPaxSGD : 0;

    const jrTotalJPY = Math.round(toNum(trnInfo && trnInfo.totalJPY, 48850));
    const jrTotalSGD = round2(toNum(trnInfo && trnInfo.totalSGD, jrTotalJPY / rate));
    const jrPerPaxSGD = round2(jrTotalSGD / 5);
    const jrInPotPerPaxSGD = cfg.includeJrHokutoInPot ? jrPerPaxSGD : 0;

    // 4. Total Pre-Trip Estimate & Match-to-Nearest-JPY-5000 (JPY Primary, Live SGD Equivalent)
    const taxesInPotPerPaxJPY = cfg.includeHotelTaxesInPot ? (taxesTotalJPY / 5) : 0;
    const jrInPotPerPaxJPY = cfg.includeJrHokutoInPot ? (jrTotalJPY / 5) : 0;
    const estPerPaxJPY = Math.round((foodPerPaxSGD * rate) + attrPerPaxExactJPY + taxesInPotPerPaxJPY + jrInPotPerPaxJPY);
    const estPerPaxSGD = round2(estPerPaxJPY / rate);
    const estTotalJPY = Math.round(estPerPaxJPY * 5);
    const estTotalSGD = round2(estTotalJPY / rate);
    const matchedRound5000JPY = Math.max(0, Math.round(estPerPaxJPY / 5000) * 5000);
    const matchedRound50SGD = Math.max(0, Math.round(estPerPaxSGD / 50) * 50);

    // 5. Per-Person Contribution & Funding Summary (JPY-Primary: QY=1, CY=1, ZY=3 [1 Own + 2 Parents])
    const perPaxFundedJPY = cfg.perPersonContributionJPY;
    const totalPotJPY = Math.round(perPaxFundedJPY * 5);
    const perPaxFundedSGD = round2(perPaxFundedJPY / rate);
    const totalPotSGD = round2(totalPotJPY / rate);

    const surplusPerPaxJPY = Math.round(perPaxFundedJPY - estPerPaxJPY);
    const surplusTotalJPY = Math.round(totalPotJPY - estTotalJPY);
    const surplusPerPaxSGD = round2(surplusPerPaxJPY / rate);
    const surplusTotalSGD = round2(surplusTotalJPY / rate);

    // 6. Physical Cash Pouch (Manual Note Count) vs. Card Pool (Raw JPY Receipts) Target Split
    const cashPouchTargetJPY = cfg.cashPouchTargetJPY;
    const cashPouchTargetSGD = round2(cashPouchTargetJPY / rate);
    const cardPoolTargetJPY = Math.round(totalPotJPY - cashPouchTargetJPY);
    const cardPoolTargetSGD = round2(cardPoolTargetJPY / rate);

    // 7. On-Trip Actuals:
    //    - Cash Pouch: tracked strictly by manual note count (no per-receipt Cash JPY logging!)
    //    - Card Pool: tracked strictly by RAW JPY receipt amounts across ZY's personal cards
    //      (ZY absorbs bank FX fees for miles; no waiting for SGD bank posting)
    const hasManualCashCount = cfg.cashPouchActualCountJPY !== null;
    const cashPouchRemainingJPY = hasManualCashCount ? cfg.cashPouchActualCountJPY : cashPouchTargetJPY;
    const cashPouchSpentJPY = Math.max(0, Math.round(cashPouchTargetJPY - cashPouchRemainingJPY));
    const cashPouchSpentSGD = round2(cashPouchSpentJPY / rate);
    const cashPouchRemainingSGD = round2(cashPouchRemainingJPY / rate);
    const cashPouchPctUsed = cashPouchTargetJPY > 0 ? Math.round((cashPouchSpentJPY / cashPouchTargetJPY) * 100) : 0;

    let potCardCount = 0;
    let cardPoolSpentJPY = 0;
    let frontedByBro2SGD = 0;
    let frontedBySisterSGD = 0;

    (state && state.expenses ? state.expenses : []).forEach((exp) => {
      if (String(exp.Status || 'Paid') === 'Cancelled') return;
      if (getExpenseAllocationType(exp) !== 'shared_pot') return;
      const al = allocateExpense(exp, rate);
      const isCashJpy = String(exp.PaymentMode || '').trim() === 'Cash (JPY)';
      // Cash Pouch is tracked via manual note count; Card Pool tracks all non-Cash-JPY receipts strictly in raw JPY
      if (!isCashJpy) {
        potCardCount += 1;
        cardPoolSpentJPY += al.amountJPY;
      }
      const payer = String(exp.PaidBy || 'me').toLowerCase();
      if (payer === 'bro2') frontedByBro2SGD = round2(frontedByBro2SGD + al.amountSGD);
      else if (payer === 'sister') frontedBySisterSGD = round2(frontedBySisterSGD + al.amountSGD);
    });

    cardPoolSpentJPY = Math.round(cardPoolSpentJPY);
    const cardPoolSpentSGD = round2(cardPoolSpentJPY / rate);
    const cardPoolRemainingJPY = Math.round(cardPoolTargetJPY - cardPoolSpentJPY);
    const cardPoolRemainingSGD = round2(cardPoolRemainingJPY / rate);
    const cardPoolPctUsed = cardPoolTargetJPY > 0 ? Math.round((cardPoolSpentJPY / cardPoolTargetJPY) * 100) : 0;

    const spentJPY = Math.round(cashPouchSpentJPY + cardPoolSpentJPY);
    const spentSGD = round2(spentJPY / rate);
    const remainingJPY = Math.round(totalPotJPY - spentJPY); // Intentionally goes negative on overrun!
    const remainingSGD = round2(remainingJPY / rate);
    const pctUsed = totalPotJPY > 0 ? Math.round((spentJPY / totalPotJPY) * 100) : 0;
    const isOverrun = remainingJPY < 0;
    const overrunJPY = isOverrun ? Math.abs(remainingJPY) : 0;
    const overrunSGD = isOverrun ? round2(overrunJPY / rate) : 0;

    // 8. Remaining Daily Pace (Trip Day Auto-Detect or Simulator Override)
    const dayProg = computeTripDayProgress(cfg.activeTripDayOverride);
    const groupPerDayJPY = dayProg.remainingDays > 0 ? Math.round(remainingJPY / dayProg.remainingDays) : 0;
    const groupPerDaySGD = dayProg.remainingDays > 0 ? round2(remainingSGD / dayProg.remainingDays) : 0;
    const perPaxPerDayJPY = dayProg.remainingDays > 0 ? Math.round(groupPerDayJPY / 5) : 0;
    const perPaxPerDaySGD = dayProg.remainingDays > 0 ? round2(groupPerDaySGD / 5) : 0;

    // 9. Burn-to-Zero Day 14 Tokyo Optional Finale Sizer & Hard-Stop Negative Overrun Math
    // - Normal leftovers: no post-trip refunds; Day 16 Ginza A5 Wagyu is STRICTLY OPTIONAL if excess remains at Day 14.
    // - Optional cancellation refund floor: only if a major ticket (e.g. DisneySea) is cancelled and excess > ~S$500 (~¥62,000), refund 1/5th flat.
    // - Hard Stop / Negative Overrun: once pot hits ¥0, balance goes negative cleanly; remaining meals switch to pay-as-we-go or simple 3-way end split.
    const overrunSplit3WaysJPY = isOverrun ? Math.round(overrunJPY / 3) : 0;
    const overrunSplit3WaysSGD = isOverrun ? round2(overrunSGD / 3) : 0;
    const overrunSplit5WaysJPY = isOverrun ? Math.round(overrunJPY / 5) : 0;
    const overrunSplit5WaysSGD = isOverrun ? round2(overrunSGD / 5) : 0;
    const refundFloorJPY = 62000;
    const refundFloorSGD = round2(refundFloorJPY / rate);

    const finaleSizer = {
      cashPouchBurnFirstJPY: Math.max(0, cashPouchRemainingJPY),
      cashPouchBurnFirstSGD: Math.max(0, cashPouchRemainingSGD),
      wagyuTotalJPY: Math.max(0, remainingJPY),
      wagyuTotalSGD: Math.max(0, remainingSGD),
      wagyuPerPaxJPY: Math.max(0, Math.round(remainingJPY / 5)),
      wagyuPerPaxSGD: Math.max(0, round2(remainingSGD / 5)),
      refundFloorJPY,
      refundFloorSGD,
      exceedsRefundFloor: remainingJPY > refundFloorJPY,
    };

    const parentsContribute = Boolean(cfg.fundingStatus.parentsContribute);
    const parentsTargetJPY = parentsContribute
      ? (cfg.fundingStatus.parentsContributionJPY > 0 ? cfg.fundingStatus.parentsContributionJPY : Math.round(perPaxFundedJPY * 2))
      : 0;
    const parentsTargetSGD = round2(parentsTargetJPY / rate);
    const zyCoversParentsJPY = Math.max(0, Math.round(perPaxFundedJPY * 2) - parentsTargetJPY);
    const zyEffectivePotJPY = Math.round(perPaxFundedJPY + zyCoversParentsJPY);
    const zyEffectivePotSGD = round2(zyEffectivePotJPY / rate);

    const perShareSpentJPY = Math.round(spentJPY / 5);
    const cySpentShareJPY = perShareSpentJPY;
    const qySpentShareJPY = perShareSpentJPY;
    const parentsSpentShareJPY = parentsContribute ? Math.round((spentJPY * 2) / 5) : 0;
    const zySpentShareJPY = Math.round(spentJPY - cySpentShareJPY - qySpentShareJPY - parentsSpentShareJPY);

    const potRefunds = {
      bro2: {
        contributedJPY: perPaxFundedJPY,
        contributedSGD: perPaxFundedSGD,
        funded: cfg.fundingStatus.cyFunded,
        spentShareJPY: cySpentShareJPY,
        spentShareSGD: round2(cySpentShareJPY / rate),
        refundJPY: Math.round(perPaxFundedJPY - cySpentShareJPY),
        refundSGD: round2((perPaxFundedJPY - cySpentShareJPY) / rate),
      },
      sister: {
        contributedJPY: perPaxFundedJPY,
        contributedSGD: perPaxFundedSGD,
        funded: cfg.fundingStatus.qyFunded,
        spentShareJPY: qySpentShareJPY,
        spentShareSGD: round2(qySpentShareJPY / rate),
        refundJPY: Math.round(perPaxFundedJPY - qySpentShareJPY),
        refundSGD: round2((perPaxFundedJPY - qySpentShareJPY) / rate),
      },
      parents: {
        contributing: parentsContribute,
        contributedJPY: parentsTargetJPY,
        contributedSGD: parentsTargetSGD,
        funded: parentsContribute && cfg.fundingStatus.parentsFunded,
        spentShareJPY: parentsSpentShareJPY,
        spentShareSGD: round2(parentsSpentShareJPY / rate),
        refundJPY: parentsContribute ? Math.round(parentsTargetJPY - parentsSpentShareJPY) : 0,
        refundSGD: parentsContribute ? round2((parentsTargetJPY - parentsSpentShareJPY) / rate) : 0,
      },
      me: {
        contributedJPY: zyEffectivePotJPY,
        contributedSGD: zyEffectivePotSGD,
        funded: true,
        spentShareJPY: zySpentShareJPY,
        spentShareSGD: round2(zySpentShareJPY / rate),
        refundJPY: Math.round(zyEffectivePotJPY - zySpentShareJPY),
        refundSGD: round2((zyEffectivePotJPY - zySpentShareJPY) / rate),
      },
    };

    return {
      fx: rate,
      config: cfg,
      food: {
        mode: cfg.foodMode,
        flatPerPaxSGD: cfg.flatFoodPerPaxSGD,
        dayTypesTotalDays,
        dayTypesMealsOnlySGD,
        snackBufferSGD,
        dayTypesPerPaxSGD,
        activePerPaxSGD: foodPerPaxSGD,
        activeTotalSGD: foodTotalSGD,
        activeTotalJPY: foodTotalJPY,
      },
      attractions: {
        sourceMode: cfg.attractionsSourceMode,
        allItems: cfg.attractions,
        visibleItems: enrichedVisible,
        wanderlogCount,
        includedCount: includedAttrCount,
        totalPerPaxSGD: attrPerPaxSGD,
        totalPerPaxJPY: attrPerPaxJPY,
        total5PaxSGD: attrTotal5PaxSGD,
        total5PaxJPY: attrTotal5PaxJPY,
      },
      fixedItems: {
        includeHotelTaxes: cfg.includeHotelTaxesInPot,
        taxesTotalJPY,
        taxesTotalSGD,
        taxesPerPaxSGD,
        includeJrHokuto: cfg.includeJrHokutoInPot,
        jrTotalJPY,
        jrTotalSGD,
        jrPerPaxSGD,
      },
      estimate: {
        perPaxJPY: estPerPaxJPY,
        perPaxSGD: estPerPaxSGD,
        totalJPY: estTotalJPY,
        totalSGD: estTotalSGD,
        matchedRound5000JPY,
        matchedRound50SGD,
      },
      funding: {
        perPaxJPY: perPaxFundedJPY,
        perPaxSGD: perPaxFundedSGD,
        totalPotJPY,
        totalPotSGD,
        shares: {
          qyJPY: perPaxFundedJPY,
          cyJPY: perPaxFundedJPY,
          zyOwnJPY: perPaxFundedJPY,
          parentsJPY: Math.round(perPaxFundedJPY * 2),
          zyTotalJPY: Math.round(perPaxFundedJPY * 3),
          parentsContribJPY: parentsTargetJPY,
          parentsContribSGD: parentsTargetSGD,
          zyEffectiveJPY: zyEffectivePotJPY,
          zyEffectiveSGD: zyEffectivePotSGD,
          qySGD: perPaxFundedSGD,
          cySGD: perPaxFundedSGD,
          zyOwnSGD: perPaxFundedSGD,
          parentsSGD: round2(perPaxFundedSGD * 2),
          zyTotalSGD: round2(perPaxFundedSGD * 3),
        },
        finaleBufferPerPaxJPY: surplusPerPaxJPY,
        finaleBufferPerPaxSGD: surplusPerPaxSGD,
        finaleBufferTotalJPY: surplusTotalJPY,
        finaleBufferTotalSGD: surplusTotalSGD,
        surplusPerPaxJPY,
        surplusPerPaxSGD,
        surplusTotalJPY,
        surplusTotalSGD,
        isShortfall: surplusPerPaxJPY < 0,
        cyFunded: cfg.fundingStatus.cyFunded,
        qyFunded: cfg.fundingStatus.qyFunded,
        parentsContribute,
        parentsFunded: cfg.fundingStatus.parentsFunded,
      },
      potRefunds,
      pools: {
        cashPouchTargetJPY,
        cashPouchTargetSGD,
        cardPoolTargetJPY,
        cardPoolTargetSGD,
        cashPouchExceedsPot: cashPouchTargetJPY > totalPotJPY,
      },
      actuals: {
        count: potCardCount,
        cardCount: potCardCount,
        hasManualCashCount,
        cashPouchCountUpdatedAt: cfg.cashPouchCountUpdatedAt,
        spentJPY,
        spentSGD,
        pctUsed,
        remainingJPY,
        remainingSGD,
        isOverrun,
        overrunJPY,
        overrunSGD,
        cashPouchSpentJPY,
        cashPouchSpentSGD,
        cashPouchRemainingJPY,
        cashPouchRemainingSGD,
        cashPouchPctUsed,
        cardPoolSpentJPY,
        cardPoolSpentSGD,
        cardPoolRemainingJPY,
        cardPoolRemainingSGD,
        cardPoolPctUsed,
        frontedByBro2SGD,
        frontedBySisterSGD,
      },
      pace: {
        currentDay: dayProg.currentDay,
        remainingDays: dayProg.remainingDays,
        totalDays: dayProg.totalDays,
        isSimulated: dayProg.isSimulated,
        label: dayProg.label,
        groupPerDayJPY,
        groupPerDaySGD,
        perPaxPerDayJPY,
        perPaxPerDaySGD,
      },
      finaleSizer,
      overrun: {
        isOverrun,
        overrunTotalJPY: overrunJPY,
        overrunTotalSGD: overrunSGD,
        split3WaysJPY: overrunSplit3WaysJPY,
        split3WaysSGD: overrunSplit3WaysSGD,
        split5WaysJPY: overrunSplit5WaysJPY,
        split5WaysSGD: overrunSplit5WaysSGD,
      },
    };
  }

  /**
   * Master Dual-Ledger Calculator:
   *  - Computes "My Total Spend" (My Own Share + Parents' Coverage + Outflow vs. Net Out-of-Pocket)
   *  - Computes Shared Trip Pot (Pre-Trip Estimator, Funding Shares, Live Pot Status & Daily Pace)
   *  - Computes "What Siblings Owe Me" (Mushed-Pot aware: Core & Non-Pot splits + sibling-fronted pot reimbursements)
   *  - Computes Payment Mode spend totals & monthly card cap utilization
   *  - Computes weighted average FX Lock-In rate
   */
  function evaluateDualLedger(state) {
    const settings = Object.assign({}, DEFAULT_SETTINGS, state.settings || {});
    const fx = toNum(settings.fxRate, 123.57) || 123.57;
    const hotelSummary = computePlannedHotels(state.hotelBookings || [], fx);
    const tax = hotelSummary.onsiteTax || { totalJPY: 0, totalSGD: 0, parentsCoverageSGD: 0, meShareSGD: 0, bro2ShareSGD: 0, sisterShareSGD: 0 };

    const isBookedTransport = (row) => ['Booked', 'Confirmed'].includes(String((row && row.Status) || ''));
    const resolveTransportSGD = (row, fallbackJPY) => {
      const cur = String((row && row.CostCurrency) || 'JPY').toUpperCase();
      const amt = toNum(row && row.CostAmount, 0);
      const savedSgd = toNum(row && row.CostSGD, 0);
      if (isBookedTransport(row) && savedSgd > 0) return round2(savedSgd);
      if (cur === 'SGD') return round2(savedSgd > 0 ? savedSgd : amt);
      const jpy = amt > 0 ? amt : fallbackJPY;
      return round2(jpy / fx);
    };

    // Flights (SQ/ANA): Parents buy their own plane tickets (S$0 charged to ZY).
    const fltRow = (state.flightsTransport || []).find((t) => t.LegID === 'FLT_1') || {};
    const fltTotal5Pax = resolveTransportSGD(fltRow, 0) || 6997.50;
    const flightPerAdult = round2(fltTotal5Pax / 5);
    const fltIsBooked = isBookedTransport(fltRow);
    const baselineFlightPerAdult = 1399.50;

    // Rental Car (CAR_1): 100% covered by Me (ZY Own, S$0 siblings and parents).
    const carRow = (state.flightsTransport || []).find((t) => t.LegID === 'CAR_1') || {};
    const carEstSGD = resolveTransportSGD(carRow, 115000);
    const carBaselineSGD = round2(115000 / fx);
    const carIsBooked = isBookedTransport(carRow);

    // JR Limited Express Hokuto (TRN_1): Official JR Hokkaido fixed fare ¥9,770/adult x 5 = ¥48,850.
    const trnRow = (state.flightsTransport || []).find((t) => t.LegID === 'TRN_1') || {};
    const trnTotalJPY = String((trnRow && trnRow.CostCurrency) || 'JPY').toUpperCase() === 'JPY'
      ? (toNum(trnRow && trnRow.CostAmount, 0) || 48850)
      : Math.round(resolveTransportSGD(trnRow, 48850) * fx);
    const trnTotalSGD = resolveTransportSGD(trnRow, 48850);
    const trnPerAdultSGD = round2(trnTotalSGD / 5);
    const trnBaselinePerAdultSGD = round2((48850 / fx) / 5);
    const trnIsBooked = isBookedTransport(trnRow);

    // Evaluate Shared Trip Pot (auto-links live Taxes & JR Hokuto + Shared_Pot expenses)
    const sharedPot = evaluateSharedPot(state, hotelSummary, { totalJPY: trnTotalJPY, totalSGD: trnTotalSGD }, fx);
    const taxesFolded = sharedPot.fixedItems.includeHotelTaxes;
    const jrFolded = sharedPot.fixedItems.includeJrHokuto;

    // Original Planned Baseline (Hotels + Taxes/JR if not folded + Flights + Car + Funded Pot)
    const potFundedPerPax = sharedPot.funding.perPaxSGD;
    const plannedBaseline = {
      meOwnSGD: round2(
        hotelSummary.planned.meShareSGD +
        (taxesFolded ? 0 : tax.meShareSGD) +
        baselineFlightPerAdult +
        carBaselineSGD +
        (jrFolded ? 0 : trnBaselinePerAdultSGD) +
        potFundedPerPax
      ),
      parentsCoverageSGD: round2(
        hotelSummary.planned.parentsCoverageSGD +
        (taxesFolded ? 0 : tax.parentsCoverageSGD) +
        (jrFolded ? 0 : trnBaselinePerAdultSGD * 2) +
        potFundedPerPax * 2
      ),
      bro2SGD: round2(
        hotelSummary.planned.bro2ShareSGD +
        (taxesFolded ? 0 : tax.bro2ShareSGD) +
        baselineFlightPerAdult +
        (jrFolded ? 0 : trnBaselinePerAdultSGD) +
        potFundedPerPax
      ),
      sisterSGD: round2(
        hotelSummary.planned.sisterShareSGD +
        (taxesFolded ? 0 : tax.sisterShareSGD) +
        baselineFlightPerAdult +
        (jrFolded ? 0 : trnBaselinePerAdultSGD) +
        potFundedPerPax
      ),
    };
    plannedBaseline.myTrueTotalSGD = round2(plannedBaseline.meOwnSGD + plannedBaseline.parentsCoverageSGD);

    // Actual logged expenses:
    //  - Card Caps & Payment Mode breakdown include ALL non-cancelled expenses (including Shared_Pot & ZY_Car_Expense)
    //  - Mushed-Pot Tracker B: Shared_Pot paid by ZY does NOT add per-meal noise to siblings;
    //    Shared_Pot paid directly by CY/QY credits them 100% reimbursement from the pot.
    //  - ZY_Car_Expense: 100% ZY Own, S$0 siblings/parents, S$0 pot; non-base car charges (Fuel/Tolls/Parking)
    //    add cleanly to ZY Car Operating Costs without double-counting CAR_1.
    const BASELINE_CATEGORIES = new Set(['hotel', 'flight', 'car', 'tax']);
    let actualMeOwn = 0, actualParentsCov = 0;
    let actualBro2NonPotFair = 0, actualSisterNonPotFair = 0;
    let paidByMe = 0, paidByBro2NonPot = 0, paidBySisterNonPot = 0, paidByParents = 0;
    let potFrontedByBro2 = 0, potFrontedBySister = 0;
    let carOpsCount = 0, carOpsTotalSGD = 0;
    let extrasCount = 0, extrasMeOwn = 0, extrasParentsCov = 0, extrasBro2 = 0, extrasSister = 0, extrasTotal = 0;
    const extrasByCategory = {};
    const byPaymentMode = {};
    const byPaymentModeMonth = {};
    const byCategory = {};

    (state.expenses || []).forEach((exp) => {
      if (String(exp.Status || 'Paid') === 'Cancelled') return;
      const alloc = allocateExpense(exp, fx);
      const allocType = alloc.allocationType;

      actualMeOwn += alloc.meShareSGD;
      actualParentsCov += alloc.parentsShareSGD;

      const payer = String(exp.PaidBy || 'me').toLowerCase();
      if (payer === 'me') {
        paidByMe += alloc.amountSGD;
      } else if (payer === 'bro2') {
        if (allocType === 'shared_pot') potFrontedByBro2 += alloc.amountSGD;
        else paidByBro2NonPot += alloc.amountSGD;
      } else if (payer === 'sister') {
        if (allocType === 'shared_pot') potFrontedBySister += alloc.amountSGD;
        else paidBySisterNonPot += alloc.amountSGD;
      } else {
        paidByParents += alloc.amountSGD;
      }

      if (allocType !== 'shared_pot') {
        actualBro2NonPotFair += alloc.bro2ShareSGD;
        actualSisterNonPotFair += alloc.sisterShareSGD;
      }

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

      // Projected Bill additive routing (strict zero double-counting)
      const catLow = cat.toLowerCase();
      const descLow = String(exp.Description || '').toLowerCase();
      if (allocType === 'shared_pot') {
        // Already represented by the Shared Trip Pot row (zero double-counting!)
        return;
      }
      if (allocType === 'zy_car') {
        // Base rental ('car') is already represented in CAR_1; fuel/tolls/parking/HEP add to ZY Car Operating Costs
        if (catLow !== 'car') {
          carOpsCount += 1;
          carOpsTotalSGD = round2(carOpsTotalSGD + alloc.amountSGD);
        }
        return;
      }

      const isBaselineHokuto = catLow === 'train' && descLow.includes('hokuto');
      const isBaselineOverlap = BASELINE_CATEGORIES.has(catLow) || isBaselineHokuto;
      if (!isBaselineOverlap) {
        extrasCount += 1;
        extrasTotal = round2(extrasTotal + alloc.amountSGD);
        extrasMeOwn = round2(extrasMeOwn + alloc.meShareSGD);
        extrasParentsCov = round2(extrasParentsCov + alloc.parentsShareSGD);
        extrasBro2 = round2(extrasBro2 + alloc.bro2ShareSGD);
        extrasSister = round2(extrasSister + alloc.sisterShareSGD);
        extrasByCategory[cat] = round2((extrasByCategory[cat] || 0) + alloc.myTotalLiabilitySGD);
      }
    });

    // Live Projected Breakdown (Single Source of Truth with strict zero double-counting)
    const projHotelMyTotal = round2(hotelSummary.projected.meShareSGD + hotelSummary.projected.parentsCoverageSGD);
    const planHotelMyTotal = round2(hotelSummary.planned.meShareSGD + hotelSummary.planned.parentsCoverageSGD);
    const taxMyTotal = round2(tax.meShareSGD + tax.parentsCoverageSGD);
    const trnParentsSGD = round2(trnPerAdultSGD * 2);
    const trnMyTotal = round2(trnPerAdultSGD + trnParentsSGD);
    const trnBaselineMyTotal = round2(trnBaselinePerAdultSGD * 3);
    const extrasMyTotal = round2(extrasMeOwn + extrasParentsCov);

    // Effective Shared Trip Pot in Projected Bill (Burn-to-Zero + Hard Stop at ¥0):
    // - Under/at budget: fixed at Funded Pot (no refunds for normal leftovers)
    // - Overrun (pot goes negative past ¥0): overrun shown cleanly and split 3 ways (CY / QY / ZY) in projected bill
    const effPotTotalSGD = Math.max(sharedPot.funding.totalPotSGD, sharedPot.actuals.spentSGD);
    let effPotBro2SGD = sharedPot.funding.perPaxSGD;
    let effPotSisterSGD = sharedPot.funding.perPaxSGD;
    let effPotParentsSGD = sharedPot.funding.shares.parentsSGD;
    let effPotMeOwnSGD = sharedPot.funding.shares.zyOwnSGD;
    if (sharedPot.overrun.isOverrun) {
      const thirdSGD = sharedPot.overrun.split3WaysSGD;
      effPotBro2SGD = round2(effPotBro2SGD + thirdSGD);
      effPotSisterSGD = round2(effPotSisterSGD + thirdSGD);
      effPotMeOwnSGD = round2(effPotTotalSGD - effPotParentsSGD - effPotBro2SGD - effPotSisterSGD);
    }
    const effPotMyTotalSGD = round2(effPotMeOwnSGD + effPotParentsSGD);
    const potOverrunMyDeltaSGD = round2(effPotMyTotalSGD - sharedPot.funding.shares.zyTotalSGD);

    const potIncludedParts = ['All group meals, cafes, snacks, konbini & shared snack boxes', `${sharedPot.attractions.includedCount} group attractions`];
    if (taxesFolded) potIncludedParts.push('Hotel onsite taxes');
    if (jrFolded) potIncludedParts.push('JR Hokuto');

    const projectedBreakdown = [
      {
        id: 'hotels',
        label: 'Hotels (7 stops · 16 nights)',
        detail: `${hotelSummary.bookedRoomCount}/${hotelSummary.totalRoomCount} rooms booked · swaps Planned → Actual JPY live`,
        status: hotelSummary.bookedRoomCount === hotelSummary.totalRoomCount && hotelSummary.totalRoomCount > 0 ? 'All Booked' : (hotelSummary.bookedRoomCount > 0 ? `${hotelSummary.bookedRoomCount}/${hotelSummary.totalRoomCount} Booked` : 'Planned Est.'),
        isBooked: hotelSummary.bookedRoomCount === hotelSummary.totalRoomCount && hotelSummary.totalRoomCount > 0,
        splitRule: 'Room-based 3+2 (Bros D÷2 · Sis T÷3 · Parents 2T÷3→Me)',
        meOwnSGD: hotelSummary.projected.meShareSGD,
        parentsCovSGD: hotelSummary.projected.parentsCoverageSGD,
        myTotalSGD: projHotelMyTotal,
        bro2SGD: hotelSummary.projected.bro2ShareSGD,
        sisterSGD: hotelSummary.projected.sisterShareSGD,
        tripTotalSGD: hotelSummary.projected.grandTotalSGD,
        deltaMyTotalSGD: round2(projHotelMyTotal - planHotelMyTotal),
        expandable: true,
      },
      {
        id: 'taxes',
        label: 'Hotel On-Site Bath & City Taxes',
        detail: taxesFolded
          ? `¥${Math.round(tax.totalJPY).toLocaleString('en-US')} (${formatSgd(tax.totalSGD)}) folded into Shared Trip Pot (zero double-count)`
          : `¥${Math.round(tax.totalJPY).toLocaleString('en-US')} total across 7 stops (@ ¥${fx})`,
        status: taxesFolded ? 'Folded into Pot' : 'Included Est.',
        isBooked: false,
        foldedIntoPot: taxesFolded,
        splitRule: taxesFolded ? 'Inside 5-way Burn-to-Zero Pot' : 'Room-based tax split (Bros t_D · Sis t_T · Parents 2×t_T→Me)',
        meOwnSGD: taxesFolded ? 0 : tax.meShareSGD,
        parentsCovSGD: taxesFolded ? 0 : tax.parentsCoverageSGD,
        myTotalSGD: taxesFolded ? 0 : taxMyTotal,
        bro2SGD: taxesFolded ? 0 : tax.bro2ShareSGD,
        sisterSGD: taxesFolded ? 0 : tax.sisterShareSGD,
        tripTotalSGD: taxesFolded ? 0 : tax.totalSGD,
        deltaMyTotalSGD: 0,
      },
      {
        id: 'flights',
        label: 'Flights (SIN ⇄ HND ⇄ CTS)',
        detail: `${formatSgd(flightPerAdult)}/adult · Parents self-paid (S$0 on your bill)`,
        status: fltIsBooked ? 'Booked' : 'Est. Fare',
        isBooked: fltIsBooked,
        splitRule: '1 ticket each · Parents self-paid',
        meOwnSGD: flightPerAdult,
        parentsCovSGD: 0,
        myTotalSGD: flightPerAdult,
        bro2SGD: flightPerAdult,
        sisterSGD: flightPerAdult,
        tripTotalSGD: round2(flightPerAdult * 3),
        deltaMyTotalSGD: round2(flightPerAdult - baselineFlightPerAdult),
      },
      {
        id: 'car',
        label: 'Rental Car (7-day W3/W4 MPV)',
        detail: `${String(carRow.CostCurrency || 'JPY').toUpperCase() === 'JPY' ? `¥${Math.round(toNum(carRow.CostAmount, 115000)).toLocaleString('en-US')} @ ¥${fx}` : formatSgd(carEstSGD)} · CTS → Hakodate`,
        status: carIsBooked ? 'Booked' : 'Est. Rate',
        isBooked: carIsBooked,
        splitRule: '100% covered by Me (S$0 siblings & parents)',
        meOwnSGD: carEstSGD,
        parentsCovSGD: 0,
        myTotalSGD: carEstSGD,
        bro2SGD: 0,
        sisterSGD: 0,
        tripTotalSGD: carEstSGD,
        deltaMyTotalSGD: round2(carEstSGD - carBaselineSGD),
      },
      {
        id: 'train',
        label: 'JR Limited Express Hokuto',
        detail: jrFolded
          ? `¥${Math.round(trnTotalJPY).toLocaleString('en-US')} (${formatSgd(trnTotalSGD)}) folded into Shared Trip Pot (zero double-count)`
          : `Official fixed fare ¥9,770/adult × 5 = ¥${Math.round(trnTotalJPY).toLocaleString('en-US')} (@ ¥${fx})`,
        status: jrFolded ? 'Folded into Pot' : (trnIsBooked ? 'Booked' : 'Fixed JR Fare'),
        isBooked: !jrFolded && trnIsBooked,
        foldedIntoPot: jrFolded,
        splitRule: jrFolded ? 'Inside 5-way Burn-to-Zero Pot' : '÷ 5 adults (Me covers Own + Parents)',
        meOwnSGD: jrFolded ? 0 : trnPerAdultSGD,
        parentsCovSGD: jrFolded ? 0 : trnParentsSGD,
        myTotalSGD: jrFolded ? 0 : trnMyTotal,
        bro2SGD: jrFolded ? 0 : trnPerAdultSGD,
        sisterSGD: jrFolded ? 0 : trnPerAdultSGD,
        tripTotalSGD: jrFolded ? 0 : trnTotalSGD,
        deltaMyTotalSGD: jrFolded ? 0 : round2(trnMyTotal - trnBaselineMyTotal),
      },
      {
        id: 'shared_pot',
        label: 'Shared Trip Pot (JPY-Primary 5-Way Fund)',
        detail: `${formatJpy(sharedPot.funding.perPaxJPY)}/pax × 5 = ${formatJpy(sharedPot.funding.totalPotJPY)} (≈ ${formatSgd(sharedPot.funding.totalPotSGD)}) · Includes ${potIncludedParts.join(', ')}`,
        status: sharedPot.actuals.isOverrun
          ? `Hard Stop · -${formatJpy(sharedPot.actuals.overrunJPY)}`
          : (sharedPot.actuals.spentJPY > 0 ? `${sharedPot.actuals.pctUsed}% Burned` : 'JPY Target'),
        isBooked: sharedPot.actuals.spentJPY > 0 && !sharedPot.actuals.isOverrun,
        splitRule: sharedPot.overrun.isOverrun
          ? '5-way JPY upfront (1/1/3) · Hard Stop at ¥0 (overrun split 3 ways at end)'
          : '5-way JPY upfront (QY 1 · CY 1 · ZY 3 [Own + Parents]) · Hard Stop at ¥0',
        meOwnSGD: effPotMeOwnSGD,
        parentsCovSGD: effPotParentsSGD,
        myTotalSGD: effPotMyTotalSGD,
        bro2SGD: effPotBro2SGD,
        sisterSGD: effPotSisterSGD,
        tripTotalSGD: effPotTotalSGD,
        deltaMyTotalSGD: potOverrunMyDeltaSGD,
      },
      {
        id: 'car_operating',
        label: 'ZY Car Operating Costs (Fuel / HEP / Tolls / Parking)',
        detail: carOpsCount > 0 ? `${carOpsCount} logged car charge${carOpsCount === 1 ? '' : 's'} (excluded from Shared Pot & siblings)` : 'Fuel, HEP expressway pass, tolls & parking (always 100% ZY)',
        status: carOpsCount > 0 ? `${carOpsCount} Logged` : 'S$0 Added',
        isBooked: carOpsCount > 0,
        splitRule: '100% ZY Own · Excluded from Pot & Siblings',
        meOwnSGD: carOpsTotalSGD,
        parentsCovSGD: 0,
        myTotalSGD: carOpsTotalSGD,
        bro2SGD: 0,
        sisterSGD: 0,
        tripTotalSGD: carOpsTotalSGD,
        deltaMyTotalSGD: carOpsTotalSGD,
      },
      {
        id: 'extras',
        label: 'Non-Pot Extras & Custom Splits',
        detail: extrasCount > 0 ? `${extrasCount} custom split item${extrasCount === 1 ? '' : 's'} (excludes Pot, Car, Hotel, Flight, Tax & Hokuto)` : 'Rare non-pot individual/custom splits appear here',
        status: extrasCount > 0 ? `${extrasCount} Logged` : 'S$0 Added',
        isBooked: extrasCount > 0,
        splitRule: 'Per custom expense split rule',
        meOwnSGD: extrasMeOwn,
        parentsCovSGD: extrasParentsCov,
        myTotalSGD: extrasMyTotal,
        bro2SGD: extrasBro2,
        sisterSGD: extrasSister,
        tripTotalSGD: extrasTotal,
        deltaMyTotalSGD: extrasMyTotal,
      },
    ];

    const projectedBill = {
      meOwnSGD: round2(projectedBreakdown.reduce((sum, r) => sum + r.meOwnSGD, 0)),
      parentsCoverageSGD: round2(projectedBreakdown.reduce((sum, r) => sum + r.parentsCovSGD, 0)),
      extrasMyTotalSGD: round2(extrasMyTotal + carOpsTotalSGD),
      extrasCount: extrasCount + carOpsCount,
      carOpsTotalSGD,
      bro2SGD: round2(projectedBreakdown.reduce((sum, r) => sum + r.bro2SGD, 0)),
      sisterSGD: round2(projectedBreakdown.reduce((sum, r) => sum + r.sisterSGD, 0)),
      tripTotalSGD: round2(projectedBreakdown.reduce((sum, r) => sum + r.tripTotalSGD, 0)),
    };
    projectedBill.myTrueTotalSGD = round2(projectedBill.meOwnSGD + projectedBill.parentsCoverageSGD);
    projectedBill.deltaVsBaselineSGD = round2(projectedBill.myTrueTotalSGD - plannedBaseline.myTrueTotalSGD);

    // Settlements (repayments logged from Siblings/Parents -> Me, or Me -> Sibling/Parents)
    let bro2RepaidToMe = 0;
    let sisterRepaidToMe = 0;
    let parentsRepaidToMe = 0;
    (state.settlements || []).forEach((st) => {
      const amt = toNum(st.AmountSGD, 0);
      const fr = String(st.FromPerson || '').toLowerCase();
      const to = String(st.ToPerson || '').toLowerCase();
      if (fr === 'bro2' && to === 'me') bro2RepaidToMe += amt;
      if (fr === 'me' && to === 'bro2') bro2RepaidToMe -= amt;
      if (fr === 'sister' && to === 'me') sisterRepaidToMe += amt;
      if (fr === 'me' && to === 'sister') sisterRepaidToMe -= amt;
      if (fr === 'parents' && to === 'me') parentsRepaidToMe += amt;
      if (fr === 'me' && to === 'parents') parentsRepaidToMe -= amt;
    });

    // Hard Items Paid-By & Payment Status Tracker (Hotels 3+2, Flights, Car)
    const hotelRoomsTracker = (state.hotelBookings || []).map((rm) => {
      const is3p = String(rm.RatePax || '').toLowerCase() === '3p' || String(rm.RoomGroup || '').toLowerCase().includes('parent');
      const status = String(rm.Status || 'Waiting');
      const isPaid = status === 'PaidLocked';
      const isBooked = ['BookedFreeCancel', 'BookedNonRefund', 'Rechecked', 'PaidLocked'].includes(status);
      const actualJpy = toNum(rm.ActualJPY, 0);
      const plannedJpy = toNum(rm.PlannedJPY, 0);
      const jpy = actualJpy > 0 ? actualJpy : plannedJpy;
      const savedSgd = toNum(rm.ActualSGD, 0);
      const sgd = savedSgd > 0 ? round2(savedSgd) : round2(jpy / fx);
      const paidBy = String(rm.PaidBy || 'me').toLowerCase();
      let meOwnSGD = 0, parentsSGD = 0, bro2SGD = 0, sisterSGD = 0;
      if (is3p) {
        parentsSGD = round2((sgd * 2) / 3);
        sisterSGD = round2(sgd - parentsSGD);
      } else {
        bro2SGD = round2(sgd / 2);
        meOwnSGD = round2(sgd - bro2SGD);
      }
      return {
        bookingKey: rm.BookingKey,
        stopId: Number(rm.StopID || 0),
        city: rm.City || '',
        hotelName: rm.HotelName || '',
        roomGroup: rm.RoomGroup || (is3p ? 'Parents+Sister' : 'Brothers'),
        is3p,
        status,
        isBooked,
        isPaid,
        paidBy,
        paymentMode: rm.PaymentMode || '',
        bookingRef: rm.BookingRef || '',
        jpy: Math.round(jpy),
        sgd,
        meOwnSGD,
        parentsSGD,
        bro2SGD,
        sisterSGD,
      };
    });

    let hotelsPaidTotalSGD = 0, hotelsPaidMeOwnSGD = 0, hotelsPaidParentsSGD = 0, hotelsPaidBro2SGD = 0, hotelsPaidSisterSGD = 0;
    let hotelsPaidByMeSGD = 0, hotelsPaidByBro2SGD = 0, hotelsPaidBySisterSGD = 0, hotelsPaidByParentsSGD = 0;
    let hotelsPaidCount = 0;
    hotelRoomsTracker.forEach((hr) => {
      if (!hr.isPaid) return;
      hotelsPaidCount += 1;
      hotelsPaidTotalSGD = round2(hotelsPaidTotalSGD + hr.sgd);
      hotelsPaidMeOwnSGD = round2(hotelsPaidMeOwnSGD + hr.meOwnSGD);
      hotelsPaidParentsSGD = round2(hotelsPaidParentsSGD + hr.parentsSGD);
      hotelsPaidBro2SGD = round2(hotelsPaidBro2SGD + hr.bro2SGD);
      hotelsPaidSisterSGD = round2(hotelsPaidSisterSGD + hr.sisterSGD);
      if (hr.paidBy === 'bro2') hotelsPaidByBro2SGD = round2(hotelsPaidByBro2SGD + hr.sgd);
      else if (hr.paidBy === 'sister') hotelsPaidBySisterSGD = round2(hotelsPaidBySisterSGD + hr.sgd);
      else if (hr.paidBy === 'parents') hotelsPaidByParentsSGD = round2(hotelsPaidByParentsSGD + hr.sgd);
      else hotelsPaidByMeSGD = round2(hotelsPaidByMeSGD + hr.sgd);
    });

    const fltPaidBy = String(fltRow.PaidBy || 'self').toLowerCase();
    const fltIsSelfPaid = (fltPaidBy === 'self' || fltPaidBy === 'each' || fltPaidBy === 'all');
    const fltPaidFlag = fltIsBooked;
    const flt3SibsTotalSGD = round2(flightPerAdult * 3);
    const carPaidBy = String(carRow.PaidBy || 'me').toLowerCase();
    const carPaidFlag = carIsBooked;

    // Hard items direct-paid credit per person (when flights are self-paid, each adult gets credit for their own ticket -> S$0 owed!)
    const fltCreditBro2 = fltPaidFlag ? (fltIsSelfPaid ? flightPerAdult : (fltPaidBy === 'bro2' ? flt3SibsTotalSGD : 0)) : 0;
    const fltCreditSister = fltPaidFlag ? (fltIsSelfPaid ? flightPerAdult : (fltPaidBy === 'sister' ? flt3SibsTotalSGD : 0)) : 0;
    const fltCreditMe = fltPaidFlag ? (fltIsSelfPaid ? flightPerAdult : (fltPaidBy === 'me' ? flt3SibsTotalSGD : 0)) : 0;

    const hardDirectBro2SGD = round2(hotelsPaidByBro2SGD + fltCreditBro2 + paidByBro2NonPot);
    const hardDirectSisterSGD = round2(hotelsPaidBySisterSGD + fltCreditSister + paidBySisterNonPot);
    const hardDirectParentsSGD = round2(hotelsPaidByParentsSGD + paidByParents);
    const hardDirectMeSGD = round2(
      hotelsPaidByMeSGD +
      fltCreditMe +
      (carPaidFlag && carPaidBy === 'me' ? carEstSGD : 0) +
      paidByMe
    );

    // Avoid double-counting hard items that were ALSO logged into Expenses as Hotel/Flight/Car
    const nonBaselineBro2Exp = round2(extrasBro2);
    const nonBaselineSisterExp = round2(extrasSister);
    const nonBaselineMeOwnExp = round2(extrasMeOwn + carOpsTotalSGD);
    const nonBaselineParentsExp = round2(extrasParentsCov);

    const bro2HardPaidShareSGD = round2(hotelsPaidBro2SGD + (fltPaidFlag ? flightPerAdult : 0) + nonBaselineBro2Exp);
    const sisterHardPaidShareSGD = round2(hotelsPaidSisterSGD + (fltPaidFlag ? flightPerAdult : 0) + nonBaselineSisterExp);
    const parentsHardPaidShareSGD = round2(hotelsPaidParentsSGD + nonBaselineParentsExp);
    const meOwnHardPaidShareSGD = round2(hotelsPaidMeOwnSGD + (fltPaidFlag ? flightPerAdult : 0) + (carPaidFlag ? carEstSGD : 0) + nonBaselineMeOwnExp);

    const bro2HardProjSGD = round2(hotelSummary.projected.bro2ShareSGD + flightPerAdult + nonBaselineBro2Exp);
    const sisterHardProjSGD = round2(hotelSummary.projected.sisterShareSGD + flightPerAdult + nonBaselineSisterExp);
    const parentsHardProjSGD = round2(hotelSummary.projected.parentsCoverageSGD + nonBaselineParentsExp);
    const meOwnHardProjSGD = round2(hotelSummary.projected.meShareSGD + flightPerAdult + carEstSGD + nonBaselineMeOwnExp);

    const hardItemsSummary = {
      hotels: {
        rooms: hotelRoomsTracker,
        paidCount: hotelsPaidCount,
        bookedCount: hotelSummary.bookedRoomCount,
        totalCount: hotelRoomsTracker.length,
        paidTotalSGD: hotelsPaidTotalSGD,
        projectedTotalSGD: hotelSummary.projected.grandTotalSGD,
        paidShares: { meOwnSGD: hotelsPaidMeOwnSGD, parentsSGD: hotelsPaidParentsSGD, bro2SGD: hotelsPaidBro2SGD, sisterSGD: hotelsPaidSisterSGD },
        projectedShares: {
          meOwnSGD: hotelSummary.projected.meShareSGD,
          parentsSGD: hotelSummary.projected.parentsCoverageSGD,
          bro2SGD: hotelSummary.projected.bro2ShareSGD,
          sisterSGD: hotelSummary.projected.sisterShareSGD,
        },
      },
      flights: {
        legId: 'FLT_1',
        total5PaxSGD: fltTotal5Pax,
        perAdultSGD: flightPerAdult,
        siblings3TotalSGD: flt3SibsTotalSGD,
        isPaid: fltPaidFlag,
        isSelfPaid: fltIsSelfPaid,
        paidBy: fltPaidBy,
        status: fltRow.Status || 'Confirmed',
        pnr: fltRow.PNR || '',
        paymentMode: fltRow.PaymentMode || "UOB Lady's Card",
      },
      car: {
        legId: 'CAR_1',
        estSGD: carEstSGD,
        carOpsSGD: carOpsTotalSGD,
        carOpsCount,
        isPaid: carPaidFlag,
        paidBy: carPaidBy,
        status: carRow.Status || 'Waiting',
        paymentMode: carRow.PaymentMode || 'UOB Visa Signature',
      },
      train: {
        legId: 'TRN_1',
        totalJPY: trnTotalJPY,
        totalSGD: trnTotalSGD,
        foldedIntoPot: jrFolded,
        isPaid: trnIsBooked,
      },
    };

    const pr = sharedPot.potRefunds;
    const makePersonBill = (id, name, roleNote, hardPaidShare, hardProjShare, hardPaidDirect, repaidToMe, potFronted, potObj) => {
      // Hard balance: positive means overpaid/credit; negative means still owed to ZY for paid hard items
      const hardCredits = round2(hardPaidDirect + repaidToMe + potFronted);
      const hardBalanceSGD = round2(hardCredits - hardPaidShare);
      // Actual pot refund: if funded, refund = potContributed - potSpentShare; if not yet funded, potRefundIfFunded shown separately
      const actualPotCashInSGD = potObj.funded ? potObj.contributedSGD : 0;
      const potBalanceSGD = round2(actualPotCashInSGD - potObj.spentShareSGD);
      const combinedRefundSGD = round2(hardBalanceSGD + potBalanceSGD);
      return {
        id,
        name,
        roleNote,
        hardPaidShareSGD: hardPaidShare,
        hardProjShareSGD: hardProjShare,
        hardPaidDirectSGD: hardPaidDirect,
        repaidToMeSGD: round2(repaidToMe),
        potFrontedSGD: round2(potFronted),
        hardBalanceSGD,
        potTargetJPY: potObj.contributedJPY,
        potTargetSGD: potObj.contributedSGD,
        potFunded: potObj.funded,
        potSpentShareJPY: potObj.spentShareJPY,
        potSpentShareSGD: potObj.spentShareSGD,
        potRefundIfFundedJPY: potObj.refundJPY,
        potRefundIfFundedSGD: potObj.refundSGD,
        potBalanceSGD,
        combinedRefundSGD,
      };
    };

    const fltRoleTxt = fltIsSelfPaid ? 'Self-Paid Flight' : '1 Flight';
    const settlementBill = {
      bro2: makePersonBill('bro2', settings.bro2Name, `2p Room ÷ 2 · ${fltRoleTxt} · 1 Pot Share`, bro2HardPaidShareSGD, bro2HardProjSGD, hardDirectBro2SGD, bro2RepaidToMe, potFrontedByBro2, pr.bro2),
      sister: makePersonBill('sister', settings.sisterName, `3p Room ÷ 3 · ${fltRoleTxt} · 1 Pot Share`, sisterHardPaidShareSGD, sisterHardProjSGD, hardDirectSisterSGD, sisterRepaidToMe, potFrontedBySister, pr.sister),
      parents: makePersonBill(
        'parents',
        `${settings.parent1Name} & ${settings.parent2Name}`,
        pr.parents.contributing ? '3p Room 2/3 (by ZY) · Self-Paid Flights · Contributing to Pot' : `3p Room 2/3 + 2 Pot Shares covered by ${settings.meName} · Self-Paid Flights`,
        parentsHardPaidShareSGD,
        parentsHardProjSGD,
        hardDirectParentsSGD,
        parentsRepaidToMe,
        0,
        pr.parents
      ),
      me: makePersonBill(
        'me',
        settings.meName,
        pr.parents.contributing ? 'Own + Parents Hotels · 100% Car · Own Pot Share' : 'Own + Parents Hotels & 3 Pot Shares · 100% Car',
        round2(meOwnHardPaidShareSGD + parentsHardPaidShareSGD),
        round2(meOwnHardProjSGD + parentsHardProjSGD),
        hardDirectMeSGD,
        0,
        0,
        pr.me
      ),
    };

    // Burn-to-Zero & Hard Stop Settlement Ledger (Tracker B):
    // - Zero surplus refunds for normal leftovers (only if a major ticket is cancelled and excess > ~S$500 / ¥62,000, refund 1/5 flat manually).
    // - Direct 1:1 out-of-pocket reimbursement (-potFrontedByBro2 / -potFrontedBySister) when CY or QY
    //   pays a Shared Pot expense on their own card/cash.
    // - Hard Stop at ¥0: pot balance goes negative cleanly in the Pot Tracker for pay-as-we-go or simple 3-way end split.
    const bro2NetOwedToMe = round2(actualBro2NonPotFair - paidByBro2NonPot - potFrontedByBro2 - bro2RepaidToMe);
    const sisterNetOwedToMe = round2(actualSisterNonPotFair - paidBySisterNonPot - potFrontedBySister - sisterRepaidToMe);
    const totalOwedToMe = round2(bro2NetOwedToMe + sisterNetOwedToMe);

    // FX Lock-ins summary
    let fxTotalSGD = 0, fxTotalJPY = 0, fxRemJPY = 0, fxCashJpyTotal = 0;
    (state.fxLockins || []).forEach((b) => {
      fxTotalSGD += toNum(b.SGDAmount, 0);
      fxTotalJPY += toNum(b.JPYAmount, 0);
      fxRemJPY += toNum(b.RemainingJPY, b.JPYAmount);
      if (String(b.Channel || '').toLowerCase().includes('cash')) {
        fxCashJpyTotal += toNum(b.JPYAmount, 0);
      }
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
    const myNetOutOfPocket = round2(paidByMe - bro2RepaidToMe - sisterRepaidToMe - parentsRepaidToMe);

    return {
      fx,
      hotelSummary,
      sharedPot,
      hardItemsSummary,
      settlementBill,
      plannedBaseline,
      projectedBill,
      projectedBreakdown,
      extrasByCategory,
      siblingFormula: {
        flightPerAdultSGD: flightPerAdult,
        potPerPersonJPY: sharedPot.funding.perPaxJPY,
        potTotalJPY: sharedPot.funding.totalPotJPY,
        potPerPersonSGD: sharedPot.funding.perPaxSGD,
        includeHotelTaxesInPot: taxesFolded,
        includeJrHokutoInPot: jrFolded,
        standaloneTaxBro2SGD: taxesFolded ? 0 : tax.bro2ShareSGD,
        standaloneTaxSisterSGD: taxesFolded ? 0 : tax.sisterShareSGD,
        standaloneJrPerPaxSGD: jrFolded ? 0 : trnPerAdultSGD,
        potIncludedItems: potIncludedParts,
        potBoundaryRule: POT_BOUNDARY_RULE_TEXT,
        carCostSiblingsSGD: 0,
        bro2FullTripSGD: round2(
          hotelSummary.projected.bro2ShareSGD +
          flightPerAdult +
          sharedPot.funding.perPaxSGD +
          (taxesFolded ? 0 : tax.bro2ShareSGD) +
          (jrFolded ? 0 : trnPerAdultSGD)
        ),
        sisterFullTripSGD: round2(
          hotelSummary.projected.sisterShareSGD +
          flightPerAdult +
          sharedPot.funding.perPaxSGD +
          (taxesFolded ? 0 : tax.sisterShareSGD) +
          (jrFolded ? 0 : trnPerAdultSGD)
        ),
      },
      mySpend: {
        plannedMyOwnSGD: plannedBaseline.meOwnSGD,
        plannedParentsCovSGD: plannedBaseline.parentsCoverageSGD,
        plannedTrueTotalSGD: plannedBaseline.myTrueTotalSGD,
        projectedMyOwnSGD: projectedBill.meOwnSGD,
        projectedParentsCovSGD: projectedBill.parentsCoverageSGD,
        projectedExtrasSGD: projectedBill.extrasMyTotalSGD,
        projectedTrueTotalSGD: projectedBill.myTrueTotalSGD,
        projectedDeltaVsBaselineSGD: projectedBill.deltaVsBaselineSGD,
        actualMyOwnSGD: round2(actualMeOwn),
        actualParentsCovSGD: round2(actualParentsCov),
        actualTrueTotalSGD: myActualTrueTotal,
        totalPaidByMeSGD: round2(paidByMe),
        repaymentsReceivedSGD: round2(bro2RepaidToMe + sisterRepaidToMe + parentsRepaidToMe),
        expectedReimbursementsSGD: totalOwedToMe,
        myNetOutOfPocketSGD: myNetOutOfPocket,
      },
      siblings: {
        bro2: {
          id: 'bro2',
          name: settings.bro2Name,
          plannedTotalSGD: plannedBaseline.bro2SGD,
          projectedTotalSGD: projectedBill.bro2SGD,
          plannedHotelSGD: hotelSummary.planned.bro2ShareSGD,
          projectedHotelSGD: hotelSummary.projected.bro2ShareSGD,
          actualFairShareSGD: round2(actualBro2NonPotFair),
          paidDirectlySGD: round2(paidByBro2NonPot),
          potFrontedSGD: round2(potFrontedByBro2),
          potContributionJPY: sharedPot.funding.perPaxJPY,
          potContributionSGD: sharedPot.funding.perPaxSGD,
          potFunded: sharedPot.funding.cyFunded,
          repaidToMeSGD: round2(bro2RepaidToMe),
          netOwedToMeSGD: bro2NetOwedToMe,
        },
        sister: {
          id: 'sister',
          name: settings.sisterName,
          plannedTotalSGD: plannedBaseline.sisterSGD,
          projectedTotalSGD: projectedBill.sisterSGD,
          plannedHotelSGD: hotelSummary.planned.sisterShareSGD,
          projectedHotelSGD: hotelSummary.projected.sisterShareSGD,
          actualFairShareSGD: round2(actualSisterNonPotFair),
          paidDirectlySGD: round2(paidBySisterNonPot),
          potFrontedSGD: round2(potFrontedBySister),
          potContributionJPY: sharedPot.funding.perPaxJPY,
          potContributionSGD: sharedPot.funding.perPaxSGD,
          potFunded: sharedPot.funding.qyFunded,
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
        cashJpyTotal: Math.round(fxCashJpyTotal),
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
      const mTime = ln.match(/^(\d{1,2}:\d{2}\s*(?:AM|PM|am|pm)?)\s*[-\u2013\u2014:]?\s*(.+)$/);
      if (mTime) {
        time = mTime[1].trim();
        body = mTime[2].trim();
      }

      const parts = body.split(/\s+[\u2014\u2013|]\s+|\s+-\s+/);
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
      '  <description>Import into FREE Google My Maps (mymaps.google.com) - zero Wanderlog Pro needed</description>',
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
      'Subject: Hokkaido + Tokyo 2027 - Flights & Hotels (Forward to plans@wanderlog.com)',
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
        wanderlogShareUrl: s.wanderlogShareUrl,
      },
      hotels: (() => {
        const roomOverrides = parseRoomOverrides(s);
        return (fullState.hotelBookings || []).map((h) => {
          const sid = Number(h.StopID);
          const infoUrl = (sid === 7 && String(h.HotelName || '').toLowerCase().includes('sotetsu'))
            ? PARENTS_HOTEL_INFO_URLS['7C']
            : (PARENTS_HOTEL_INFO_URLS[sid] || '');
          const ov = roomOverrides[h.BookingKey] || null;
          const resolvedRoomType = (ov && ov.mode === 'option' && ov.optionName)
            ? String(ov.optionName).trim()
            : h.RoomType;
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
            RoomType: stripCurrencyTokens(resolvedRoomType),
            MealPlan: h.MealPlan,
            Status: ['BookedFreeCancel', 'Rechecked', 'PaidLocked'].includes(h.Status) ? 'Confirmed' : 'Planned',
            CheckIn: h.CheckIn,
            CheckOut: h.CheckOut,
            CheckInTime: h.CheckInTime,
            CheckOutTime: h.CheckOutTime,
            OfficialURL: infoUrl,
            Notes: stripCurrencyTokens(h.ParentNote || ''),
          };
        });
      })(),
      transport: (fullState.flightsTransport || []).map((t) => ({
        LegID: t.LegID,
        Type: t.Type,
        Route: t.Route,
        Date: t.Date,
        DepTime: t.DepTime,
        ArrTime: t.ArrTime,
        CarrierOrVendor: stripCurrencyTokens(t.CarrierOrVendor).replace(/\(\s*(?:JP|EN)\s+(?:Website|Official)[^)]*\)/i, '').trim(),
        FlightOrModel: stripCurrencyTokens(t.FlightOrModel).replace(/\s*\[(?:JP|EN)[^\]]*\]/gi, '').trim(),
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
    const hotelBookings = JSON.parse(JSON.stringify(DEFAULT_HOTEL_BOOKINGS));
    if (NODE_SSOT_BW) {
      applyLiveOfficialPricesToUnbooked(hotelBookings, NODE_SSOT_BW, DEFAULT_SETTINGS.stop7ActiveCode, {});
    }
    const flightsTransport = JSON.parse(JSON.stringify(DEFAULT_FLIGHTS_TRANSPORT));
    const settings = Object.assign({}, DEFAULT_SETTINGS);
    if (NODE_SSOT_CAR) {
      applyCarRentalSelectionToState(flightsTransport, NODE_SSOT_CAR, settings);
    }
    return {
      settings,
      bookingRadar: [],
      hotelBookings,
      flightsTransport,
      itinerary: JSON.parse(JSON.stringify(DEFAULT_ITINERARY)),
      expenses: [],
      settlements: [],
      fxLockins: [],
      checklist: JSON.parse(JSON.stringify(DEFAULT_CHECKLIST)),
      paymentModes: JSON.parse(JSON.stringify(DEFAULT_PAYMENT_MODES)),
      notes: [],
      notesCloudSupported: null,
      bookingWindows: NODE_SSOT_BW || null,
      bookingWindowsMeta: NODE_SSOT_BW ? { generated_at_jst: NODE_SSOT_BW.generated_at_jst, probe_date_jst: NODE_SSOT_BW.probe_date_jst } : null,
      carRentalWindows: NODE_SSOT_CAR || null,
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
      const merged = Object.assign(base, parsed, {
        settings: Object.assign({}, base.settings, parsed.settings || {}),
      });
      const existingNotes = Array.isArray(merged.notes)
        ? merged.notes.map((n, i) => normalizeNoteRow(n, i)).filter(Boolean)
        : [];
      // One-time migration from legacy settings.savedNotesJSON if present locally
      if (merged.settings && merged.settings.savedNotesJSON) {
        const legacy = parseSavedNotes(merged.settings);
        const seen = new Set(existingNotes.map((n) => n.NoteID));
        legacy.forEach((ln) => {
          const converted = normalizeNoteRow(ln);
          if (converted && !seen.has(converted.NoteID)) {
            converted._unsynced = true;
            existingNotes.push(converted);
            seen.add(converted.NoteID);
          }
        });
        delete merged.settings.savedNotesJSON;
      }
      merged.notes = existingNotes;
      return merged;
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
          notes: Array.isArray(st.notes) ? st.notes : [],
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

  function isHostedOnGitHubPages() {
    return typeof window !== 'undefined' && Boolean(window.location && /github\.io$/i.test(window.location.hostname || ''));
  }

  async function fetchBookingWindowsJson(customUrl, preferRawFresh) {
    const useFreshRaw = Boolean(preferRawFresh || isHostedOnGitHubPages());
    const bust = useFreshRaw ? `?t=${Date.now()}` : '';
    const rawUrl = `https://raw.githubusercontent.com/surfs1973/download_center/refs/heads/main/booking_windows_2027.json${bust}`;
    const localUrl = `${customUrl || BOOKING_WINDOWS_URL}${bust}`;
    const urls = useFreshRaw ? [rawUrl, localUrl] : [localUrl, rawUrl];
    const fetchOpts = { cache: useFreshRaw ? 'no-store' : 'no-cache' };
    for (const u of urls) {
      try {
        const r = await fetch(u, fetchOpts);
        if (r.ok) return await r.json();
      } catch (_) {}
    }
    return null;
  }

  async function fetchCarRentalWindowsJson(customUrl, preferRawFresh) {
    const useFreshRaw = Boolean(preferRawFresh || isHostedOnGitHubPages());
    const bust = useFreshRaw ? `?t=${Date.now()}` : '';
    const rawUrl = `https://raw.githubusercontent.com/surfs1973/download_center/refs/heads/main/car_rental_windows_2027.json${bust}`;
    const localUrl = `${customUrl || CAR_RENTAL_WINDOWS_URL}${bust}`;
    const urls = useFreshRaw ? [rawUrl, localUrl] : [localUrl, rawUrl];
    const fetchOpts = { cache: useFreshRaw ? 'no-store' : 'no-cache' };
    for (const u of urls) {
      try {
        const r = await fetch(u, fetchOpts);
        if (r.ok) return await r.json();
      } catch (_) {}
    }
    return null;
  }

  async function fetchFlightWindowsJson() {
    // Flights are confirmed (SQ 634 / NH 55 / NH 54 / SQ 633); live SIA flight probe retired.
    return null;
  }

  const PRICE_HISTORY_URL = 'price_history_2027.json';

  async function fetchPriceHistoryJson(customUrl, preferRawFresh) {
    const useFreshRaw = Boolean(preferRawFresh || isHostedOnGitHubPages());
    const bust = useFreshRaw ? `?t=${Date.now()}` : '';
    const rawUrl = `https://raw.githubusercontent.com/surfs1973/download_center/refs/heads/main/price_history_2027.json${bust}`;
    const localUrl = `${customUrl || PRICE_HISTORY_URL}${bust}`;
    const urls = useFreshRaw ? [rawUrl, localUrl] : [localUrl, rawUrl];
    const fetchOpts = { cache: useFreshRaw ? 'no-store' : 'no-cache' };
    for (const u of urls) {
      try {
        const r = await fetch(u, fetchOpts);
        if (r.ok) return await r.json();
      } catch (_) {}
    }
    return null;
  }

  const PARENTS_SNAPSHOT_URL = 'parents_snapshot_2027.json';

  async function fetchParentsSnapshotJson(customUrl, preferRawFresh) {
    const useFreshRaw = Boolean(preferRawFresh || isHostedOnGitHubPages());
    const bust = useFreshRaw ? `?t=${Date.now()}` : '';
    const rawUrl = `https://raw.githubusercontent.com/surfs1973/download_center/refs/heads/main/parents_snapshot_2027.json${bust}`;
    const localUrl = `${customUrl || PARENTS_SNAPSHOT_URL}${bust}`;
    const urls = useFreshRaw ? [rawUrl, localUrl] : [localUrl, rawUrl];
    const fetchOpts = { cache: useFreshRaw ? 'no-store' : 'no-cache' };
    for (const u of urls) {
      try {
        const r = await fetch(u, fetchOpts);
        if (r.ok) {
          const j = await r.json();
          if (j && j.ok && j.view === 'parents') return j;
        }
      } catch (_) {}
    }
    return null;
  }

  /**
   * Computes ATL, ATH, range position, previous-day delta, and booked-price savings
   * for any price series (`[{ d, v, s, p }, ...]`).
   * Strictly separates `live` Oct 2027 points from `estimate` proxy-date points so
   * sliding proxy windows never pollute LIVE ATH/ATL baselines.
   */
  function computePriceSeriesStats(rawPoints, opts) {
    const o = opts || {};
    const allPts = Array.isArray(rawPoints)
      ? rawPoints
          .filter((pt) => pt && pt.d && toNum(pt.v, 0) > 0)
          .map((pt) => ({
            d: String(pt.d),
            v: toNum(pt.v, 0),
            s: String(pt.s || 'estimate').toLowerCase() === 'live' ? 'live' : 'estimate',
            p: String(pt.p || ''),
          }))
          .sort((a, b) => a.d.localeCompare(b.d))
      : [];

    if (!allPts.length) {
      return {
        scope: 'none',
        points: [],
        allPoints: [],
        hasLive: false,
        hasEstimate: false,
        count: 0,
        latest: null,
        latestDate: '',
        prev: null,
        prevDate: '',
        deltaPrev: null,
        deltaPrevPct: null,
        atl: null,
        atlDate: '',
        ath: null,
        athDate: '',
        pctAboveAtl: null,
        rangePct: null,
        isFlat: false,
        isATL: false,
        isATH: false,
        vsBookedDelta: null,
        rebookSave: 0,
      };
    }

    const livePts = allPts.filter((pt) => pt.s === 'live');
    const estPts = allPts.filter((pt) => pt.s !== 'live');
    const hasLive = livePts.length > 0;
    const hasEstimate = estPts.length > 0;

    let scope = hasLive ? 'live' : 'estimate';
    let pts = hasLive ? livePts : estPts;
    if (o.includeEstimates && hasLive && hasEstimate) {
      scope = 'mixed';
      pts = allPts;
    }

    const latestPt = pts[pts.length - 1];
    const prevPt = pts.length >= 2 ? pts[pts.length - 2] : null;
    let atlPt = pts[0];
    let athPt = pts[0];
    pts.forEach((pt) => {
      if (pt.v <= atlPt.v) atlPt = pt;
      if (pt.v >= athPt.v) athPt = pt;
    });

    const latest = latestPt.v;
    const prev = prevPt ? prevPt.v : null;
    const deltaPrev = prev !== null ? round2(latest - prev) : null;
    const deltaPrevPct = prev !== null && prev > 0 ? round2(((latest - prev) / prev) * 100) : null;
    const atl = atlPt.v;
    const ath = athPt.v;
    const span = ath - atl;
    const isFlat = pts.length >= 2 && Math.abs(span) < 1e-6;
    const isATL = pts.length >= 2 && span > 0 && Math.abs(latest - atl) < 1e-6;
    const isATH = pts.length >= 2 && span > 0 && Math.abs(latest - ath) < 1e-6;
    const pctAboveAtl = atl > 0 ? round2(((latest - atl) / atl) * 100) : 0;
    const rangePct = span > 0 ? Math.max(0, Math.min(100, Math.round(((latest - atl) / span) * 100))) : null;

    const booked = toNum(o.bookedPrice, 0);
    const canCompareBooked = booked > 0 && scope === 'live';
    const vsBookedDelta = canCompareBooked ? round2(latest - booked) : null;
    const rebookSave = canCompareBooked && latest < booked ? round2(booked - latest) : 0;

    return {
      scope,
      points: pts,
      allPoints: allPts,
      hasLive,
      hasEstimate,
      count: pts.length,
      latest,
      latestDate: latestPt.d,
      latestProxy: latestPt.p,
      prev,
      prevDate: prevPt ? prevPt.d : '',
      deltaPrev,
      deltaPrevPct,
      atl,
      atlDate: atlPt.d,
      ath,
      athDate: athPt.d,
      pctAboveAtl,
      rangePct,
      isFlat,
      isATL,
      isATH,
      vsBookedDelta,
      rebookSave,
    };
  }

  function getHotelRoomHistory(priceHistory, rateKey, paxKey, roomOptionName) {
    const h = priceHistory && priceHistory.hotels && priceHistory.hotels[rateKey];
    const paxMap = h && h.rooms && h.rooms[paxKey];
    if (!paxMap || typeof paxMap !== 'object') return null;

    const cleanOpt = String(roomOptionName || '').trim();
    if (cleanOpt && cleanOpt !== '__auto__' && cleanOpt !== '__manual__' && paxMap[cleanOpt]) {
      const s = paxMap[cleanOpt];
      return {
        key: cleanOpt,
        label: s.label || cleanOpt,
        plan: s.plan || '',
        points: Array.isArray(s.points) ? s.points : [],
      };
    }
    if (paxMap.__default__) {
      const s = paxMap.__default__;
      return {
        key: '__default__',
        label: s.label || 'Auto Target',
        plan: s.plan || '',
        points: Array.isArray(s.points) ? s.points : [],
      };
    }
    const firstKey = Object.keys(paxMap)[0];
    if (!firstKey) return null;
    const s = paxMap[firstKey];
    return { key: firstKey, label: s.label || firstKey, plan: s.plan || '', points: Array.isArray(s.points) ? s.points : [] };
  }

  function getHotelAllRoomSeries(priceHistory, rateKey, paxKey) {
    const h = priceHistory && priceHistory.hotels && priceHistory.hotels[rateKey];
    const paxMap = h && h.rooms && h.rooms[paxKey];
    if (!paxMap || typeof paxMap !== 'object') return [];
    const list = [];
    if (paxMap.__default__) {
      list.push({
        key: '__default__',
        label: `Auto Target (${paxMap.__default__.label || 'Default'})`,
        shortLabel: 'Auto Target',
        plan: paxMap.__default__.plan || '',
        points: Array.isArray(paxMap.__default__.points) ? paxMap.__default__.points : [],
      });
    }
    Object.keys(paxMap).forEach((k) => {
      if (k === '__default__') return;
      const s = paxMap[k];
      if (!s || !Array.isArray(s.points) || !s.points.length) return;
      list.push({
        key: k,
        label: s.label || k,
        shortLabel: s.label || k,
        plan: s.plan || '',
        points: s.points,
      });
    });
    return list;
  }

  function getCarVariantHistory(priceHistory, providerId, variantKey, portalFallback) {
    const c = priceHistory && priceHistory.cars && priceHistory.cars[providerId];
    if (!c || typeof c !== 'object') return null;
    const cleanKey = String(variantKey || '').trim();
    if (cleanKey && c.variants && c.variants[cleanKey]) {
      const s = c.variants[cleanKey];
      return {
        key: cleanKey,
        label: s.label || cleanKey,
        portal: s.portal || 'jp',
        points: Array.isArray(s.points) ? s.points : [],
      };
    }
    const pref = portalFallback === 'en' ? 'best_en' : 'best_jp';
    const alt = pref === 'best_en' ? 'best_jp' : 'best_en';
    const picked = (c[pref] && Array.isArray(c[pref].points) && c[pref].points.length) ? c[pref]
      : ((c[alt] && Array.isArray(c[alt].points) && c[alt].points.length) ? c[alt] : null);
    if (!picked) return null;
    return {
      key: picked === c[pref] ? pref : alt,
      label: picked.label || `${c.name || providerId} Official`,
      portal: picked.portal || (picked === c.best_en ? 'en' : 'jp'),
      points: picked.points,
    };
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

  function applyStop7PresetToHotels(hotels, code, presetsMap, bwJson) {
    const presets = presetsMap || STOP7_PRESETS;
    const p = presets && presets[code];
    if (!p || !Array.isArray(hotels)) return hotels;
    const rateKey = p.rateKey || (code === '7C' ? '7C_twin_ro' : '7A_twin_ro');
    const ssot = bwJson || NODE_SSOT_BW;
    const rateEntry = ssot && ssot.rates && ssot.rates[rateKey];
    const pRoomRate = rateEntry && rateEntry.rooms && rateEntry.rooms['3p'];
    const bRoomRate = rateEntry && rateEntry.rooms && rateEntry.rooms['2p'];
    const pJpy = pRoomRate ? toNum(pRoomRate.defaultJpy, 0) : toNum(p.parentsPlannedJPY, 0);
    const bJpy = bRoomRate ? toNum(bRoomRate.defaultJpy, 0) : toNum(p.brothersPlannedJPY, 0);

    const updated = hotels.map((row) => {
      if (row.BookingKey === 'S7_PARENTS') {
        return Object.assign({}, row, {
          RateKey: rateKey, RatePax: '3p',
          HotelName: p.hotelName, HotelNameJP: p.hotelNameJP, AddressJP: p.addressJP, MapCode: p.mapCode,
          PhoneJP: p.phoneJP, RoomType: p.parentsRoomType,
          PlannedJPY: pJpy || row.PlannedJPY,
          CatalogBenchmarkJPY: pJpy || row.CatalogBenchmarkJPY,
          EstimateSource: (pRoomRate && pRoomRate.source) || (rateEntry && rateEntry.source) || row.EstimateSource || '',
          Channel: p.channel, MemberAccount: p.memberAccount, CheckInTime: p.checkInTime, CheckOutTime: p.checkOutTime,
          FreeCancelCutoff: p.freeCancelRule, SpecialRequests: p.specialRequests, ParentNote: p.parentNote,
          OfficialURL: p.officialUrl3p || p.officialUrl,
          OnsiteTaxEstJPY: pJpy > 0 ? Math.round(pJpy * 0.03) : row.OnsiteTaxEstJPY,
        });
      }
      if (row.BookingKey === 'S7_BROTHERS') {
        return Object.assign({}, row, {
          RateKey: rateKey, RatePax: '2p',
          HotelName: p.hotelName, HotelNameJP: p.hotelNameJP, AddressJP: p.addressJP, MapCode: p.mapCode,
          PhoneJP: p.phoneJP, RoomType: p.brothersRoomType,
          PlannedJPY: bJpy || row.PlannedJPY,
          CatalogBenchmarkJPY: bJpy || row.CatalogBenchmarkJPY,
          EstimateSource: (bRoomRate && bRoomRate.source) || (rateEntry && rateEntry.source) || row.EstimateSource || '',
          Channel: p.channel, MemberAccount: p.memberAccount, CheckInTime: p.checkInTime, CheckOutTime: p.checkOutTime,
          FreeCancelCutoff: p.freeCancelRule, SpecialRequests: p.specialRequests, ParentNote: p.parentNote,
          OfficialURL: p.officialUrl2p || p.officialUrl,
          OnsiteTaxEstJPY: bJpy > 0 ? Math.round(bJpy * 0.03) : row.OnsiteTaxEstJPY,
        });
      }
      return row;
    });
    return ssot ? applyLiveOfficialPricesToUnbooked(updated, ssot, code, {}) : updated;
  }

  function normalizeProbeChannel(ch) {
    if (!ch || typeof ch !== 'object') return null;
    const rawName = String(ch.channel || '');
    const isOff = ch.channel_type ? ch.channel_type === 'official' : /official/i.test(rawName);
    const label = ch.channel_label || rawName.replace(/^Official\s*\(([^)]+)\)$/i, '$1 Official').trim() || 'Channel';
    const engine = String(ch.engine || '').toLowerCase();
    const open2p = Boolean(ch.open_now_2p);
    const open3p = Boolean(ch.open_now_3p);
    const openAny = open2p || open3p;
    const maxDate = ch.last_bookable_date || null;
    const probeState = ch.probe_state || (
      engine === 'ikyu' ? 'CHECK_MANUALLY'
        : openAny ? 'VERIFIED_OPEN'
          : maxDate ? 'CLOSED' : 'CHECK_MANUALLY'
    );
    const inf = ch.inferred_window || {};
    let uiHint = ch.ui_hint || '';
    if (!uiHint) {
      if (engine === 'tokyustay' && probeState === 'VERIFIED_OPEN') {
        uiHint = 'Dates pre-filled. Click the SEARCH button on Tokyu Stay’s page to load rooms';
      } else if (engine === 'ikyu') {
        uiHint = 'Cloud IP blocked by Ikyu WAF. Open directly in your browser';
      } else if (engine === 'japanican' && ch.partial_sold_out) {
        uiHint = 'Some room types show sold out. Verify exact room type before booking';
      }
    }
    return {
      channel: rawName,
      channelType: isOff ? 'official' : 'ota',
      channelLabel: label,
      engine,
      probeState,
      verifiedDateEcho: Boolean(ch.verified_date_echo !== undefined ? ch.verified_date_echo : openAny),
      partialSoldOut: Boolean(ch.partial_sold_out),
      uiHint,
      openNow2p: open2p,
      openNow3p: open3p,
      lastBookableDate: maxDate,
      ruleLabel: inf.rule_label || '',
      earliestOpenJST: inf.earliest_open_jst || '',
      earliestOpenSGT: inf.earliest_open_sgt || '',
      earliestOpenDateJST: inf.earliest_open_date_jst || '',
      prices2pJPY: Array.isArray(ch.target_prices_2p_jpy) ? ch.target_prices_2p_jpy : [],
      prices3pJPY: Array.isArray(ch.target_prices_3p_jpy) ? ch.target_prices_3p_jpy : [],
      matchedTotal2pJPY: toNum(ch.matched_total_2p_jpy, 0) || null,
      matchedRoomLabel2p: ch.matched_room_label_2p || '',
      matchedTotal3pJPY: toNum(ch.matched_total_3p_jpy, 0) || null,
      matchedRoomLabel3p: ch.matched_room_label_3p || '',
      roomOptions2p: Array.isArray(ch.room_options_2p) ? ch.room_options_2p : [],
      roomOptions3p: Array.isArray(ch.room_options_3p) ? ch.room_options_3p : [],
      url2p: ch.booking_url_2p || '',
      url3p: ch.booking_url_3p || '',
    };
  }

  function getStopProbeData(bwJson, stopId, stop7ActiveCode) {
    const sid = Number(stopId);
    const hotels = (bwJson && Array.isArray(bwJson.hotels)) ? bwJson.hotels : [];
    const activeCode = String(stop7ActiveCode || '7A').toUpperCase();
    const pickRec = (targetCode) => {
      let rec = null;
      if (sid === 7 && targetCode) {
        rec = hotels.find((h) => Number(h.stop_id) === 7 && String(h.code || '').toUpperCase() === targetCode);
      }
      if (!rec) rec = hotels.find((h) => Number(h.stop_id) === sid && !h.is_candidate) || hotels.find((h) => Number(h.stop_id) === sid);
      if (!rec) return null;
      const channels = (rec.channels || []).map(normalizeProbeChannel).filter(Boolean);
      const official = channels.find((c) => c.channelType === 'official') || channels[0] || null;
      const otas = channels.filter((c) => c.channelType !== 'official');
      return {
        stopId: sid,
        code: rec.code || '',
        hotel: rec.hotel || '',
        checkin: rec.checkin || '',
        checkout: rec.checkout || '',
        memberProgram: rec.member_program || '',
        probedAtJST: bwJson.generated_at_jst || '',
        official,
        otas,
        channels,
      };
    };

    const primary = pickRec(sid === 7 ? activeCode : null);
    const alternate = sid === 7 ? pickRec(activeCode === '7C' ? '7A' : '7C') : null;
    if (!primary) return null;
    primary.alternate = alternate;
    return primary;
  }

  function parseRoomOverrides(settings) {
    const raw = settings && settings.hotelRoomOverridesJSON;
    if (!raw) return {};
    if (typeof raw === 'object') return raw;
    try {
      const parsed = JSON.parse(String(raw));
      return (parsed && typeof parsed === 'object') ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  /**
   * Hydrates all 14 Dashboard hotel rooms directly from the canonical SSOT registry
   * (`booking_windows_2027.json.rates`), automatically syncing unbooked rooms to
   * live Official Oct 2027 rates (or verified proxy fallbacks when closed) and
   * recalculating Tokyo 3% onsite accommodation tax on Stop 1 / Stop 7 room shifts.
   *
   * Respects:
   *   1. Booked rooms / ActualJPY (never overwritten)
   *   2. User-locked custom PlannedJPY overrides (mode: 'manual')
   *   3. User-picked substitute Official rooms (mode: 'option') - tracks THAT room's live nightly price!
   */
  function applyLiveOfficialPricesToUnbooked(hotelBookings, bwJson, stop7ActiveCode, roomOverrides) {
    if (!Array.isArray(hotelBookings)) return hotelBookings;
    const overrides = (roomOverrides && typeof roomOverrides === 'object') ? roomOverrides : {};
    const ratesMap = (bwJson && bwJson.rates && typeof bwJson.rates === 'object') ? bwJson.rates : null;
    const isBooked = (st) => ['BookedFreeCancel', 'Rechecked', 'PaidLocked'].includes(String(st || ''));
    const active7 = String(stop7ActiveCode || '7A').toUpperCase();

    hotelBookings.forEach((row) => {
      if (!row) return;
      if (!row.DefaultRoomType && row.RoomType) row.DefaultRoomType = row.RoomType;
      const ov = overrides[row.BookingKey] || null;
      const optionOverrideName = (ov && ov.mode === 'option' && ov.optionName) ? String(ov.optionName).trim() : '';
      const syncRoomTypeFromOption = (pickedName) => {
        if (pickedName) {
          row.RoomType = pickedName;
          row._RoomTypeFromOption = true;
        } else if (row._RoomTypeFromOption && row.DefaultRoomType) {
          row.RoomType = row.DefaultRoomType;
          row._RoomTypeFromOption = false;
        }
      };

      const sid = Number(row.StopID);
      const isParents = String(row.RoomGroup || '').toLowerCase().includes('parent');
      const paxKey = row.RatePax || (isParents ? '3p' : '2p');
      const rateKey = sid === 7
        ? (active7 === '7C' ? '7C_twin_ro' : '7A_twin_ro')
        : (row.RateKey || STOP_DEFAULT_RATE_KEYS[sid] || '');
      row.RateKey = rateKey;
      row.RatePax = paxKey;

      const rateEntry = (ratesMap && rateKey) ? ratesMap[rateKey] : null;
      const roomRate = (rateEntry && rateEntry.rooms) ? rateEntry.rooms[paxKey] : null;
      const tokyoPct = rateEntry ? toNum(rateEntry.tokyoTaxPct, 0) : ((sid === 1 || sid === 7) ? 0.03 : 0);
      row.TokyoTaxPct = tokyoPct;

      if (roomRate) {
        row.CatalogBenchmarkJPY = toNum(roomRate.defaultJpy, row.CatalogBenchmarkJPY || row.PlannedJPY || 0);
        row.EstimateSource = roomRate.source || rateEntry.source || row.EstimateSource || '';
        row.AvailableRoomOptions = Array.isArray(roomRate.options) ? roomRate.options : [];
        row.ProxyDates = roomRate.proxyDates || (rateEntry && rateEntry.proxyDates) || '';
        row.LastBookableDate = roomRate.lastBookableDate || (rateEntry && rateEntry.lastBookableDate) || '';
      } else {
        if (!row.CatalogBenchmarkJPY) row.CatalogBenchmarkJPY = toNum(row.PlannedJPY, 0);
        row.ProxyDates = '';
        row.LastBookableDate = '';
      }

      const defaultTaxForRoom = (jpyAmt) => {
        if (tokyoPct > 0 && jpyAmt > 0) return Math.round(jpyAmt * tokyoPct);
        if (rateEntry && rateEntry.onsiteTaxJpy && rateEntry.onsiteTaxJpy[paxKey] !== undefined) {
          return toNum(rateEntry.onsiteTaxJpy[paxKey], 0);
        }
        return toNum(row.OnsiteTaxEstJPY, 0);
      };

      const hasActual = toNum(row.ActualJPY, 0) > 0;
      if (hasActual || isBooked(row.Status)) {
        if (optionOverrideName && (!row.RoomType || row.RoomType === row.DefaultRoomType || row._RoomTypeFromOption)) {
          syncRoomTypeFromOption(optionOverrideName);
        }
        if (!toNum(row.PlannedJPY, 0) && roomRate) row.PlannedJPY = toNum(roomRate.defaultJpy, 0);
        if (!toNum(row.OnsiteTaxEstJPY, 0)) {
          row.OnsiteTaxEstJPY = defaultTaxForRoom(hasActual ? toNum(row.ActualJPY, 0) : toNum(row.PlannedJPY, 0));
        }
        row.LiveOfficialPriceApplied = false;
        row.PriceSource = 'booked';
        return;
      }

      if (ov && ov.mode === 'manual' && toNum(ov.manualPlannedJPY, 0) > 0) {
        syncRoomTypeFromOption('');
        row.PlannedJPY = toNum(ov.manualPlannedJPY, 0);
        if (tokyoPct > 0) row.OnsiteTaxEstJPY = Math.round(row.PlannedJPY * tokyoPct);
        else if (!toNum(row.OnsiteTaxEstJPY, 0)) row.OnsiteTaxEstJPY = defaultTaxForRoom(row.PlannedJPY);
        row.LiveOfficialPriceApplied = false;
        row.SelectedOfficialOption = '';
        row.PriceSource = 'manual';
        row.LiveOfficialPriceLabel = ov.note || 'Custom locked estimate';
        return;
      }

      // Primary path: SSOT `booking_windows_2027.json.rates`
      if (roomRate && toNum(roomRate.defaultJpy, 0) > 0) {
        const opts = Array.isArray(roomRate.options) ? roomRate.options : [];
        let pickedOpt = null;
        if (opts.length > 0 && optionOverrideName) {
          pickedOpt = opts.find((o) => String(o.name) === optionOverrideName) || null;
        }
        const effJPY = pickedOpt ? toNum(pickedOpt.total_jpy, 0) : toNum(roomRate.defaultJpy, 0);
        row.PlannedJPY = effJPY;
        row.OnsiteTaxEstJPY = defaultTaxForRoom(effJPY);
        syncRoomTypeFromOption(pickedOpt ? pickedOpt.name : (opts.length === 0 ? optionOverrideName : ''));

        if (roomRate.status === 'live') {
          const liveLbl = pickedOpt
            ? `${pickedOpt.name}${pickedOpt.plan_note ? ` (${pickedOpt.plan_note})` : ''}`
            : (roomRate.defaultLabel || 'Live Official stay total');
          row.LiveOfficialPriceApplied = true;
          row.PriceSource = 'live_official';
          row.SelectedOfficialOption = pickedOpt ? pickedOpt.name : '';
          row.LiveOfficialPriceLabel = liveLbl;
          row.LiveOfficialProbedAt = (rateEntry && rateEntry.probedAt) || (bwJson && bwJson.generated_at_jst) || '';
          return;
        }

        row.LiveOfficialPriceApplied = false;
        row.PriceSource = 'benchmark';
        row.SelectedOfficialOption = pickedOpt ? pickedOpt.name : '';
        row.LiveOfficialPriceLabel = pickedOpt
          ? `${pickedOpt.name}${pickedOpt.plan_note ? ` (${pickedOpt.plan_note})` : ''}`
          : '';
        return;
      }

      // Legacy fallback if an older bwJson without top-level `rates` is supplied
      const probe = (bwJson && Array.isArray(bwJson.hotels)) ? getStopProbeData(bwJson, sid, stop7ActiveCode) : null;
      const off = probe && probe.official;
      if (off && off.probeState === 'VERIFIED_OPEN') {
        const opts = isParents ? (off.roomOptions3p || []) : (off.roomOptions2p || []);
        let pickedOpt = null;
        if (optionOverrideName) {
          pickedOpt = opts.find((o) => String(o.name) === optionOverrideName) || null;
        }
        const liveJPY = pickedOpt ? toNum(pickedOpt.total_jpy, 0) : (isParents ? off.matchedTotal3pJPY : off.matchedTotal2pJPY);
        const liveLbl = pickedOpt
          ? `${pickedOpt.name}${pickedOpt.plan_note ? ` (${pickedOpt.plan_note})` : ''}`
          : (isParents ? off.matchedRoomLabel3p : off.matchedRoomLabel2p);
        if (liveJPY && liveJPY > 0) {
          row.PlannedJPY = liveJPY;
          if (tokyoPct > 0) row.OnsiteTaxEstJPY = Math.round(liveJPY * tokyoPct);
          syncRoomTypeFromOption(pickedOpt ? pickedOpt.name : '');
          row.LiveOfficialPriceApplied = true;
          row.PriceSource = 'live_official';
          row.SelectedOfficialOption = pickedOpt ? pickedOpt.name : '';
          row.LiveOfficialPriceLabel = liveLbl || 'Live Official stay total';
          row.LiveOfficialProbedAt = probe.probedAtJST || '';
          return;
        }
      }

      if (row.LiveOfficialPriceApplied || row.PriceSource === 'manual') {
        row.PlannedJPY = row.CatalogBenchmarkJPY;
        if (tokyoPct > 0 && row.PlannedJPY > 0) row.OnsiteTaxEstJPY = Math.round(row.PlannedJPY * tokyoPct);
      }
      syncRoomTypeFromOption(optionOverrideName);
      row.LiveOfficialPriceApplied = false;
      row.PriceSource = 'benchmark';
      row.SelectedOfficialOption = '';
      row.LiveOfficialPriceLabel = '';
    });
    return hotelBookings;
  }

  const hydrateHotelsFromRatesSSOT = applyLiveOfficialPricesToUnbooked;

  function parseCarRentalPick(settings) {
    const raw = settings && settings.carRentalPickJSON;
    if (!raw) return {};
    if (typeof raw === 'object') return raw;
    try {
      const parsed = JSON.parse(String(raw));
      return (parsed && typeof parsed === 'object') ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function getCarProviderVariants(provObj) {
    if (!provObj || typeof provObj !== 'object') return [];
    const out = [];
    ['jp', 'en'].forEach((portal) => {
      const p = provObj[portal];
      if (!p || !Array.isArray(p.variants)) return;
      p.variants.forEach((v) => {
        if (!v || !v.key) return;
        out.push(Object.assign({}, v, {
          portal,
          portalStatus: p.status || 'estimate',
          proxyDates: p.proxyDates || '',
          maxReturnDate: p.maxReturnDate || '',
          earliestOpenSgt: p.earliestOpenSgt || '',
          portalSource: p.source || '',
          portalUrl: p.url || '',
        }));
      });
    });
    out.sort((a, b) => {
      if (Boolean(a.available) !== Boolean(b.available)) return a.available ? -1 : 1;
      return toNum(a.totalJpy, 9999999) - toNum(b.totalJpy, 9999999);
    });
    return out;
  }

  /**
   * Hydrates CAR_1 in flightsTransport directly from car_rental_windows_2027.json (SSOT).
   * Respects:
   *   1. Booked / Confirmed status (never overwrites actual booked vendor/price)
   *   2. User manual lock (`pick.mode === 'manual'`)
   *   3. User-picked specific provider + EN/JP variant (`pick.mode === 'variant'`)
   */
  function applyCarRentalSelectionToState(flightsTransport, carWinJson, settings) {
    if (!Array.isArray(flightsTransport) || !carWinJson || !carWinJson.providers) return flightsTransport;
    const carRow = flightsTransport.find((r) => r && (r.LegID === 'CAR_1' || r.Type === 'RentalCar'));
    if (!carRow) return flightsTransport;
    const fx = toNum(settings && settings.fxRate, 123.57) || 123.57;
    const isBooked = ['Booked', 'Confirmed'].includes(String(carRow.Status || ''));
    const pick = parseCarRentalPick(settings);

    carRow.CarWindowsProbedAt = carWinJson.generated_at_jst || '';

    if (isBooked) {
      carRow.CarPriceSource = 'booked';
      return flightsTransport;
    }
    if (pick && pick.mode === 'manual') {
      carRow.CarPriceSource = 'manual';
      return flightsTransport;
    }

    const providersMap = carWinJson.providers || {};
    const curVendorLow = String(carRow.CarrierOrVendor || '').toLowerCase();
    let providerId = pick && pick.providerId && providersMap[pick.providerId] ? pick.providerId : '';
    if (!providerId) {
      const matched = CAR_RENTAL_PROVIDERS.find((p) => curVendorLow.includes(p.id) || (p.id === 'jr' && curVendorLow.includes('ekiren')));
      providerId = (matched && providersMap[matched.id]) ? matched.id : 'toyota';
    }
    const provObj = providersMap[providerId] || providersMap.toyota || Object.values(providersMap)[0];
    if (!provObj) return flightsTransport;

    const allVars = getCarProviderVariants(provObj);
    if (!allVars.length) return flightsTransport;

    let chosen = null;
    if (pick && pick.variantKey) {
      chosen = allVars.find((v) => v.key === pick.variantKey) || null;
    }
    if (!chosen) {
      // Default to cheapest available variant on the provider (preferring JP when cheaper)
      chosen = allVars.find((v) => v.available) || allVars[0];
    }
    if (!chosen) return flightsTransport;

    const meta = CAR_RENTAL_PROVIDERS.find((p) => p.id === provObj.id) || {};
    const portalTag = chosen.portal === 'jp' ? 'JP Official' : 'EN Official';
    carRow.CarrierOrVendor = `${provObj.name || meta.vendorName || providerId} (${portalTag})`;
    carRow.FlightOrModel = `${chosen.name} · ${chosen.seats || '7–8 seats'} (5 adults + 6 suitcases · 2WD)`;
    if (meta.pickup) carRow.TerminalOrPickup = meta.pickup;
    if (meta.dropoff) carRow.Dropoff = meta.dropoff;
    carRow.CostCurrency = 'JPY';
    carRow.CostAmount = toNum(chosen.totalJpy, carRow.CostAmount || 115000);
    carRow.CostSGD = round2(carRow.CostAmount / fx);
    carRow.Status = chosen.portalStatus === 'live' ? 'WindowOpen' : 'Waiting';
    carRow.CarPriceSource = chosen.portalStatus === 'live' ? 'live_official' : 'estimate';
    carRow.CarActiveProviderId = provObj.id;
    carRow.CarActivePortal = chosen.portal;
    carRow.CarActiveVariantKey = chosen.key;
    carRow.CarActiveVariantName = chosen.name;
    carRow.CarProxyDates = chosen.proxyDates || '';
    carRow.CarMaxReturnDate = chosen.maxReturnDate || '';
    carRow.CarEarliestOpenSgt = chosen.earliestOpenSgt || '';
    carRow.CarSourceLabel = chosen.portalSource || '';
    carRow.CarBreakdown = {
      baseJpy: toNum(chosen.baseJpy, 0),
      modelFeeJpy: toNum(chosen.modelFeeJpy, 0),
      oneWayFeeJpy: toNum(chosen.oneWayFeeJpy, 0),
      coverageJpy: toNum(chosen.coverageJpy, 0),
      etcCardJpy: toNum(chosen.etcCardJpy, 0),
      totalJpy: toNum(chosen.totalJpy, 0),
      note: chosen.note || '',
    };
    return flightsTransport;
  }

  function parseFlightSelection(settings) {
    const raw = settings && settings.flightSelectionJSON;
    if (!raw) return {};
    if (typeof raw === 'object') return raw;
    try {
      const parsed = JSON.parse(String(raw));
      return (parsed && typeof parsed === 'object') ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function getFlightLegOptions(legObj) {
    if (!legObj || !Array.isArray(legObj.options)) return [];
    return legObj.options.filter((o) => {
      if (!o || !o.option_id) return false;
      if (o.non_stop === false) return false;
      if (o.fare_family && !/value/i.test(String(o.fare_family))) return false;
      return true;
    });
  }

  function computeFlightSelectionPricing(flightWinJson, selection) {
    const fw = flightWinJson && Array.isArray(flightWinJson.legs) ? flightWinJson : null;
    if (!fw) return null;
    const adults = Math.max(1, Math.round(toNum(fw.adults, 5)));
    const baseTotalSgd = round2(toNum(fw.base_total_sgd, 6997.5));
    const selLegs = (selection && selection.legs && typeof selection.legs === 'object') ? selection.legs : {};
    const pickedByLeg = {};
    let totalDeltaSgd = 0;

    fw.legs.forEach((leg) => {
      const opts = getFlightLegOptions(leg);
      if (!opts.length) return;
      const reqId = selLegs[leg.leg_id] || leg.default_option_id || '';
      const chosen = opts.find((o) => o.option_id === reqId)
        || opts.find((o) => o.is_base)
        || opts[0];
      if (!chosen) return;
      const dTot = round2(toNum(chosen.delta_total_sgd, 0));
      const dPax = chosen.delta_per_adult_sgd !== undefined
        ? round2(toNum(chosen.delta_per_adult_sgd, 0))
        : round2(dTot / adults);
      pickedByLeg[leg.leg_id] = Object.assign({}, chosen, {
        delta_total_sgd: dTot,
        delta_per_adult_sgd: dPax,
      });
      totalDeltaSgd = round2(totalDeltaSgd + dTot);
    });

    const totalSgd = round2(baseTotalSgd + totalDeltaSgd);
    const perAdultSgd = round2(totalSgd / adults);
    const siblings3Sgd = round2(perAdultSgd * 3);
    const isLive = String(fw.source_mode || '').toLowerCase() === 'live_probe';

    return {
      adults,
      baseTotalSgd,
      basePerAdultSgd: round2(baseTotalSgd / adults),
      totalDeltaSgd,
      totalDeltaPerAdultSgd: round2(totalDeltaSgd / adults),
      totalSgd,
      perAdultSgd,
      siblings3Sgd,
      isLive,
      pickedByLeg,
      generatedAtSgt: fw.generated_at_sgt || fw.generated_at_jst || '',
      sourceLabel: fw.source_label || fw.airline || 'Singapore Airlines Multi-City (Economy Value)',
      fareFamily: fw.fare_family || 'Economy Value',
    };
  }

  function formatAirportCityLabel(code) {
    const c = String(code || '').toUpperCase();
    if (c === 'SIN') return 'Singapore (SIN)';
    if (c === 'HND') return 'Tokyo (HND)';
    if (c === 'NRT') return 'Tokyo (NRT)';
    if (c === 'TYO') return 'Tokyo (TYO)';
    if (c === 'CTS') return 'Sapporo (CTS)';
    return c || '';
  }

  /**
   * Hydrates FLT_1..FLT_4 in flightsTransport directly from flight_windows_2027.json (SSOT).
   * Respects:
   *   1. Booked / Confirmed status (never overwrites actual booked flights/price)
   *   2. User manual lock (`sel.mode === 'manual'`)
   *   3. User-picked per-leg Economy Value timings (`sel.legs = { FLT_1: ..., FLT_2: ..., ... }`)
   */
  function applyFlightSelectionToState(flightsTransport, flightWinJson, settings) {
    if (!Array.isArray(flightsTransport) || !flightWinJson || !Array.isArray(flightWinJson.legs)) return flightsTransport;
    const flt1 = flightsTransport.find((r) => r && r.LegID === 'FLT_1');
    if (!flt1) return flightsTransport;

    const isBooked = ['Booked', 'Confirmed'].includes(String(flt1.Status || ''));
    const sel = parseFlightSelection(settings);
    const pricing = computeFlightSelectionPricing(flightWinJson, sel);
    if (!pricing) return flightsTransport;

    flt1.FlightWindowsProbedAt = pricing.generatedAtSgt || '';
    flt1.FlightSourceLabel = pricing.sourceLabel || '';

    if (isBooked) {
      flt1.FlightPriceSource = 'booked';
      return flightsTransport;
    }
    if (sel && sel.mode === 'manual') {
      flt1.FlightPriceSource = 'manual';
      flt1.FlightBreakdown = pricing;
      return flightsTransport;
    }

    flightWinJson.legs.forEach((leg) => {
      const row = flightsTransport.find((r) => r && r.LegID === leg.leg_id);
      const opt = pricing.pickedByLeg[leg.leg_id];
      if (!row || !opt) return;

      const depCity = formatAirportCityLabel(opt.dep_airport || leg.origin);
      const arrCity = formatAirportCityLabel(opt.arr_airport || leg.destination);
      if (depCity && arrCity) row.Route = `${depCity} → ${arrCity}`;

      const depTz = opt.dep_tz ? ` ${opt.dep_tz}` : '';
      const arrTz = opt.arr_tz ? ` ${opt.arr_tz}` : '';
      const nextDayTag = opt.next_day ? ' (+1d)' : '';
      if (opt.dep_time) row.DepTime = `${opt.dep_time}${depTz}`;
      if (opt.arr_time) row.ArrTime = `${opt.arr_time}${arrTz}${nextDayTag}`;

      const parts = [opt.flight_number || opt.option_id];
      if (opt.aircraft) parts.push(opt.aircraft);
      const durStr = opt.duration ? ` (${opt.duration})` : '';
      row.FlightOrModel = `${parts.join(' · ')}${durStr}`;

      if (opt.carrier) row.CarrierOrVendor = opt.carrier;
      if (opt.dep_terminal) row.TerminalOrPickup = opt.dep_terminal;
      if (opt.arr_terminal) row.Dropoff = opt.arr_terminal;

      row.FlightActiveOptionId = opt.option_id;
      row.FlightDeltaTotalSgd = opt.delta_total_sgd;
      row.FlightDeltaPerAdultSgd = opt.delta_per_adult_sgd;
    });

    flt1.CostCurrency = 'SGD';
    flt1.CostAmount = pricing.totalSgd;
    flt1.CostSGD = pricing.totalSgd;
    flt1.FlightPriceSource = pricing.isLive ? 'live_official' : 'seeded_quote';
    flt1.FlightBreakdown = pricing;
    return flightsTransport;
  }

  function buildUpcomingWindowsSummary(state, bwJson, carWinJson) {
    const bookings = (state && state.hotelBookings) || [];
    const transport = (state && state.flightsTransport) || [];
    const stop7Code = (state && state.settings && state.settings.stop7ActiveCode) || '7A';
    const isRoomBooked = (st) => ['BookedFreeCancel', 'Rechecked', 'PaidLocked'].includes(String(st || ''));
    const isTrnBooked = (st) => ['Booked', 'Confirmed'].includes(String(st || ''));

    const items = [];

    // 1. Stops 1..7 (derived strictly from live hotelBookings + official probe state)
    for (let sid = 1; sid <= 7; sid++) {
      const pair = bookings.filter((b) => Number(b.StopID) === sid);
      const primaryRoom = pair[0] || {};
      const bookedRooms = pair.filter((b) => isRoomBooked(b.Status)).length;
      const allBooked = pair.length > 0 && bookedRooms === pair.length;
      const probe = getStopProbeData(bwJson, sid, stop7Code);
      const off = probe && probe.official;
      const stateTag = allBooked ? 'BOOKED' : (off ? off.probeState : 'CHECK_MANUALLY');
      const openSGT = off && off.earliestOpenSGT ? off.earliestOpenSGT : '';
      const dLeft = stateTag === 'VERIFIED_OPEN' ? 0 : daysUntil(openSGT || (off && off.earliestOpenDateJST));

      items.push({
        id: `WIN_STOP_${sid}`,
        kind: 'hotel',
        stopId: sid,
        shortLabel: `Stop ${sid} · ${primaryRoom.City || (probe && probe.hotel) || ''}`,
        title: primaryRoom.HotelName || (probe && probe.hotel) || `Stop ${sid}`,
        bookedCount: bookedRooms,
        totalCount: pair.length || 2,
        allBooked,
        probeState: stateTag,
        maxDate: off ? off.lastBookableDate : null,
        openSGT: stateTag === 'VERIFIED_OPEN' ? 'OPEN NOW' : (openSGT || 'Check directly'),
        daysLeft: dLeft,
        jumpTab: 'hotels',
        jumpTarget: `hotel-stop-${sid}`,
      });
    }

    // 2. Flights, Rental Car, JR Hokuto (derived from flightsTransport + probe JSON)
    const flt1 = transport.find((t) => t.LegID === 'FLT_1') || {};
    const fltBooked = isTrnBooked(flt1.Status);
    items.push({
      id: 'WIN_FLIGHTS',
      kind: 'flight',
      shortLabel: 'Flights · SQ/ANA',
      title: 'Multi-City Flights (SQ 634 / NH 55 / NH 54 / SQ 633)',
      allBooked: fltBooked,
      probeState: fltBooked ? 'BOOKED' : 'VERIFIED_OPEN',
      maxDate: '2027-10-31',
      openSGT: fltBooked ? 'Confirmed' : 'OPEN NOW',
      daysLeft: fltBooked ? null : 0,
      jumpTab: 'transport',
      jumpTarget: 'transport-flights',
    });

    const car1 = transport.find((t) => t.LegID === 'CAR_1') || {};
    const rc = (bwJson && bwJson.rental_car) || {};
    const carSSOT = carWinJson || (state && state.carRentalWindows) || NODE_SSOT_CAR;
    const carBooked = isTrnBooked(car1.Status);
    const carVendorStr = String(car1.CarrierOrVendor || '');
    const matchedCarProv = CAR_RENTAL_PROVIDERS.find((p) => carVendorStr.toLowerCase().includes(p.id) || (p.id === 'jr' && carVendorStr.toLowerCase().includes('ekiren')));
    const activeProvId = car1.CarActiveProviderId || (matchedCarProv ? matchedCarProv.id : 'toyota');
    const ssotProv = carSSOT && carSSOT.providers ? carSSOT.providers[activeProvId] : null;
    const ssotPortal = ssotProv ? (ssotProv[car1.CarActivePortal || 'jp'] || ssotProv.jp || ssotProv.en) : null;
    const anyLiveCar = carSSOT && carSSOT.providers && Object.values(carSSOT.providers).some((p) => p && p.status === 'live');
    const activeCarLive = Boolean((ssotPortal && ssotPortal.status === 'live') || (ssotProv && ssotProv.status === 'live'));
    const carOpenSGT = activeCarLive
      ? 'OPEN NOW'
      : ((ssotPortal && ssotPortal.earliestOpenSgt) || rc.earliest_open_sgt || '2027-04-15 23:00 SGT');
    const carMaxDate = (ssotPortal && ssotPortal.maxReturnDate) || '6 mo prior';
    items.push({
      id: 'WIN_CAR',
      kind: 'car',
      shortLabel: `Car · ${matchedCarProv ? matchedCarProv.shortName : 'Hokkaido MPV'}`,
      title: car1.CarrierOrVendor || 'Hokkaido 8-Seater MPV (CTS → Hakodate Sta.)',
      allBooked: carBooked,
      probeState: carBooked ? 'BOOKED' : ((activeCarLive || rc.status === 'OPEN_NOW') ? 'VERIFIED_OPEN' : 'CLOSED'),
      maxDate: carMaxDate,
      openSGT: carBooked ? 'Booked' : (activeCarLive ? 'OPEN NOW' : (anyLiveCar ? `${carOpenSGT} (ORIX OPEN NOW)` : carOpenSGT)),
      daysLeft: carBooked ? null : (activeCarLive ? 0 : daysUntil(carOpenSGT)),
      jumpTab: 'transport',
      jumpTarget: 'transport-car',
    });

    const trn1 = transport.find((t) => t.LegID === 'TRN_1') || {};
    const rl = (bwJson && bwJson.rail) || {};
    const trnOpenSGT = rl.earliest_open_sgt || '2027-09-25 09:00 SGT';
    const trnBooked = isTrnBooked(trn1.Status);
    items.push({
      id: 'WIN_TRAIN',
      kind: 'train',
      shortLabel: 'Rail · JR Hokuto',
      title: 'JR Limited Express Hokuto (Hakodate → Sapporo)',
      allBooked: trnBooked,
      probeState: trnBooked ? 'BOOKED' : (rl.status === 'OPEN_NOW' ? 'VERIFIED_OPEN' : 'CLOSED'),
      maxDate: '1 mo prior',
      openSGT: trnBooked ? 'Booked' : trnOpenSGT,
      daysLeft: trnBooked ? null : daysUntil(trnOpenSGT),
      jumpTab: 'transport',
      jumpTarget: 'transport-train',
    });

    // Sort: VERIFIED_OPEN unbooked first -> soonest upcoming date -> CHECK_MANUALLY -> BOOKED last
    const rank = { VERIFIED_OPEN: 0, CLOSED: 1, CHECK_MANUALLY: 2, BOOKED: 3 };
    items.sort((a, b) => {
      if (rank[a.probeState] !== rank[b.probeState]) return rank[a.probeState] - rank[b.probeState];
      const da = a.daysLeft !== null && a.daysLeft !== undefined ? a.daysLeft : 9999;
      const db = b.daysLeft !== null && b.daysLeft !== undefined ? b.daysLeft : 9999;
      if (da !== db) return da - db;
      return (a.stopId || 99) - (b.stopId || 99);
    });

    return items;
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
    const liveFxActive = Boolean(state && state.liveFxSource && state.liveFxSource !== 'Baseline');
    const currentLiveFxRate = (state && state.settings && state.settings.fxRate) || '';
    if (cloudData && cloudData.settings && Object.keys(cloudData.settings).length) {
      Object.assign(state.settings, cloudData.settings);
      if (!state.settings.apiUrl && activeApiUrl) state.settings.apiUrl = activeApiUrl;
      const isLocked = String(state.settings.fxRateLocked || '').trim().toUpperCase() === 'TRUE';
      if (liveFxActive && !isLocked && currentLiveFxRate) {
        state.settings.fxRate = currentLiveFxRate;
      }
    }

    const basePaymentModes = JSON.parse(JSON.stringify(cat.paymentModes || DEFAULT_PAYMENT_MODES));
    state.paymentModes = (cloudData && cloudData.paymentModes && cloudData.paymentModes.length)
      ? mergeRowsByKey(basePaymentModes, cloudData.paymentModes, 'ModeID', ['Label', 'Type'])
      : basePaymentModes;

    let baseHotels = JSON.parse(JSON.stringify(cat.hotelBookings || DEFAULT_HOTEL_BOOKINGS));
    if (state.settings && state.settings.stop7ActiveCode) {
      baseHotels = applyStop7PresetToHotels(baseHotels, state.settings.stop7ActiveCode, cat.stop7Presets || STOP7_PRESETS, state.bookingWindows);
    }
    state.hotelBookings = mergeRowsByKey(
      baseHotels,
      cloudData ? (cloudData.hotelBookings || []) : (state.hotelBookings || []),
      'BookingKey',
      ['RateKey', 'RatePax', 'City', 'HotelName', 'HotelNameJP', 'AddressJP', 'MapCode', 'PhoneJP', 'RoomGroup', 'RoomType', 'MealPlan', 'Channel', 'OfficialURL', 'ParentNote', 'EstimateSource']
    );

    const baseTransport = JSON.parse(JSON.stringify(cat.flightsTransport || DEFAULT_FLIGHTS_TRANSPORT));
    const confirmedFlightLegIds = new Set(
      baseTransport
        .filter((t) => (t.Type === 'IntlFlight' || t.Type === 'DomFlight') && ['Confirmed', 'Booked'].includes(String(t.Status || '')))
        .map((t) => t.LegID)
    );
    state.flightsTransport = mergeRowsByKey(
      baseTransport,
      cloudData ? (cloudData.flightsTransport || []) : (state.flightsTransport || []),
      'LegID',
      ['Type', 'Route', 'Date', 'DepTime', 'ArrTime', 'CarrierOrVendor', 'FlightOrModel', 'TerminalOrPickup', 'Dropoff', 'BaggageOrLuggage', 'SeatOrOptions', 'ParentNote']
    ).map((t) => {
      if (confirmedFlightLegIds.has(t.LegID) && !['Confirmed', 'Booked'].includes(String(t.Status || ''))) {
        return Object.assign({}, t, { Status: 'Confirmed' });
      }
      return t;
    });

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

    if (cloudData) {
      if (Array.isArray(cloudData.notes)) {
        state.notesCloudSupported = true;
        const cloudNotes = cloudData.notes.map((n, i) => normalizeNoteRow(n, i)).filter(Boolean);
        const cloudIds = new Set(cloudNotes.map((n) => n.NoteID));
        const pendingLocal = (Array.isArray(state.notes) ? state.notes : [])
          .filter((n) => n && n._unsynced && !cloudIds.has(n.NoteID));
        state.notes = pendingLocal.concat(cloudNotes);
      } else {
        // Older Apps Script deployment without dedicated Notes sheet wired in yet: keep local notes intact
        state.notesCloudSupported = false;
        if (!Array.isArray(state.notes)) state.notes = [];
      }
    } else if (!Array.isArray(state.notes)) {
      state.notes = [];
    }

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

    if (state.carRentalWindows) {
      applyCarRentalSelectionToState(state.flightsTransport, state.carRentalWindows, state.settings);
    }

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

    const confirmedParentFlights = new Set(
      (baseSafe.transport || [])
        .filter((t) => (t.Type === 'IntlFlight' || t.Type === 'DomFlight') && ['Confirmed', 'Booked'].includes(String(t.Status || '')))
        .map((t) => t.LegID)
    );
    const mergedTransport = mergeRowsByKey(
      baseSafe.transport,
      parentsPayload.transport || [],
      'LegID',
      ['Type', 'Route', 'Date', 'DepTime', 'ArrTime', 'CarrierOrVendor', 'FlightOrModel', 'TerminalOrPickup', 'Dropoff', 'BaggageOrLuggage', 'SeatOrOptions', 'Notes']
    ).map((t) => Object.assign({}, t, {
      Status: (confirmedParentFlights.has(t.LegID) && !['Confirmed', 'Booked'].includes(String(t.Status || ''))) ? 'Confirmed' : t.Status,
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
    if (id === 'self' || id === 'each') return 'Each Self-Paid';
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

  const NOTE_TAGS = [
    'General',
    'Food',
    'Furano',
    'Noboribetsu',
    'Lake Toya',
    'Hakodate',
    'Sapporo',
    'Tokyo',
    'Shopping',
    'Logistics',
  ];

  function isSafeHttpUrl(url) {
    const s = String(url || '').trim();
    if (!s) return false;
    try {
      const parsed = new URL(s);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch (_) {
      return false;
    }
  }

  function extractUrlAndText(rawInput) {
    const text = String(rawInput || '').trim();
    if (!text) return { url: '', text: '' };

    // Match full http(s) URLs first, then common bare social/travel domains
    const httpRe = /https?:\/\/[^\s<>"']+/i;
    const bareRe = /\b((?:www\.|vt\.|vm\.|m\.)?(?:tiktok\.com|instagram\.com|instagr\.am|youtube\.com|youtu\.be|maps\.app\.goo\.gl|goo\.gl\/maps|maps\.google\.[a-z.]+|tabelog\.com|reddit\.com|redd\.it|x\.com|twitter\.com|xiaohongshu\.com|xhslink\.com)\/[^\s<>"']*)/i;

    let rawMatch = '';
    let normalizedUrl = '';
    const mHttp = text.match(httpRe);
    if (mHttp) {
      rawMatch = mHttp[0];
      normalizedUrl = rawMatch;
    } else {
      const mBare = text.match(bareRe);
      if (mBare) {
        rawMatch = mBare[1];
        normalizedUrl = 'https://' + rawMatch;
      }
    }

    if (normalizedUrl) {
      // Trim trailing punctuation commonly attached by mobile share sheets
      const cleaned = normalizedUrl.replace(/[.,;:!?)\]}'"»]+$/, '');
      if (isSafeHttpUrl(cleaned)) {
        const rest = text.replace(rawMatch, ' ').replace(/\s{2,}/g, ' ').trim();
        return { url: cleaned, text: rest };
      }
    }
    return { url: '', text };
  }

  function detectNoteSource(url) {
    if (!isSafeHttpUrl(url)) {
      return { key: 'note', label: 'Note', host: '', cls: 'bg-paper text-inkSoft border border-stoneLine' };
    }
    let host = '';
    try {
      host = new URL(url).hostname.replace(/^www\./i, '').toLowerCase();
    } catch (_) {
      return { key: 'web', label: 'Link', host: '', cls: 'bg-sand text-inkSoft border border-stoneLine' };
    }
    if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) {
      return { key: 'tiktok', label: 'TikTok', host, cls: 'bg-ink text-paper border border-ink' };
    }
    if (host === 'instagram.com' || host.endsWith('.instagram.com') || host === 'instagr.am') {
      return { key: 'instagram', label: 'Instagram', host, cls: 'bg-plum-light text-plum border border-plum-border' };
    }
    if (host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be') {
      return { key: 'youtube', label: 'YouTube', host, cls: 'bg-maple/10 text-maple border border-maple/25' };
    }
    if (host === 'maps.app.goo.gl' || host.startsWith('maps.google.') || (host === 'goo.gl' && String(url).includes('/maps'))) {
      return { key: 'maps', label: 'Google Maps', host, cls: 'bg-pine-light text-pine border border-pine-border' };
    }
    if (host === 'tabelog.com' || host.endsWith('.tabelog.com')) {
      return { key: 'tabelog', label: 'Tabelog', host, cls: 'bg-amberWarm-light text-amberWarm border border-amberWarm-border' };
    }
    if (host === 'reddit.com' || host.endsWith('.reddit.com') || host === 'redd.it') {
      return { key: 'reddit', label: 'Reddit', host, cls: 'bg-amberWarm-light text-amberWarm border border-amberWarm-border' };
    }
    if (host === 'x.com' || host === 'twitter.com' || host.endsWith('.twitter.com')) {
      return { key: 'x', label: 'X / Twitter', host, cls: 'bg-sand text-ink border border-stoneLine' };
    }
    if (host === 'xiaohongshu.com' || host.endsWith('.xiaohongshu.com') || host === 'xhslink.com' || host.endsWith('.xhslink.com')) {
      return { key: 'xhs', label: 'Xiaohongshu', host, cls: 'bg-maple/10 text-maple border border-maple/25' };
    }
    return { key: 'web', label: host || 'Web Link', host, cls: 'bg-sand text-inkSoft border border-stoneLine' };
  }

  function formatSheetTimestamp(dateObj) {
    const d = dateObj instanceof Date ? dateObj : new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function normalizeNoteRow(raw, idx) {
    if (!raw || typeof raw !== 'object') return null;
    const rawId = raw.NoteID !== undefined ? raw.NoteID : raw.id;
    const rawUrl = raw.URL !== undefined ? raw.URL : raw.url;
    const rawTitle = raw.Title !== undefined ? raw.Title : raw.title;
    const rawNotes = raw.Notes !== undefined ? raw.Notes : raw.note;
    const rawTag = raw.Tag !== undefined ? raw.Tag : raw.tag;
    const rawStatus = raw.Status !== undefined ? raw.Status : raw.status;
    const rawPinned = raw.Pinned !== undefined ? raw.Pinned : raw.pinned;
    const rawCreated = raw.CreatedAt !== undefined ? raw.CreatedAt : raw.createdAt;
    const rawUpdated = raw.UpdatedAt !== undefined ? raw.UpdatedAt : raw.updatedAt;

    const cleanUrl = isSafeHttpUrl(rawUrl) ? String(rawUrl).trim() : '';
    const src = detectNoteSource(cleanUrl);
    const cleanTag = NOTE_TAGS.includes(rawTag) ? rawTag : 'General';
    const statusLower = String(rawStatus || '').trim().toLowerCase();
    const cleanStatus = statusLower === 'done' || statusLower === 'checked' ? 'Done' : 'Open';
    const isPinned = rawPinned === true || String(rawPinned || '').trim().toUpperCase() === 'TRUE';

    const row = {
      NoteID: String(rawId || ('NOTE_' + (idx || 0))).trim(),
      CreatedAt: String(rawCreated || '').trim(),
      Tag: cleanTag,
      Source: String(raw.Source || src.label || 'Note').trim(),
      Title: String(rawTitle || '').trim(),
      URL: cleanUrl,
      Notes: String(rawNotes || '').trim(),
      Status: cleanStatus,
      Pinned: isPinned ? 'TRUE' : 'FALSE',
      UpdatedAt: String(rawUpdated || rawCreated || '').trim(),
    };
    if (raw._unsynced) row._unsynced = true;
    return row;
  }

  function toNotesSheetRow(noteObj) {
    const n = normalizeNoteRow(noteObj);
    if (!n) return {};
    return {
      NoteID: n.NoteID,
      CreatedAt: n.CreatedAt,
      Tag: n.Tag,
      Source: n.Source,
      Title: n.Title,
      URL: n.URL,
      Notes: n.Notes,
      Status: n.Status,
      Pinned: n.Pinned,
      UpdatedAt: n.UpdatedAt,
    };
  }

  function parseSavedNotes(settings) {
    const raw = settings && settings.savedNotesJSON;
    if (!raw) return [];
    let arr = [];
    try {
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (Array.isArray(parsed)) arr = parsed;
    } catch (_) {
      return [];
    }
    return arr
      .map((item, idx) => normalizeNoteRow(item, idx))
      .filter(Boolean);
  }

  // =========================================================================
  // EXACT 3-CARD S$5 BLOCK ENGINE & MALLEABLE PREPAY PLANNER (PHASE 9)
  // Verified Dec 2026 SG Rules:
  // - UOB Visa Signature: 1X base (0.4 mpd) per-tx S$5 floor + 9X bonus (3.6 mpd)
  //   consolidated unrounded sum capped at S$1,200 (strict S$1,000 min) floored ONCE to S$5.
  // - UOB Lady's Card (Travel): 1X base per-tx S$5 floor + 9X bonus consolidated
  //   unrounded sum capped at S$1,000/cal mo (S$0 min) floored ONCE to S$5.
  // - Trust Freedom (Miles Mode): 0% FCY fee, uncapped 1.3 mpd, per-tx S$5 blocks
  //   (floor(floor(tx / 5) * 6.5) Trust Miles; 0 miles under S$5).
  // =========================================================================
  const PREPAY_MONTHS = [
    { id: '2026-12', label: 'Dec 2026', short: "Dec '26" },
    { id: '2027-01', label: 'Jan 2027', short: "Jan '27" },
    { id: '2027-02', label: 'Feb 2027', short: "Feb '27" },
    { id: '2027-03', label: 'Mar 2027', short: "Mar '27" },
    { id: '2027-04', label: 'Apr 2027', short: "Apr '27" },
    { id: '2027-05', label: 'May 2027', short: "May '27" },
    { id: '2027-06', label: 'Jun 2027', short: "Jun '27" },
    { id: '2027-07', label: 'Jul 2027', short: "Jul '27" },
    { id: '2027-08', label: 'Aug 2027', short: "Aug '27" },
    { id: '2027-09', label: 'Sep 2027', short: "Sep '27" },
    { id: '2027-10', label: 'Oct 2027', short: "Oct '27" },
  ];

  const PREPAY_CARD_ORDER = ['uob_ladys', 'uob_vs', 'trust_freedom', 'pay_later'];

  const DEFAULT_PREPAY_CARDS = {
    uob_vs: {
      id: 'uob_vs',
      label: 'UOB Visa Sig',
      shortLabel: 'Visa Sig',
      cycleLabel: 'Stmt Period',
      fcyPct: 3.25,
      baseMpd: 0.4,
      bonusMpd: 3.6,
      minSpendSgd: 1000,
      capSgd: 1200,
      blockSizeSgd: 5,
      roundingMode: 'uob_split',
    },
    uob_ladys: {
      id: 'uob_ladys',
      label: "UOB Lady's",
      shortLabel: "Lady's",
      cycleLabel: 'Calendar Mo',
      fcyPct: 3.25,
      baseMpd: 0.4,
      bonusMpd: 3.6,
      minSpendSgd: 0,
      capSgd: 1000,
      blockSizeSgd: 5,
      roundingMode: 'uob_split',
    },
    trust_freedom: {
      id: 'trust_freedom',
      label: 'Trust Freedom',
      shortLabel: 'Trust 0%',
      cycleLabel: 'Miles Mode (0% FX)',
      fcyPct: 0.0,
      baseMpd: 1.3,
      bonusMpd: 0.0,
      minSpendSgd: 0,
      capSgd: 0,
      blockSizeSgd: 5,
      roundingMode: 'per_tx_block',
    },
    pay_later: {
      id: 'pay_later',
      label: 'Pay at Property',
      shortLabel: 'Pay Later',
      cycleLabel: 'Oct 2027 Check-in',
      fcyPct: 0.0,
      baseMpd: 0.0,
      bonusMpd: 0.0,
      minSpendSgd: 0,
      capSgd: 0,
      blockSizeSgd: 5,
      roundingMode: 'none',
    },
  };

  function resolvePrepayCardRule(cardId, cardRulesOverride) {
    const base = DEFAULT_PREPAY_CARDS[cardId] || DEFAULT_PREPAY_CARDS.pay_later;
    const ov = cardRulesOverride && cardRulesOverride[cardId];
    if (!ov || typeof ov !== 'object') return Object.assign({}, base);
    return Object.assign({}, base, {
      fcyPct: ov.fcyPct !== undefined && ov.fcyPct !== '' ? Math.max(0, toNum(ov.fcyPct, base.fcyPct)) : base.fcyPct,
      baseMpd: ov.baseMpd !== undefined && ov.baseMpd !== '' ? Math.max(0, toNum(ov.baseMpd, base.baseMpd)) : base.baseMpd,
      bonusMpd: ov.bonusMpd !== undefined && ov.bonusMpd !== '' ? Math.max(0, toNum(ov.bonusMpd, base.bonusMpd)) : base.bonusMpd,
      minSpendSgd: ov.minSpendSgd !== undefined && ov.minSpendSgd !== '' ? Math.max(0, toNum(ov.minSpendSgd, base.minSpendSgd)) : base.minSpendSgd,
      capSgd: ov.capSgd !== undefined && ov.capSgd !== '' ? Math.max(0, toNum(ov.capSgd, base.capSgd)) : base.capSgd,
      blockSizeSgd: ov.blockSizeSgd !== undefined && ov.blockSizeSgd !== '' ? Math.max(1, toNum(ov.blockSizeSgd, base.blockSizeSgd)) : base.blockSizeSgd,
    });
  }

  function computeCardBucketRewards(cardId, txAmountsSgd, opts) {
    const o = opts || {};
    const rule = resolvePrepayCardRule(cardId, o.cardRules || o.cardRuleOverride);
    const preUsedSgd = Math.max(0, round2(toNum(o.preUsedSgd, 0)));
    const mileValueCents = Math.max(0, toNum(o.mileValueCents, 1.5));
    const alreadyBilled = Boolean(o.alreadyBilled);
    const blockSize = Math.max(1, toNum(rule.blockSizeSgd, 5));
    const fcyMult = 1 + (rule.fcyPct / 100);

    const cleanTxs = (Array.isArray(txAmountsSgd) ? txAmountsSgd : [])
      .map((v) => Math.max(0, toNum(v, 0)))
      .filter((v) => v > 0);

    const midTxs = cleanTxs.map((v) => (alreadyBilled ? round2(v / fcyMult) : round2(v)));
    const billedTxs = cleanTxs.map((v) => (alreadyBilled ? round2(v) : round2(v * fcyMult)));

    const totalMidSgd = round2(midTxs.reduce((a, b) => a + b, 0));
    const billedSgd = round2(billedTxs.reduce((a, b) => a + b, 0));
    const fcyFeeSgd = round2(Math.max(0, billedSgd - totalMidSgd));
    const combinedPeriodSgd = round2(billedSgd + preUsedSgd);
    const hasCap = rule.capSgd > 0;
    const remainingCapBeforeHotelSgd = hasCap ? Math.max(0, round2(rule.capSgd - preUsedSgd)) : null;

    let baseMiles = 0;
    let bonusMiles = 0;
    let overflowSgd = 0;
    let eligibleBonusSgd = 0;
    let roundingLossMiles = 0;
    let status = 'EMPTY';
    let tightMinBuffer = false;

    if (rule.roundingMode === 'uob_split') {
      const basePerBlock = rule.baseMpd * blockSize;
      const bonusPerBlock = rule.bonusMpd * blockSize;
      baseMiles = billedTxs.reduce((acc, tx) => acc + Math.round(Math.floor(tx / blockSize) * basePerBlock), 0);

      if (billedSgd <= 0) {
        status = (hasCap && preUsedSgd >= rule.capSgd - 1e-6) ? 'CAP_FULL' : 'EMPTY';
      } else {
        const meetsMin = rule.minSpendSgd <= 0 || combinedPeriodSgd >= rule.minSpendSgd - 1e-6;
        if (!meetsMin) {
          bonusMiles = 0;
          eligibleBonusSgd = 0;
          overflowSgd = 0;
          status = 'UNDER_MIN';
          const idealBase = billedSgd * rule.baseMpd;
          roundingLossMiles = Math.max(0, Math.round(idealBase - baseMiles));
        } else {
          const capAvail = hasCap ? remainingCapBeforeHotelSgd : Infinity;
          eligibleBonusSgd = round2(Math.min(billedSgd, capAvail));
          bonusMiles = Math.round(Math.floor((eligibleBonusSgd + 1e-9) / blockSize) * bonusPerBlock);
          overflowSgd = hasCap ? Math.max(0, round2(billedSgd - capAvail)) : 0;
          tightMinBuffer = rule.minSpendSgd > 0 && overflowSgd <= 0 && combinedPeriodSgd < rule.minSpendSgd + 25;
          status = overflowSgd > 0 ? 'OVERFLOW' : (tightMinBuffer ? 'TIGHT_MIN' : 'OPTIMAL');
          const idealMiles = (eligibleBonusSgd * (rule.baseMpd + rule.bonusMpd)) + (overflowSgd * rule.baseMpd);
          roundingLossMiles = Math.max(0, Math.round(idealMiles - (baseMiles + bonusMiles)));
        }
      }
    } else if (rule.roundingMode === 'per_tx_block') {
      const milesPerBlock = rule.baseMpd * blockSize;
      baseMiles = billedTxs.reduce((acc, tx) => acc + Math.floor(Math.floor(tx / blockSize) * milesPerBlock), 0);
      bonusMiles = 0;
      status = billedSgd > 0 ? 'UNCAPPED' : 'EMPTY';
      roundingLossMiles = Math.max(0, Math.round(billedSgd * rule.baseMpd - baseMiles));
    } else {
      baseMiles = 0;
      bonusMiles = 0;
      status = billedSgd > 0 ? 'DEFERRED' : 'EMPTY';
      roundingLossMiles = 0;
    }

    const totalMiles = Math.max(0, Math.round(baseMiles + bonusMiles));
    const effMpd = billedSgd > 0 ? round2(totalMiles / billedSgd) : 0;
    const milesValueSgd = round2(totalMiles * (mileValueCents / 100));
    const netBenefitSgd = round2(milesValueSgd - fcyFeeSgd);
    const costPerMileCents = totalMiles > 0 ? round2((fcyFeeSgd / totalMiles) * 100) : 0;
    const capUtilizationPct = hasCap && rule.capSgd > 0 ? Math.min(100, Math.round((combinedPeriodSgd / rule.capSgd) * 100)) : 0;
    const remainingCapAfterHotelSgd = hasCap ? Math.max(0, round2(rule.capSgd - combinedPeriodSgd)) : null;

    return {
      cardId: rule.id,
      rule,
      txCount: billedTxs.length,
      totalMidSgd,
      billedSgd,
      fcyFeeSgd,
      preUsedSgd,
      combinedPeriodSgd,
      remainingCapBeforeHotelSgd,
      remainingCapAfterHotelSgd,
      capUtilizationPct,
      eligibleBonusSgd,
      overflowSgd,
      baseMiles,
      bonusMiles,
      totalMiles,
      roundingLossMiles,
      effMpd,
      milesValueSgd,
      netBenefitSgd,
      costPerMileCents,
      tightMinBuffer,
      status,
    };
  }

  // Empirical scarcity profiles from 330-probe CDP study (hotel_leadtime_study_2027.json)
  // Rule: Secure the room FIRST; never delay an EXTREME/CRITICAL room to chase S$10 of UOB miles.
  const ROOM_SCARCITY_PROFILES = {
    S3_PARENTS:  { tier: 'EXTREME',  riskScore: 99, maxDeferMonths: 0, openMonth: '2027-05', badge: 'Minute-1',   reason: 'Only 3 en-suite rooms in entire ryokan; 489pro probe opens May 1 JST (Apr 30 23:00 SGT)' },
    S3_BROTHERS: { tier: 'EXTREME',  riskScore: 98, maxDeferMonths: 0, openMonth: '2027-05', badge: 'Minute-1',   reason: 'Only 3 en-suite rooms in entire ryokan; lock immediately after Parents room on May 1 JST open' },
    S6_PARENTS:  { tier: 'CRITICAL', riskScore: 96, maxDeferMonths: 0, openMonth: '2026-12', badge: 'Lock Now',   reason: '100% sold out <180d (61% sold out overall) and climbing +6.1%/mo' },
    S6_BROTHERS: { tier: 'CRITICAL', riskScore: 94, maxDeferMonths: 0, openMonth: '2026-12', badge: 'Lock Now',   reason: 'Essential Twin already sold out for Oct 25-28; remaining 2p climbs +6.1%/mo' },
    S7_PARENTS:  { tier: 'CRITICAL', riskScore: 93, maxDeferMonths: 0, openMonth: '2026-12', badge: 'Lock Now',   reason: '100% sold out <90d (53% sold out overall); jumped +10.2% intraday' },
    S7_BROTHERS: { tier: 'CRITICAL', riskScore: 92, maxDeferMonths: 0, openMonth: '2026-12', badge: 'Lock Now',   reason: '100% sold out <90d (72% sold out overall); jumped +12.8% intraday' },
    S4_PARENTS:  { tier: 'CRITICAL', riskScore: 88, maxDeferMonths: 0, openMonth: '2027-02', badge: 'Lock Open',  reason: 'Nonokaze Club lakefront peak foliage; live probe opens Feb 1 JST / Jan 31 23:00 SGT (watch Jan 1 probe)' },
    S4_BROTHERS: { tier: 'CRITICAL', riskScore: 86, maxDeferMonths: 0, openMonth: '2027-02', badge: 'Lock Open',  reason: 'Nonokaze Club lakefront peak foliage; live probe opens Feb 1 JST / Jan 31 23:00 SGT (watch Jan 1 probe)' },
    S1_PARENTS:  { tier: 'HIGH',     riskScore: 78, maxDeferMonths: 1, openMonth: '2026-12', badge: 'Lock Early', reason: '27th pct value now; sharp +45% to +74% price cliff inside 120d' },
    S1_BROTHERS: { tier: 'HIGH',     riskScore: 75, maxDeferMonths: 1, openMonth: '2026-12', badge: 'Lock Early', reason: '27th pct value now; climbs +3.7%/mo closer to check-in' },
    S5_BROTHERS: { tier: 'MODERATE', riskScore: 70, maxDeferMonths: 2, openMonth: '2026-12', badge: 'Flex Early', reason: 'Creeping up (+1.5% intraday); 67-100% sold out <60d' },
    S5_PARENTS:  { tier: 'MODERATE', riskScore: 66, maxDeferMonths: 2, openMonth: '2026-12', badge: 'Flex Early', reason: 'Steady upward creep (+1.3% intraday); book Free-Cancel now' },
    S2_BROTHERS: { tier: 'LOW',      riskScore: 58, maxDeferMonths: 3, openMonth: '2026-12', badge: 'Flex / Cap', reason: 'Seasonal Hokkaido curve (~50% sold out <90d); best UOB cap filler' },
    S2_PARENTS:  { tier: 'LOW',      riskScore: 56, maxDeferMonths: 3, openMonth: '2026-12', badge: 'Flex / Cap', reason: 'Seasonal Hokkaido curve; ideal UOB Visa Sig bullseye in Month 2-3' },
  };

  function getRoomScarcityProfile(bookingKey, stopId) {
    if (bookingKey && ROOM_SCARCITY_PROFILES[bookingKey]) {
      return Object.assign({}, ROOM_SCARCITY_PROFILES[bookingKey]);
    }
    const sid = Number(stopId || 0);
    if (sid === 3) return { tier: 'EXTREME', riskScore: 98, maxDeferMonths: 0, openMonth: '2027-05', badge: 'Minute-1', reason: 'Only 3 en-suite rooms; lock on May 1 JST open minute' };
    if (sid === 4) return { tier: 'CRITICAL', riskScore: 87, maxDeferMonths: 0, openMonth: '2027-02', badge: 'Lock Open', reason: 'Peak foliage lakefront; live probe opens Feb 1 JST (Jan 31 23:00 SGT)' };
    if (sid === 6 || sid === 7) return { tier: 'CRITICAL', riskScore: 93, maxDeferMonths: 0, openMonth: '2026-12', badge: 'Lock Now', reason: 'High sell-out and price jump risk; lock immediately' };
    if (sid === 1) return { tier: 'HIGH', riskScore: 76, maxDeferMonths: 1, openMonth: '2026-12', badge: 'Lock Early', reason: 'Sharp late price cliff; lock early' };
    if (sid === 5) return { tier: 'MODERATE', riskScore: 68, maxDeferMonths: 2, openMonth: '2026-12', badge: 'Flex Early', reason: 'Moderate upward creep; lock Free-Cancel now' };
    return { tier: 'LOW', riskScore: 57, maxDeferMonths: 3, openMonth: '2026-12', badge: 'Flex / Cap', reason: 'Flexible seasonal room; good UOB cap filler' };
  }

  function addPrepayMonths(monthId, offset) {
    const ids = PREPAY_MONTHS.map((m) => m.id);
    const idx = ids.indexOf(monthId);
    if (idx < 0) return monthId;
    return ids[Math.max(0, Math.min(ids.length - 1, idx + Number(offset || 0)))];
  }

  function buildDefaultPrepayPlan(presetKey) {
    const key = String(presetKey || 'scarcity_first');
    const preUsed = {
      '2026-12:uob_ladys': { amountSgd: 1000, note: 'Plane Tickets (Dec Maxed)' },
    };

    // Scarcity-First (Default): Lock ALL 4 Critical open rooms (6A & 7A) in Dec '26 immediately
    // (S7_BROTHERS hits Dec Visa Sig bullseye; 6A 3p/2p + S7_PARENTS lock on Trust Freedom 0% FX with zero delay).
    // Fill Jan-Mar '27 UOB caps cleanly while reserving Feb Lady's for Stop 4 Nonokaze (~Feb 1 JST / Jan 31 23:00 SGT).
    // Lock 3B Tamanoyu on Minute-1 in May '27 (~May 1 JST / Apr 30 23:00 SGT).
    const scarcityFirstAssignments = {
      S7_BROTHERS: { month: '2026-12', card: 'uob_vs' },
      S6_PARENTS:  { month: '2026-12', card: 'trust_freedom' },
      S6_BROTHERS: { month: '2026-12', card: 'trust_freedom' },
      S7_PARENTS:  { month: '2026-12', card: 'trust_freedom' },
      S1_PARENTS:  { month: '2027-01', card: 'uob_vs' },
      S1_BROTHERS: { month: '2027-01', card: 'uob_vs' },
      S2_BROTHERS: { month: '2027-01', card: 'uob_vs' },
      S5_BROTHERS: { month: '2027-01', card: 'uob_ladys' },
      S4_BROTHERS: { month: '2027-02', card: 'uob_ladys' },
      S4_PARENTS:  { month: '2027-02', card: 'trust_freedom' },
      S2_PARENTS:  { month: '2027-02', card: 'uob_vs' },
      S5_PARENTS:  { month: '2027-03', card: 'uob_ladys' },
      S3_BROTHERS: { month: '2027-05', card: 'uob_ladys' },
      S3_PARENTS:  { month: '2027-05', card: 'uob_vs' },
    };

    // Aggressive 4-Mo Miles-Max (opt-in legacy preset; carries higher sell-out/price-surge risk on 6A/7A)
    const aggressive4MoAssignments = {
      S7_PARENTS:  { month: '2026-12', card: 'uob_vs' },
      S6_PARENTS:  { month: '2027-01', card: 'uob_ladys' },
      S6_BROTHERS: { month: '2027-01', card: 'uob_vs' },
      S1_PARENTS:  { month: '2027-01', card: 'uob_vs' },
      S4_BROTHERS: { month: '2027-02', card: 'uob_ladys' },
      S4_PARENTS:  { month: '2027-02', card: 'trust_freedom' },
      S5_BROTHERS: { month: '2027-02', card: 'uob_vs' },
      S2_BROTHERS: { month: '2027-02', card: 'uob_vs' },
      S5_PARENTS:  { month: '2027-03', card: 'uob_ladys' },
      S1_BROTHERS: { month: '2027-03', card: 'uob_ladys' },
      S2_PARENTS:  { month: '2027-03', card: 'uob_vs' },
      S7_BROTHERS: { month: '2027-04', card: 'uob_vs' },
      S3_BROTHERS: { month: '2027-05', card: 'uob_ladys' },
      S3_PARENTS:  { month: '2027-05', card: 'uob_vs' },
    };

    let assignments = JSON.parse(JSON.stringify(key === 'rec_4mo' ? aggressive4MoAssignments : scarcityFirstAssignments));
    if (key === 'fast_dec_trust') {
      // Lock ALL 10 currently open rooms in Dec '26 immediately (Visa Sig bullseye + Trust 0% FX for the rest)
      assignments = {
        S7_BROTHERS: { month: '2026-12', card: 'uob_vs' },
        S6_PARENTS:  { month: '2026-12', card: 'trust_freedom' },
        S6_BROTHERS: { month: '2026-12', card: 'trust_freedom' },
        S7_PARENTS:  { month: '2026-12', card: 'trust_freedom' },
        S1_PARENTS:  { month: '2026-12', card: 'trust_freedom' },
        S1_BROTHERS: { month: '2026-12', card: 'trust_freedom' },
        S5_PARENTS:  { month: '2026-12', card: 'trust_freedom' },
        S5_BROTHERS: { month: '2026-12', card: 'trust_freedom' },
        S2_PARENTS:  { month: '2026-12', card: 'trust_freedom' },
        S2_BROTHERS: { month: '2026-12', card: 'trust_freedom' },
        S4_BROTHERS: { month: '2027-02', card: 'uob_ladys' },
        S4_PARENTS:  { month: '2027-02', card: 'trust_freedom' },
        S3_BROTHERS: { month: '2027-05', card: 'uob_ladys' },
        S3_PARENTS:  { month: '2027-05', card: 'uob_vs' },
      };
    } else if (key === 'all_trust') {
      Object.keys(assignments).forEach((bk) => {
        assignments[bk] = {
          month: bk.startsWith('S4_') ? '2027-02' : (bk.startsWith('S3_') ? '2027-05' : '2026-12'),
          card: 'trust_freedom',
        };
      });
    } else if (key === 'all_pay_later') {
      Object.keys(assignments).forEach((bk) => {
        assignments[bk] = { month: '2027-10', card: 'pay_later' };
      });
    }

    return {
      version: 2,
      presetKey: key,
      mileValueCents: 1.5,
      includeUpcomingStops: false,
      preUsed,
      cardRules: {},
      roomJpyOverrides: {},
      skippedRebookKeys: {},
      assignments,
    };
  }

  function parsePrepayPlanConfig(settings) {
    const fallback = buildDefaultPrepayPlan('scarcity_first');
    const raw = settings && settings.prepayPlanJSON;
    if (!raw) return fallback;
    try {
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (!parsed || typeof parsed !== 'object') return fallback;
      const mergedAssignments = Object.assign({}, fallback.assignments);
      if (parsed.assignments && typeof parsed.assignments === 'object') {
        Object.keys(parsed.assignments).forEach((bk) => {
          const item = parsed.assignments[bk];
          if (item && typeof item === 'object') {
            const validMonth = PREPAY_MONTHS.some((m) => m.id === item.month) ? item.month : (mergedAssignments[bk] ? mergedAssignments[bk].month : '2027-01');
            const validCard = DEFAULT_PREPAY_CARDS[item.card] ? item.card : (mergedAssignments[bk] ? mergedAssignments[bk].card : 'uob_vs');
            mergedAssignments[bk] = { month: validMonth, card: validCard };
          }
        });
      }
      const preUsed = {};
      const srcPreUsed = (parsed.preUsed && typeof parsed.preUsed === 'object') ? parsed.preUsed : fallback.preUsed;
      Object.keys(srcPreUsed).forEach((k) => {
        const entry = srcPreUsed[k];
        if (entry && typeof entry === 'object') {
          const amt = Math.max(0, round2(toNum(entry.amountSgd, 0)));
          const note = String(entry.note || '').trim();
          if (amt > 0 || note) {
            preUsed[k] = { amountSgd: amt, note };
          }
        }
      });
      const cardRules = (parsed.cardRules && typeof parsed.cardRules === 'object') ? parsed.cardRules : {};
      const roomJpyOverrides = (parsed.roomJpyOverrides && typeof parsed.roomJpyOverrides === 'object') ? parsed.roomJpyOverrides : {};
      const skippedRebookKeys = {};
      if (parsed.skippedRebookKeys && typeof parsed.skippedRebookKeys === 'object') {
        Object.keys(parsed.skippedRebookKeys).forEach((bk) => {
          if (parsed.skippedRebookKeys[bk]) skippedRebookKeys[bk] = true;
        });
      }
      return {
        version: 2,
        presetKey: String(parsed.presetKey || 'custom'),
        mileValueCents: Math.max(0.5, Math.min(5.0, round2(toNum(parsed.mileValueCents, 1.5)))),
        includeUpcomingStops: Boolean(parsed.includeUpcomingStops),
        preUsed,
        cardRules,
        roomJpyOverrides,
        skippedRebookKeys,
        assignments: mergedAssignments,
      };
    } catch (_) {
      return fallback;
    }
  }

  function buildNormalizedPlannerRooms(hotelBookings, bookingWindows, plan) {
    const bookings = Array.isArray(hotelBookings) && hotelBookings.length ? hotelBookings : DEFAULT_HOTEL_BOOKINGS;
    const overrides = (plan && plan.roomJpyOverrides) || {};
    const rooms = bookings.map((rm) => {
      const sid = Number(rm.StopID || 0);
      const is3p = String(rm.RatePax || '').toLowerCase() === '3p' || String(rm.RoomGroup || '').toLowerCase().includes('parent');
      const status = String(rm.Status || 'Waiting');
      const isBooked = ['BookedFreeCancel', 'Rechecked', 'PaidLocked'].includes(status);
      const isPaid = status === 'PaidLocked';
      const probe = bookingWindows ? getStopProbeData(bookingWindows, sid, rm.RateKey && rm.RateKey.startsWith('7C') ? '7C' : '7A') : null;
      const probeOpen = Boolean(probe && probe.official && probe.official.probeState === 'VERIFIED_OPEN');
      const isOpen = probeOpen || status === 'WindowOpen' || isBooked || [1, 2, 5, 6, 7].includes(sid);
      const actualJpy = toNum(rm.ActualJPY, 0);
      const plannedJpy = toNum(rm.PlannedJPY, 0);
      const overrideJpy = toNum(overrides[rm.BookingKey], 0);
      const liveJpy = actualJpy > 0 ? actualJpy : plannedJpy;
      const effectiveJpy = overrideJpy > 0 ? overrideJpy : liveJpy;
      const shortStop = `Stop ${sid}`;
      const paxLabel = is3p ? '3p' : '2p';
      const shortRoom = String(rm.RoomType || '').split('(')[0].trim().slice(0, 28);
      const scarcity = getRoomScarcityProfile(rm.BookingKey, sid);
      return {
        bookingKey: rm.BookingKey,
        stopId: sid,
        rateKey: rm.RateKey || '',
        pax: paxLabel,
        is3p,
        hotelName: rm.HotelName || shortStop,
        city: rm.City || '',
        roomType: rm.RoomType || '',
        label: `${shortStop} · ${rm.HotelName ? rm.HotelName.replace(/^Hotel |^The Lake View Toya |^TOKYU STAY |^THE GATE HOTEL /i, '').split(' ')[0] : ''} ${paxLabel}${shortRoom ? ' (' + shortRoom + ')' : ''}`,
        status,
        isOpen,
        isBooked,
        isPaid,
        liveJpy,
        overrideJpy,
        jpy: effectiveJpy,
        scarcity,
      };
    });
    return rooms;
  }

  function evaluatePrepayPlan(rooms, plan, fxRate) {
    const fx = Math.max(50, toNum(fxRate, 124.25));
    const cfg = plan || buildDefaultPrepayPlan('scarcity_first');
    const mileVal = Math.max(0.5, toNum(cfg.mileValueCents, 1.5));
    const allRooms = Array.isArray(rooms) ? rooms : [];

    const activeRooms = cfg.includeUpcomingStops
      ? allRooms
      : allRooms.filter((r) => r.isOpen || r.isBooked || r.isPaid);
    const upcomingRooms = allRooms.filter((r) => !activeRooms.some((a) => a.bookingKey === r.bookingKey));

    const bucketMap = {};
    const ensureBucket = (monthId, cardId) => {
      const key = `${monthId}:${cardId}`;
      if (!bucketMap[key]) {
        const mMeta = PREPAY_MONTHS.find((m) => m.id === monthId) || { id: monthId, label: monthId, short: monthId };
        const pu = (cfg.preUsed && cfg.preUsed[key]) || { amountSgd: 0, note: '' };
        bucketMap[key] = {
          key,
          monthId: mMeta.id,
          monthLabel: mMeta.label,
          monthShort: mMeta.short,
          cardId,
          preUsedSgd: Math.max(0, round2(toNum(pu.amountSgd, 0))),
          preUsedNote: String(pu.note || '').trim(),
          rooms: [],
        };
      }
      return bucketMap[key];
    };

    // Always surface any pre-used cap buckets (e.g. Dec 2026 UOB Lady's plane tickets)
    Object.keys(cfg.preUsed || {}).forEach((k) => {
      const parts = k.split(':');
      if (parts.length === 2 && DEFAULT_PREPAY_CARDS[parts[1]]) {
        const pu = cfg.preUsed[k];
        if (pu && (toNum(pu.amountSgd, 0) > 0 || String(pu.note || '').trim())) {
          ensureBucket(parts[0], parts[1]);
        }
      }
    });

    activeRooms.forEach((rm) => {
      const assign = (cfg.assignments && cfg.assignments[rm.bookingKey]) || { month: '2027-01', card: 'uob_vs' };
      const b = ensureBucket(assign.month, assign.card);
      b.rooms.push(rm);
    });

    const buckets = Object.values(bucketMap)
      .sort((a, b) => {
        if (a.monthId !== b.monthId) return a.monthId.localeCompare(b.monthId);
        return PREPAY_CARD_ORDER.indexOf(a.cardId) - PREPAY_CARD_ORDER.indexOf(b.cardId);
      })
      .map((b) => {
        const txMidSgds = b.rooms.map((r) => round2((r.jpy || 0) / fx));
        const ev = computeCardBucketRewards(b.cardId, txMidSgds, {
          preUsedSgd: b.preUsedSgd,
          cardRules: cfg.cardRules,
          mileValueCents: mileVal,
        });
        const totalJpy = b.rooms.reduce((acc, r) => acc + (r.jpy || 0), 0);
        return Object.assign({}, b, {
          totalJpy,
          rewards: ev,
          allPaid: b.rooms.length > 0 && b.rooms.every((r) => r.isPaid),
        });
      });

    const totalJpy = activeRooms.reduce((acc, r) => acc + (r.jpy || 0), 0);
    const totalMidSgd = round2(totalJpy / fx);
    const totalBilledSgd = round2(buckets.reduce((acc, b) => acc + b.rewards.billedSgd, 0));
    const totalFcyFeeSgd = round2(buckets.reduce((acc, b) => acc + b.rewards.fcyFeeSgd, 0));
    const totalMiles = buckets.reduce((acc, b) => acc + b.rewards.totalMiles, 0);
    const totalRoundingLoss = buckets.reduce((acc, b) => acc + b.rewards.roundingLossMiles, 0);
    const totalOverflowSgd = round2(buckets.reduce((acc, b) => acc + b.rewards.overflowSgd, 0));
    const totalMilesValueSgd = round2(totalMiles * (mileVal / 100));
    const totalNetBenefitSgd = round2(totalMilesValueSgd - totalFcyFeeSgd);

    // Baseline 1: All active rooms on Trust Freedom (0% FCY, 1.3 mpd per-tx S$5 blocks)
    const allMidTxs = activeRooms.map((r) => round2((r.jpy || 0) / fx));
    const trustBaseline = computeCardBucketRewards('trust_freedom', allMidTxs, {
      cardRules: cfg.cardRules,
      mileValueCents: mileVal,
    });

    // Baseline 2: Pay all at property in Oct 2027 (fills Oct Lady's S$1K + Oct Visa Sig S$1.2K, overflow on Trust Freedom 1.3 mpd vs UOB 0.4 mpd)
    const octLadysCap = resolvePrepayCardRule('uob_ladys', cfg.cardRules).capSgd || 1000;
    const octVsCap = resolvePrepayCardRule('uob_vs', cfg.cardRules).capSgd || 1200;
    const uobFcyPct = resolvePrepayCardRule('uob_vs', cfg.cardRules).fcyPct;
    const octUobCapMid = (octLadysCap + octVsCap) / (1 + uobFcyPct / 100);
    const octUobUsedMid = Math.min(totalMidSgd, octUobCapMid);
    const octOverflowMid = Math.max(0, round2(totalMidSgd - octUobCapMid));
    const octUobBilled = round2(octUobUsedMid * (1 + uobFcyPct / 100));
    const octUobMiles = Math.round(Math.floor(octUobBilled / 5) * 20);
    const octUobFcy = round2(octUobBilled - octUobUsedMid);
    const octOverflowTrustMiles = Math.floor(Math.floor(octOverflowMid / 5) * 6.5);
    const octOverflowUobBilled = round2(octOverflowMid * (1 + uobFcyPct / 100));
    const octOverflowUobMiles = Math.round(Math.floor(octOverflowUobBilled / 5) * 2);
    const octWithTrustMiles = octUobMiles + octOverflowTrustMiles;
    const octWithTrustFcy = octUobFcy;
    const octWithTrustNetSgd = round2(octWithTrustMiles * (mileVal / 100) - octWithTrustFcy);
    const octAllUobMiles = octUobMiles + octOverflowUobMiles;
    const octAllUobFcy = round2(octUobFcy + (octOverflowUobBilled - octOverflowMid));
    const octAllUobNetSgd = round2(octAllUobMiles * (mileVal / 100) - octAllUobFcy);

    const deltaMilesVsTrust = totalMiles - trustBaseline.totalMiles;
    const deltaFcyVsTrust = round2(totalFcyFeeSgd - trustBaseline.fcyFeeSgd);
    const incrementalCpmVsTrust = deltaMilesVsTrust > 0 ? round2((deltaFcyVsTrust / deltaMilesVsTrust) * 100) : 0;
    const netAdvantageVsTrustSgd = round2(totalNetBenefitSgd - trustBaseline.netBenefitSgd);

    const warnings = [];
    const scarcityWarnings = [];
    buckets.forEach((b) => {
      if (b.rewards.status === 'UNDER_MIN') {
        warnings.push(`${b.monthShort} ${b.rewards.rule.shortLabel}: S$${Math.round(b.rewards.combinedPeriodSgd)} < S$${b.rewards.rule.minSpendSgd} min (drops to 0.4 mpd!)`);
      } else if (b.rewards.status === 'OVERFLOW') {
        warnings.push(`${b.monthShort} ${b.rewards.rule.shortLabel}: +S$${Math.round(b.rewards.overflowSgd)} cap overflow (move excess to Trust 0% or another month)`);
      } else if (b.rewards.tightMinBuffer) {
        warnings.push(`${b.monthShort} ${b.rewards.rule.shortLabel}: S$${Math.round(b.rewards.combinedPeriodSgd)} is tight vs S$${b.rewards.rule.minSpendSgd} min (watch FX dip)`);
      }
      // Scarcity Guardrail: flag any UNBOOKED EXTREME/CRITICAL room deferred past its opening month
      b.rooms.forEach((rm) => {
        if (rm.isBooked || rm.isPaid) return;
        const sc = rm.scarcity || getRoomScarcityProfile(rm.bookingKey, rm.stopId);
        const openMo = rm.isOpen ? '2026-12' : sc.openMonth;
        const maxMo = addPrepayMonths(openMo, sc.maxDeferMonths);
        const openMeta = PREPAY_MONTHS.find((m) => m.id === openMo) || { short: openMo };
        if ((sc.tier === 'EXTREME' || sc.tier === 'CRITICAL') && (b.monthId > openMo || b.cardId === 'pay_later')) {
          const msg = `SCARCITY RISK: ${rm.label} (${sc.reason}) is set to ${b.monthShort} instead of ${openMeta.short} - lock immediately on ${openMeta.short} (use Trust 0% if UOB cap is full)!`;
          scarcityWarnings.push(msg);
          warnings.unshift(msg);
        } else if (sc.tier === 'HIGH' && b.monthId > maxMo && b.cardId !== 'pay_later') {
          const maxMeta = PREPAY_MONTHS.find((m) => m.id === maxMo) || { short: maxMo };
          const msg = `SCARCITY RISK: ${rm.label} (${sc.reason}) is delayed to ${b.monthShort} (recommended by ${maxMeta.short}).`;
          scarcityWarnings.push(msg);
          warnings.push(msg);
        }
      });
    });

    const bookedCount = activeRooms.filter((r) => r.isBooked).length;
    const paidCount = activeRooms.filter((r) => r.isPaid).length;

    return {
      fx,
      mileValueCents: mileVal,
      activeRooms,
      upcomingRooms,
      buckets,
      warnings,
      scarcityWarnings,
      counts: {
        total: activeRooms.length,
        booked: bookedCount,
        paid: paidCount,
        unbooked: activeRooms.length - bookedCount,
      },
      totals: {
        totalJpy,
        totalMidSgd,
        totalBilledSgd,
        totalFcyFeeSgd,
        totalMiles,
        totalRoundingLoss,
        totalOverflowSgd,
        effMpd: totalBilledSgd > 0 ? round2(totalMiles / totalBilledSgd) : 0,
        costPerMileCents: totalMiles > 0 ? round2((totalFcyFeeSgd / totalMiles) * 100) : 0,
        totalMilesValueSgd,
        totalNetBenefitSgd,
        deltaMilesVsTrust,
        incrementalCpmVsTrust,
        netAdvantageVsTrustSgd,
      },
      baselines: {
        trustAll: trustBaseline,
        octWithTrust: {
          totalMiles: octWithTrustMiles,
          fcyFeeSgd: octWithTrustFcy,
          netBenefitSgd: octWithTrustNetSgd,
        },
        octAllUob: {
          totalMiles: octAllUobMiles,
          fcyFeeSgd: octAllUobFcy,
          netBenefitSgd: octAllUobNetSgd,
        },
      },
    };
  }

  function optimizePrepayAssignments(rooms, plan, fxRate) {
    const fx = Math.max(50, toNum(fxRate, 124.25));
    const cfg = JSON.parse(JSON.stringify(plan || buildDefaultPrepayPlan('scarcity_first')));
    const vsRule = resolvePrepayCardRule('uob_vs', cfg.cardRules);
    const ladysRule = resolvePrepayCardRule('uob_ladys', cfg.cardRules);
    const fcyMultVs = 1 + vsRule.fcyPct / 100;
    const fcyMultLadys = 1 + ladysRule.fcyPct / 100;

    const allRooms = Array.isArray(rooms) ? rooms : [];
    const activeRooms = cfg.includeUpcomingStops
      ? allRooms
      : allRooms.filter((r) => r.isOpen || r.isBooked || r.isPaid);

    const bucketUsed = {};
    const getUsed = (mId, cId) => {
      const k = `${mId}:${cId}`;
      if (bucketUsed[k] === undefined) {
        const pu = cfg.preUsed && cfg.preUsed[k];
        bucketUsed[k] = pu ? Math.max(0, round2(toNum(pu.amountSgd, 0))) : 0;
      }
      return bucketUsed[k];
    };
    const addUsed = (mId, cId, billed) => {
      const k = `${mId}:${cId}`;
      bucketUsed[k] = round2(getUsed(mId, cId) + billed);
    };

    // Keep PaidLocked rooms in their existing slot
    const toPlace = [];
    activeRooms.forEach((rm) => {
      if (rm.isPaid && cfg.assignments[rm.bookingKey]) {
        const a = cfg.assignments[rm.bookingKey];
        const rule = resolvePrepayCardRule(a.card, cfg.cardRules);
        addUsed(a.month, a.card, round2(((rm.jpy || 0) / fx) * (1 + rule.fcyPct / 100)));
      } else {
        const sc = rm.scarcity || getRoomScarcityProfile(rm.bookingKey, rm.stopId);
        const openMonth = (rm.isOpen || rm.isBooked) ? '2026-12' : sc.openMonth;
        const maxMonth = addPrepayMonths(openMonth, sc.maxDeferMonths);
        toPlace.push(Object.assign({}, rm, { _sc: sc, _openMonth: openMonth, _maxMonth: maxMonth }));
      }
    });

    const placed = new Set();
    const months = PREPAY_MONTHS.map((m) => m.id).filter((id) => id <= '2027-09');

    // STEP A: SCARCITY LOCK (EXTREME & CRITICAL rooms, maxDeferMonths === 0)
    // Lock strictly in their opening month: try clean UOB Visa Sig / Lady's fit in that SAME month first,
    // then immediately put any remaining/overflowing critical rooms on Trust Freedom 0% FX (NEVER defer a month!).
    months.forEach((mId) => {
      const crit = toPlace
        .filter((rm) => !placed.has(rm.bookingKey) && rm._sc.maxDeferMonths === 0 && rm._openMonth === mId)
        .sort((a, b) => (b._sc.riskScore || 0) - (a._sc.riskScore || 0));
      if (!crit.length) return;

      const vsRem = Math.max(0, round2(vsRule.capSgd - getUsed(mId, 'uob_vs')));
      const vsNeedMin = Math.max(0, round2(vsRule.minSpendSgd - getUsed(mId, 'uob_vs')));
      if (vsRem >= 100) {
        const cleanSingles = crit.filter((rm) => {
          const b = round2(((rm.jpy || 0) / fx) * fcyMultVs);
          return b >= vsNeedMin && b <= vsRem;
        });
        if (cleanSingles.length) {
          cleanSingles.sort((a, b) => (b.jpy - a.jpy) || ((b._sc.riskScore || 0) - (a._sc.riskScore || 0)));
          const pick = cleanSingles[0];
          cfg.assignments[pick.bookingKey] = { month: mId, card: 'uob_vs' };
          addUsed(mId, 'uob_vs', round2(((pick.jpy || 0) / fx) * fcyMultVs));
          placed.add(pick.bookingKey);
        } else {
          // Try pair of critical rooms in mId fitting cleanly in [vsNeedMin, vsRem]
          let bestPair = null;
          let bestSum = 0;
          for (let i = 0; i < crit.length; i++) {
            const bi = round2(((crit[i].jpy || 0) / fx) * fcyMultVs);
            if (bi > vsRem) continue;
            for (let j = i + 1; j < crit.length; j++) {
              const bj = round2(((crit[j].jpy || 0) / fx) * fcyMultVs);
              const s2 = round2(bi + bj);
              if (s2 >= vsNeedMin && s2 <= vsRem && s2 > bestSum) {
                bestSum = s2;
                bestPair = [crit[i], crit[j]];
              }
            }
          }
          if (bestPair) {
            bestPair.forEach((rm) => {
              cfg.assignments[rm.bookingKey] = { month: mId, card: 'uob_vs' };
              addUsed(mId, 'uob_vs', round2(((rm.jpy || 0) / fx) * fcyMultVs));
              placed.add(rm.bookingKey);
            });
          }
        }
      }

      // Remaining critical rooms in mId: try clean UOB Lady's <= cap in mId
      crit.filter((rm) => !placed.has(rm.bookingKey)).forEach((rm) => {
        const b = round2(((rm.jpy || 0) / fx) * fcyMultLadys);
        if (round2(getUsed(mId, 'uob_ladys') + b) <= ladysRule.capSgd) {
          cfg.assignments[rm.bookingKey] = { month: mId, card: 'uob_ladys' };
          addUsed(mId, 'uob_ladys', b);
          placed.add(rm.bookingKey);
        }
      });

      // Any critical room still unplaced in mId -> Trust Freedom 0% FX in mId immediately (zero delay, zero overflow!)
      crit.filter((rm) => !placed.has(rm.bookingKey)).forEach((rm) => {
        cfg.assignments[rm.bookingKey] = { month: mId, card: 'trust_freedom' };
        placed.add(rm.bookingKey);
      });
    });

    // STEP B: Pack HIGH / MODERATE / LOW rooms strictly within [openMonth .. maxMonth]
    // Prioritize rooms approaching their deadline first, filling UOB Visa Sig [min, cap] and UOB Lady's <= cap cleanly.
    months.forEach((mId) => {
      const elig = toPlace
        .filter((rm) => !placed.has(rm.bookingKey) && rm._openMonth <= mId && mId <= rm._maxMonth)
        .sort((a, b) => a._maxMonth.localeCompare(b._maxMonth) || ((b._sc.riskScore || 0) - (a._sc.riskScore || 0)));
      if (!elig.length) return;

      const vsRem = Math.max(0, round2(vsRule.capSgd - getUsed(mId, 'uob_vs')));
      const vsNeedMin = Math.max(0, round2(vsRule.minSpendSgd - getUsed(mId, 'uob_vs')));
      if (vsRem >= 100) {
        let bestCombo = null;
        let bestUrg = -1;
        let bestSum = 0;
        const consider = (combo) => {
          const s = round2(combo.reduce((acc, rm) => acc + round2(((rm.jpy || 0) / fx) * fcyMultVs), 0));
          if (s >= vsNeedMin && s <= vsRem) {
            const urg = combo.filter((rm) => rm._maxMonth === mId).length;
            if (urg > bestUrg || (urg === bestUrg && s > bestSum)) {
              bestUrg = urg;
              bestSum = s;
              bestCombo = combo;
            }
          }
        };
        for (let i = 0; i < elig.length; i++) {
          const bi = round2(((elig[i].jpy || 0) / fx) * fcyMultVs);
          if (bi > vsRem) continue;
          consider([elig[i]]);
          for (let j = i + 1; j < elig.length; j++) {
            const bj = round2(((elig[j].jpy || 0) / fx) * fcyMultVs);
            if (bi + bj > vsRem) continue;
            consider([elig[i], elig[j]]);
            for (let k = j + 1; k < elig.length; k++) {
              consider([elig[i], elig[j], elig[k]]);
            }
          }
        }
        if (bestCombo) {
          bestCombo.forEach((rm) => {
            cfg.assignments[rm.bookingKey] = { month: mId, card: 'uob_vs' };
            addUsed(mId, 'uob_vs', round2(((rm.jpy || 0) / fx) * fcyMultVs));
            placed.add(rm.bookingKey);
          });
        }
      }

      // Pack remaining eligible rooms cleanly into UOB Lady's <= cap
      elig.filter((rm) => !placed.has(rm.bookingKey)).forEach((rm) => {
        const b = round2(((rm.jpy || 0) / fx) * fcyMultLadys);
        if (round2(getUsed(mId, 'uob_ladys') + b) <= ladysRule.capSgd) {
          cfg.assignments[rm.bookingKey] = { month: mId, card: 'uob_ladys' };
          addUsed(mId, 'uob_ladys', b);
          placed.add(rm.bookingKey);
        }
      });

      // Any room hitting its maxMonth deadline still unplaced -> Trust Freedom 0% FX in mId (never breach deadline!)
      elig.filter((rm) => !placed.has(rm.bookingKey) && rm._maxMonth === mId).forEach((rm) => {
        cfg.assignments[rm.bookingKey] = { month: mId, card: 'trust_freedom' };
        placed.add(rm.bookingKey);
      });
    });

    // Safety fallback for any remaining unplaced rooms
    toPlace.filter((rm) => !placed.has(rm.bookingKey)).forEach((rm) => {
      cfg.assignments[rm.bookingKey] = { month: rm._openMonth || '2026-12', card: 'trust_freedom' };
      placed.add(rm.bookingKey);
    });

    cfg.presetKey = 'auto_fit';
    return cfg;
  }

  // =========================================================================
  // KISS FIXED MONTH-BY-MONTH BOOKING TIMELINE (1 Optimal Execution Plan)
  // =========================================================================
  const FIXED_BOOKING_TIMELINE = {
    decPrepay: {
      monthId: '2026-12',
      monthLabel: 'Dec 2026',
      cardId: 'uob_vs',
      cardLabel: 'UOB Visa Signature',
      capNote: 'S$1,000 - S$1,200 statement cap (Dec UOB Lady\'s is maxed on flights)',
      keys: ['S7_BROTHERS'],
    },
    decLockPayLater: {
      monthId: '2026-12',
      monthLabel: 'Dec 2026',
      priorityKeys: ['S6_PARENTS', 'S6_BROTHERS', 'S7_PARENTS'],
      standardKeys: ['S1_PARENTS', 'S1_BROTHERS', 'S5_BROTHERS', 'S5_PARENTS', 'S2_BROTHERS', 'S2_PARENTS'],
    },
    rebookMonths: [
      {
        monthId: '2027-01',
        monthLabel: 'Jan 2027',
        subtitle: 'Attempt rebook to Prepay ONLY if live website price <= your locked Dec rate (otherwise click Skip). Watch Jan 1 probe for Nonokaze early drop.',
        buckets: [
          { id: '2027-01:uob_ladys', cardId: 'uob_ladys', cardLabel: "UOB Lady's", capNote: 'S$1,000 calendar month cap', keys: ['S6_PARENTS'] },
          { id: '2027-01:uob_vs', cardId: 'uob_vs', cardLabel: 'UOB Visa Signature', capNote: 'S$1,000 - S$1,200 statement cap', keys: ['S6_BROTHERS', 'S1_PARENTS', 'S1_BROTHERS'] },
        ],
      },
      {
        monthId: '2027-02',
        monthLabel: 'Feb 2027',
        subtitle: 'UOB Visa Signature slot (Feb UOB Lady\'s is reserved for Stop 4 Nonokaze opening above). Rebook ONLY if live <= locked Dec rate.',
        buckets: [
          { id: '2027-02:uob_vs', cardId: 'uob_vs', cardLabel: 'UOB Visa Signature', capNote: 'S$1,000 - S$1,200 statement cap', keys: ['S2_BROTHERS', 'S5_BROTHERS'] },
        ],
      },
      {
        monthId: '2027-03',
        monthLabel: 'Mar 2027',
        subtitle: 'Attempt rebook to Prepay ONLY if live website price <= your locked Dec rate (otherwise click Skip).',
        buckets: [
          { id: '2027-03:uob_ladys', cardId: 'uob_ladys', cardLabel: "UOB Lady's", capNote: 'S$1,000 calendar month cap', keys: ['S5_PARENTS'] },
          { id: '2027-03:uob_vs', cardId: 'uob_vs', cardLabel: 'UOB Visa Signature', capNote: 'S$1,000 - S$1,200 statement cap', keys: ['S2_PARENTS'] },
        ],
      },
    ],
    windowOpenMonths: [
      {
        monthId: '2027-02',
        monthLabel: 'Feb 2027',
        title: 'Stop 4 Opens - Lake View Toya Nonokaze Resort',
        subtitle: 'Live probe cutoff is Aug 30, 2027 (~8 mo batch -> opens Feb 1 00:00 JST / Jan 31 23:00 SGT; watch Jan 1 probe for early seasonal drop). If prepaying at Jan 31 23:00 SGT, pay after 00:01 SGT Feb 1 (or lock Pay-at-Hotel first) so it posts in Feb UOB Lady\'s cap.',
        stopId: 4,
        buckets: [
          { id: '2027-02:uob_ladys', cardId: 'uob_ladys', cardLabel: "UOB Lady's", capNote: 'Prepay on Feb open (<= S$1,000 cap)', actionMode: 'prepay', keys: ['S4_BROTHERS'] },
          { id: '2027-02:trust_freedom', cardId: 'trust_freedom', cardLabel: 'Trust Freedom (0% FX)', capNote: 'Book Pay-at-Hotel on open (exceeds UOB cap; pay at check-in Oct \'27)', actionMode: 'pay_at_hotel', keys: ['S4_PARENTS'] },
        ],
      },
      {
        monthId: '2027-05',
        monthLabel: 'May 2027',
        title: 'Stop 3 Opens (Minute 1!) - Takinoya Bekkan Tamanoyu',
        subtitle: 'Live 489pro probe cutoff is May 31, 2027 (~5 mo batch -> opens May 1 00:00 JST / Apr 30 23:00 SGT). Only 3 en-suite rooms exist: lock Parents+Sister FIRST, then Brothers. Official + OTA backups shown.',
        stopId: 3,
        includeOtas: true,
        buckets: [
          { id: '2027-05:uob_vs', cardId: 'uob_vs', cardLabel: 'UOB Visa Signature', capNote: 'Prepay on Minute 1 (S$1,000 - S$1,200 cap)', actionMode: 'prepay', keys: ['S3_PARENTS'] },
          { id: '2027-05:uob_ladys', cardId: 'uob_ladys', cardLabel: "UOB Lady's", capNote: 'Prepay on Minute 1 (<= S$1,000 cap)', actionMode: 'prepay', keys: ['S3_BROTHERS'] },
        ],
      },
    ],
    octPayAtHotelBaseKeys: ['S7_PARENTS', 'S4_PARENTS'],
  };

  function evaluateFixedTimeline(hotelBookings, bookingWindows, plan, fxRate) {
    const fx = Math.max(50, toNum(fxRate, 124.25));
    const cfg = plan || buildDefaultPrepayPlan('scarcity_first');
    const mileVal = Math.max(0.5, toNum(cfg.mileValueCents, 1.5));
    const skippedMap = (cfg && cfg.skippedRebookKeys) || {};
    const overrides = (cfg && cfg.roomJpyOverrides) || {};
    const bookings = Array.isArray(hotelBookings) && hotelBookings.length ? hotelBookings : DEFAULT_HOTEL_BOOKINGS;

    const roomMap = {};
    bookings.forEach((raw) => {
      const bk = raw.BookingKey;
      const sid = Number(raw.StopID || 0);
      const is3p = String(raw.RatePax || '').toLowerCase() === '3p' || String(raw.RoomGroup || '').toLowerCase().includes('parent');
      const status = String(raw.Status || 'Waiting');
      const isLocked = ['BookedFreeCancel', 'Rechecked', 'PaidLocked'].includes(status);
      const isPaid = status === 'PaidLocked';
      const actualJpy = toNum(raw.ActualJPY, 0);
      const plannedJpy = toNum(raw.PlannedJPY, 0);
      const simJpy = toNum(overrides[bk], 0);

      // Latest live scraped website price for this exact room option (used to compare vs your locked price in Jan-Mar)
      let liveWebsiteJpy = plannedJpy;
      const opts = Array.isArray(raw.AvailableRoomOptions) ? raw.AvailableRoomOptions : [];
      if (opts.length > 0 && raw.RoomType) {
        const matchedOpt = opts.find((o) => String(o.name || '').trim() === String(raw.RoomType || '').trim());
        if (matchedOpt && toNum(matchedOpt.total_jpy, 0) > 0) {
          liveWebsiteJpy = toNum(matchedOpt.total_jpy, 0);
        } else if (toNum(raw.CatalogBenchmarkJPY, 0) > 0) {
          liveWebsiteJpy = toNum(raw.CatalogBenchmarkJPY, 0);
        }
      } else if (toNum(raw.CatalogBenchmarkJPY, 0) > 0) {
        liveWebsiteJpy = toNum(raw.CatalogBenchmarkJPY, 0);
      }

      const displayJpy = actualJpy > 0 ? actualJpy : (simJpy > 0 ? simJpy : plannedJpy);
      const isSkippedRebook = Boolean(skippedMap[bk]) && !isPaid;
      const liveDeltaVsLocked = (actualJpy > 0 && liveWebsiteJpy > 0) ? (liveWebsiteJpy - actualJpy) : null;

      roomMap[bk] = {
        bookingKey: bk,
        stopId: sid,
        pax: is3p ? '3p' : '2p',
        is3p,
        raw,
        status,
        isLocked,
        isPaid,
        isSkippedRebook,
        actualJpy,
        plannedJpy,
        simJpy,
        liveWebsiteJpy,
        jpy: displayJpy,
        liveDeltaVsLocked,
      };
    });

    const evalCardGroup = (cardId, keys, includeSkipped) => {
      const items = keys.map((k) => roomMap[k]).filter(Boolean);
      const activeItems = includeSkipped ? items : items.filter((rm) => !rm.isSkippedRebook);
      const txMidSgds = activeItems.map((rm) => round2((rm.jpy || 0) / fx));
      const rewards = computeCardBucketRewards(cardId, txMidSgds, {
        cardRules: cfg.cardRules,
        mileValueCents: mileVal,
      });
      return { items, activeItems, rewards };
    };

    const decPrepayEval = evalCardGroup(FIXED_BOOKING_TIMELINE.decPrepay.cardId, FIXED_BOOKING_TIMELINE.decPrepay.keys, true);
    const decPriorityItems = FIXED_BOOKING_TIMELINE.decLockPayLater.priorityKeys.map((k) => roomMap[k]).filter(Boolean);
    const decStandardItems = FIXED_BOOKING_TIMELINE.decLockPayLater.standardKeys.map((k) => roomMap[k]).filter(Boolean);
    const allDecLockItems = decPriorityItems.concat(decStandardItems);

    const rebookMonths = FIXED_BOOKING_TIMELINE.rebookMonths.map((mo) => {
      const buckets = mo.buckets.map((b) => {
        const res = evalCardGroup(b.cardId, b.keys, false);
        const skippedInBucket = res.items.filter((rm) => rm.isSkippedRebook).length;
        const allDone = res.items.length > 0 && res.items.every((rm) => rm.isPaid || rm.isSkippedRebook);
        let warning = '';
        if (res.activeItems.length > 0 && res.rewards.status === 'UNDER_MIN') {
          warning = `${mo.monthLabel} ${b.cardLabel} is S$${Math.round(res.rewards.billedSgd)} (under S$${res.rewards.rule.minSpendSgd} min - drops to 0.4 mpd). Click Skip on the remaining room(s) here to keep Pay-at-Hotel on Trust 0% FX instead.`;
        } else if (res.activeItems.length > 0 && res.rewards.status === 'OVERFLOW') {
          warning = `${mo.monthLabel} ${b.cardLabel} exceeds cap by +S$${Math.round(res.rewards.overflowSgd)}.`;
        }
        return Object.assign({}, b, res, { skippedInBucket, allDone, warning });
      });
      return Object.assign({}, mo, {
        buckets,
        allDone: buckets.every((b) => b.allDone),
      });
    });

    const windowOpenMonths = FIXED_BOOKING_TIMELINE.windowOpenMonths.map((mo) => {
      const buckets = mo.buckets.map((b) => {
        const res = evalCardGroup(b.cardId, b.keys, true);
        const allDone = res.items.length > 0 && res.items.every((rm) => (b.actionMode === 'prepay' ? rm.isPaid : rm.isLocked));
        return Object.assign({}, b, res, { allDone });
      });
      return Object.assign({}, mo, {
        buckets,
        allDone: buckets.every((b) => b.allDone),
      });
    });

    // Oct 2027 Pay-at-Hotel (Trust Freedom 0% FX): base uncapped rooms + any skipped rebooks from Jan-Mar
    const octKeys = FIXED_BOOKING_TIMELINE.octPayAtHotelBaseKeys.slice();
    rebookMonths.forEach((mo) => {
      mo.buckets.forEach((b) => {
        b.items.forEach((rm) => {
          if (rm.isSkippedRebook && !octKeys.includes(rm.bookingKey)) {
            octKeys.push(rm.bookingKey);
          }
        });
      });
    });
    const octTrustEval = evalCardGroup('trust_freedom', octKeys, true);

    // Aggregate totals across all 14 rooms (avoid double-counting S4_PARENTS which appears in Apr window + Oct check-in)
    const countedBuckets = [decPrepayEval.rewards, octTrustEval.rewards];
    rebookMonths.forEach((mo) => mo.buckets.forEach((b) => {
      if (b.activeItems.length > 0) countedBuckets.push(b.rewards);
    }));
    windowOpenMonths.forEach((mo) => mo.buckets.forEach((b) => {
      if (b.cardId !== 'trust_freedom') countedBuckets.push(b.rewards);
    }));

    const totalMiles = countedBuckets.reduce((acc, r) => acc + r.totalMiles, 0);
    const totalFcyFeeSgd = round2(countedBuckets.reduce((acc, r) => acc + r.fcyFeeSgd, 0));
    const totalNetBenefitSgd = round2(totalMiles * (mileVal / 100) - totalFcyFeeSgd);

    const allRoomsList = Object.values(roomMap);
    const lockedCount = allRoomsList.filter((r) => r.isLocked).length;
    const paidCount = allRoomsList.filter((r) => r.isPaid).length;
    const decLockedCount = allDecLockItems.filter((r) => r.isLocked).length;
    const decPrepaidCount = decPrepayEval.items.filter((r) => r.isPaid).length;

    return {
      fx,
      mileValueCents: mileVal,
      roomMap,
      decPrepay: Object.assign({}, FIXED_BOOKING_TIMELINE.decPrepay, decPrepayEval),
      decPriorityItems,
      decStandardItems,
      rebookMonths,
      windowOpenMonths,
      octTrust: Object.assign({ monthId: '2027-10', monthLabel: 'Oct 2027', cardId: 'trust_freedom', cardLabel: 'Trust Freedom (0% FX · 1.3 mpd · Uncapped)' }, octTrustEval),
      counts: {
        total: allRoomsList.length,
        locked: lockedCount,
        paid: paidCount,
        decLockTotal: allDecLockItems.length,
        decLocked: decLockedCount,
        decPrepayTotal: decPrepayEval.items.length,
        decPrepaid: decPrepaidCount,
      },
      totals: {
        totalMiles,
        totalFcyFeeSgd,
        totalNetBenefitSgd,
      },
    };
  }

  const API = {
    DEFAULT_SPREADSHEET_ID,
    DEFAULT_CONFIRMATIONS_FOLDER_ID,
    DEFAULT_SETTINGS,
    DEFAULT_PAYMENT_MODES,
    STOP7_PRESETS,
    DEFAULT_HOTEL_BOOKINGS,
    DEFAULT_FLIGHTS_TRANSPORT,
    CAR_RENTAL_PROVIDERS,
    DEFAULT_ITINERARY,
    DEFAULT_CHECKLIST,
    DEFAULT_STARTER_ATTRACTIONS,
    POT_BOUNDARY_RULE_TEXT,
    DEFAULT_SHARED_POT_CONFIG,
    NOTE_TAGS,
    PREPAY_MONTHS,
    PREPAY_CARD_ORDER,
    DEFAULT_PREPAY_CARDS,
    ROOM_SCARCITY_PROFILES,
    getRoomScarcityProfile,
    FIXED_BOOKING_TIMELINE,
    evaluateFixedTimeline,
    resolvePrepayCardRule,
    computeCardBucketRewards,
    buildDefaultPrepayPlan,
    parsePrepayPlanConfig,
    buildNormalizedPlannerRooms,
    evaluatePrepayPlan,
    optimizePrepayAssignments,
    round2,
    toNum,
    computePlannedHotels,
    slugifyAttractionName,
    normalizeAttractionItem,
    extractWanderlogSights,
    syncWanderlogAttractions,
    parseSharedPotConfig,
    getExpenseAllocationType,
    computeTripDayProgress,
    evaluateSharedPot,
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
    fetchCarRentalWindowsJson,
    fetchFlightWindowsJson,
    fetchPriceHistoryJson,
    computePriceSeriesStats,
    getHotelRoomHistory,
    getHotelAllRoomSeries,
    getCarVariantHistory,
    fetchParentsSnapshotJson,
    fetchTripCatalogJson,
    applyStop7PresetToHotels,
    normalizeProbeChannel,
    getStopProbeData,
    parseRoomOverrides,
    applyLiveOfficialPricesToUnbooked,
    hydrateHotelsFromRatesSSOT,
    parseCarRentalPick,
    getCarProviderVariants,
    applyCarRentalSelectionToState,
    parseFlightSelection,
    getFlightLegOptions,
    computeFlightSelectionPricing,
    applyFlightSelectionToState,
    buildUpcomingWindowsSummary,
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
    isSafeHttpUrl,
    extractUrlAndText,
    detectNoteSource,
    formatSheetTimestamp,
    normalizeNoteRow,
    toNotesSheetRow,
    parseSavedNotes,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  } else {
    root.TripDashboardCore = API;
  }
})(typeof window !== 'undefined' ? window : globalThis);
