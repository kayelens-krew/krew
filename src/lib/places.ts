/**
 * Philippine place names used for input suggestions and the message parser.
 * Reference data only — matching never computes distances from it.
 */
export const PROVINCES = [
  "Abra", "Agusan del Norte", "Agusan del Sur", "Aklan", "Albay", "Antique", "Apayao", "Aurora", "Basilan", "Bataan",
  "Batanes", "Batangas", "Benguet", "Biliran", "Bohol", "Bukidnon", "Bulacan", "Cagayan", "Camarines Norte",
  "Camarines Sur", "Camiguin", "Capiz", "Catanduanes", "Cavite", "Cebu", "Cotabato", "Davao de Oro", "Davao del Norte",
  "Davao del Sur", "Davao Occidental", "Davao Oriental", "Dinagat Islands", "Eastern Samar", "Guimaras", "Ifugao",
  "Ilocos Norte", "Ilocos Sur", "Iloilo", "Isabela", "Kalinga", "La Union", "Laguna", "Lanao del Norte", "Lanao del Sur",
  "Leyte", "Maguindanao del Norte", "Maguindanao del Sur", "Marinduque", "Masbate", "Metro Manila", "Misamis Occidental",
  "Misamis Oriental", "Mountain Province", "Negros Occidental", "Negros Oriental", "Northern Samar", "Nueva Ecija",
  "Nueva Vizcaya", "Occidental Mindoro", "Oriental Mindoro", "Palawan", "Pampanga", "Pangasinan", "Quezon", "Quirino",
  "Rizal", "Romblon", "Samar", "Sarangani", "Siquijor", "Sorsogon", "South Cotabato", "Southern Leyte", "Sultan Kudarat",
  "Sulu", "Surigao del Norte", "Surigao del Sur", "Tarlac", "Tawi-Tawi", "Zambales", "Zamboanga del Norte",
  "Zamboanga del Sur", "Zamboanga Sibugay",
];

/** City/municipality → province, focused on Metro Manila, Central Luzon and large cities. */
export const CITY_PROVINCE: Record<string, string> = {
  // Metro Manila
  "Caloocan": "Metro Manila", "Las Piñas": "Metro Manila", "Makati": "Metro Manila", "Malabon": "Metro Manila",
  "Mandaluyong": "Metro Manila", "Manila": "Metro Manila", "Marikina": "Metro Manila", "Muntinlupa": "Metro Manila",
  "Navotas": "Metro Manila", "Parañaque": "Metro Manila", "Pasay": "Metro Manila", "Pasig": "Metro Manila",
  "Pateros": "Metro Manila", "Quezon City": "Metro Manila", "San Juan": "Metro Manila", "Taguig": "Metro Manila",
  "Valenzuela": "Metro Manila",
  // Tarlac
  "Tarlac City": "Tarlac", "Anao": "Tarlac", "Bamban": "Tarlac", "Camiling": "Tarlac", "Capas": "Tarlac",
  "Concepcion": "Tarlac", "Gerona": "Tarlac", "La Paz": "Tarlac", "Mayantoc": "Tarlac", "Moncada": "Tarlac",
  "Paniqui": "Tarlac", "Pura": "Tarlac", "Ramos": "Tarlac", "San Clemente": "Tarlac", "San Jose": "Tarlac",
  "San Manuel": "Tarlac", "Santa Ignacia": "Tarlac", "Victoria": "Tarlac",
  // Pampanga
  "Angeles": "Pampanga", "San Fernando": "Pampanga", "Mabalacat": "Pampanga", "Apalit": "Pampanga", "Arayat": "Pampanga",
  "Bacolor": "Pampanga", "Candaba": "Pampanga", "Floridablanca": "Pampanga", "Guagua": "Pampanga", "Lubao": "Pampanga",
  "Macabebe": "Pampanga", "Magalang": "Pampanga", "Masantol": "Pampanga", "Mexico": "Pampanga", "Minalin": "Pampanga",
  "Porac": "Pampanga", "San Luis": "Pampanga", "San Simon": "Pampanga", "Santa Ana": "Pampanga", "Santa Rita": "Pampanga",
  "Santo Tomas": "Pampanga", "Sasmuan": "Pampanga", "Clark": "Pampanga",
  // Nueva Ecija
  "Cabanatuan": "Nueva Ecija", "Gapan": "Nueva Ecija", "Palayan": "Nueva Ecija", "San Jose City": "Nueva Ecija",
  "Muñoz": "Nueva Ecija", "Talavera": "Nueva Ecija", "Guimba": "Nueva Ecija",
  // Bulacan
  "Malolos": "Bulacan", "Meycauayan": "Bulacan", "San Jose del Monte": "Bulacan", "Baliwag": "Bulacan",
  "Marilao": "Bulacan", "Bocaue": "Bulacan", "Plaridel": "Bulacan", "Santa Maria": "Bulacan", "Guiguinto": "Bulacan",
  // Bataan, Zambales, Aurora, Pangasinan
  "Balanga": "Bataan", "Mariveles": "Bataan", "Dinalupihan": "Bataan", "Olongapo": "Zambales", "Subic": "Zambales",
  "Iba": "Zambales", "Baler": "Aurora", "Dagupan": "Pangasinan", "San Carlos": "Pangasinan", "Urdaneta": "Pangasinan",
  "Alaminos": "Pangasinan", "Lingayen": "Pangasinan", "San Fabian": "Pangasinan",
  // CALABARZON and other large cities
  "Antipolo": "Rizal", "Cainta": "Rizal", "Taytay": "Rizal", "Binangonan": "Rizal", "Rodriguez": "Rizal",
  "Bacoor": "Cavite", "Dasmariñas": "Cavite", "Imus": "Cavite", "General Trias": "Cavite", "Tagaytay": "Cavite",
  "Calamba": "Laguna", "Santa Rosa": "Laguna", "Biñan": "Laguna", "San Pedro": "Laguna", "Cabuyao": "Laguna",
  "Batangas City": "Batangas", "Lipa": "Batangas", "Tanauan": "Batangas", "Lucena": "Quezon",
  "Baguio": "Benguet", "Cebu City": "Cebu", "Mandaue": "Cebu", "Lapu-Lapu": "Cebu", "Davao City": "Davao del Sur",
  "Iloilo City": "Iloilo", "Bacolod": "Negros Occidental", "Cagayan de Oro": "Misamis Oriental",
  "General Santos": "South Cotabato", "Zamboanga City": "Zamboanga del Sur",
};

export const CITIES = Object.keys(CITY_PROVINCE).sort((a, b) => a.localeCompare(b));

export function citiesForProvince(province: string): string[] {
  return CITIES.filter((city) => CITY_PROVINCE[city] === province);
}
