/**
 * Hokkaido + Tokyo 2027 - Trip Master Dashboard Core Engine
 * Pure data, Wanderlog parser & Google My Maps KML generator, Parents privacy
 * sanitizer, Live FX & SSOT loaders, 3-card prepay math engine, and standalone
 * Google Apps Script + Drive attachment client.
 *
 * Works both in browser (window.TripDashboardCore) and in Node.js (module.exports) for unit testing.
 */
(function (root) {
  'use strict';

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
    prepayPlanJSON: '',
    stop7ActiveCode: '7A', // '7A' (Gracery Ginza) | '7C' (Sotetsu Fresa Connecting)
    apiUrl: DEFAULT_API_URL,
    wanderlogShareUrl: '',
  };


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
  // PURE CANONICAL BUDGET, PAYMENT-MODE & DUAL-LEDGER ENGINE
  // =========================================================================
  function round2(n) {
    return Math.round((Number(n) || 0) * 100) / 100;
  }

  function toNum(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : (fallback || 0);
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
      hotelBookings,
      flightsTransport,
      itinerary: JSON.parse(JSON.stringify(DEFAULT_ITINERARY)),
      expenses: [],
      settlements: [],
      fxLockins: [],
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
          hotelBookings: st.hotelBookings,
          flightsTransport: st.flightsTransport,
          itinerary: st.itinerary,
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
      if (liveFxActive && currentLiveFxRate) {
        state.settings.fxRate = currentLiveFxRate;
      }
    }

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

  function formatSgd(n) {
    const v = round2(n);
    const sign = v < 0 ? '−' : '';
    return `${sign}S$${Math.abs(v).toLocaleString('en-SG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function formatJpy(n) {
    const v = Math.round(toNum(n, 0));
    return `¥${v.toLocaleString('en-US')}`;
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

  const API = {
    DEFAULT_SETTINGS,
    STOP7_PRESETS,
    DEFAULT_HOTEL_BOOKINGS,
    DEFAULT_FLIGHTS_TRANSPORT,
    CAR_RENTAL_PROVIDERS,
    DEFAULT_ITINERARY,
    PREPAY_MONTHS,
    PREPAY_CARD_ORDER,
    DEFAULT_PREPAY_CARDS,
    ROOM_SCARCITY_PROFILES,
    getRoomScarcityProfile,
    resolvePrepayCardRule,
    computeCardBucketRewards,
    buildDefaultPrepayPlan,
    parsePrepayPlanConfig,
    evaluatePrepayPlan,
    optimizePrepayAssignments,
    round2,
    toNum,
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
    fetchPriceHistoryJson,
    getHotelRoomHistory,
    getCarVariantHistory,
    fetchParentsSnapshotJson,
    fetchTripCatalogJson,
    applyStop7PresetToHotels,
    normalizeProbeChannel,
    getStopProbeData,
    parseRoomOverrides,
    applyLiveOfficialPricesToUnbooked,
    parseCarRentalPick,
    getCarProviderVariants,
    applyCarRentalSelectionToState,
    mergeCatalogWithCloud,
    mergeParentsCatalogAndCloud,
    apiGet,
    apiPost,
    fileToBase64,
    formatSgd,
    formatJpy,
    escHtml,
    daysUntil,
    isSafeHttpUrl,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  } else {
    root.TripDashboardCore = API;
  }
})(typeof window !== 'undefined' ? window : globalThis);
