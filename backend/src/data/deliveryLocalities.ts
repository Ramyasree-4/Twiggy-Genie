// City-level delivery areas for the simulated dataset. Add aliases only after
// verifying their city. Unknown or ambiguous addresses require an update.
export const DELIVERY_LOCALITIES: Record<string, readonly string[]> = {
  Hyderabad: [
    'Boduppal', 'Madhapur', 'Hitech City', 'Hi Tech City', 'HITEC City',
    'Banjara Hills', 'Jubilee Hills', 'Gachibowli', 'Kondapur',
    'Kukatpally', 'Kompally', 'Manikonda', 'Uppal', 'Dilsukhnagar',
    'Ameerpet', 'Begumpet', 'Kothapet', 'Miyapur',
  ],
  Bengaluru: [
    'Indiranagar', 'Koramangala', 'Whitefield', 'Jayanagar', 'HSR Layout',
    'Bellandur', 'Malleshwaram', 'Electronic City', 'Marathahalli',
  ],
  Mumbai: [
    'Andheri', 'Bandra', 'Powai', 'Borivali', 'Dadar', 'Colaba',
    'Goregaon', 'Malad', 'Worli', 'Lower Parel',
  ],
  Delhi: [
    'Connaught Place', 'Karol Bagh', 'Dwarka', 'Saket', 'Rohini',
    'Lajpat Nagar', 'Hauz Khas', 'Janakpuri',
  ],
  Chennai: [
    'T Nagar', 'Adyar', 'Anna Nagar', 'Velachery', 'Mylapore',
    'Tambaram', 'Guindy', 'Nungambakkam',
  ],
  Pune: [
    'Kothrud', 'Hinjewadi', 'Viman Nagar', 'Koregaon Park', 'Baner',
    'Aundh', 'Hadapsar', 'Wakad',
  ],
};

export const DELIVERY_CITY_STATES: Record<string, string> = {
  Hyderabad: 'Telangana', Bengaluru: 'Karnataka', Mumbai: 'Maharashtra',
  Delhi: 'Delhi', Chennai: 'Tamil Nadu', Pune: 'Maharashtra',
};

// Verified postal mappings. Extend from the India Post directory as coverage grows.
export const LOCALITY_PIN_CODES: Record<string, readonly string[]> = {
  // https://www.indiapost.gov.in/sites/PostalCircles/Telangana/Lists/PostOffices/TL_Pincode_12Nov2020.pdf
  Boduppal: ['500092'],
  Indiranagar: ['560038'],
  Andheri: ['400053'],
  Saket: ['110017'],
  Adyar: ['600020'],
  Kothrud: ['411038'],
};

// Known nearby places outside the supported city delivery areas.
export const OUTSIDE_DELIVERY_AREAS = [
  'Warangal', 'Vijayawada', 'Visakhapatnam', 'Navi Mumbai', 'Thane',
  'Noida', 'Greater Noida', 'Ghaziabad', 'Gurugram', 'Gurgaon',
  'Mysuru', 'Mysore', 'Nashik', 'Nagpur',
] as const;
