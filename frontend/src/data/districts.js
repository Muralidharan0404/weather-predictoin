// Master list of all 38 districts of Tamil Nadu.
// `lat` / `lng` are approximate district-headquarters coordinates used for the
// map projection and for the deterministic demo weather engine.

export const REGIONS = ['North', 'West', 'Central', 'Delta', 'South']

export const DISTRICTS = [
  { name: 'Ariyalur', lat: 11.1401, lng: 79.0786, region: 'Central' },
  { name: 'Chengalpattu', lat: 12.6819, lng: 79.9888, region: 'North' },
  { name: 'Chennai', lat: 13.0827, lng: 80.2707, region: 'North' },
  { name: 'Coimbatore', lat: 11.0168, lng: 76.9558, region: 'West' },
  { name: 'Cuddalore', lat: 11.748, lng: 79.7714, region: 'North' },
  { name: 'Dharmapuri', lat: 12.1211, lng: 78.158, region: 'West' },
  { name: 'Dindigul', lat: 10.3624, lng: 77.9695, region: 'Central' },
  { name: 'Erode', lat: 11.341, lng: 77.7172, region: 'West' },
  { name: 'Kallakurichi', lat: 11.7385, lng: 78.96, region: 'North' },
  { name: 'Kanchipuram', lat: 12.8342, lng: 79.7036, region: 'North' },
  { name: 'Kanyakumari', lat: 8.0883, lng: 77.5385, region: 'South' },
  { name: 'Karur', lat: 10.9601, lng: 78.0766, region: 'Central' },
  { name: 'Krishnagiri', lat: 12.5186, lng: 78.2137, region: 'West' },
  { name: 'Madurai', lat: 9.9252, lng: 78.1198, region: 'South' },
  { name: 'Mayiladuthurai', lat: 11.1034, lng: 79.655, region: 'Delta' },
  { name: 'Nagapattinam', lat: 10.7655, lng: 79.844, region: 'Delta' },
  { name: 'Namakkal', lat: 11.2189, lng: 78.1677, region: 'West' },
  { name: 'Nilgiris', lat: 11.4916, lng: 76.7337, region: 'West' },
  { name: 'Perambalur', lat: 11.2342, lng: 78.88, region: 'Central' },
  { name: 'Pudukkottai', lat: 10.3833, lng: 78.8001, region: 'Central' },
  { name: 'Ramanathapuram', lat: 9.3639, lng: 78.8395, region: 'South' },
  { name: 'Ranipet', lat: 12.9249, lng: 79.33, region: 'North' },
  { name: 'Salem', lat: 11.6643, lng: 78.146, region: 'West' },
  { name: 'Sivaganga', lat: 9.8433, lng: 78.4809, region: 'South' },
  { name: 'Tenkasi', lat: 8.9594, lng: 77.3152, region: 'South' },
  { name: 'Thanjavur', lat: 10.787, lng: 79.1378, region: 'Delta' },
  { name: 'Theni', lat: 10.0104, lng: 77.4768, region: 'South' },
  { name: 'Thoothukudi', lat: 8.7642, lng: 78.1348, region: 'South' },
  { name: 'Tiruchirappalli', lat: 10.7905, lng: 78.7047, region: 'Central' },
  { name: 'Tirunelveli', lat: 8.7139, lng: 77.7567, region: 'South' },
  { name: 'Tirupathur', lat: 12.4954, lng: 78.5678, region: 'North' },
  { name: 'Tiruppur', lat: 11.1085, lng: 77.3411, region: 'West' },
  { name: 'Tiruvallur', lat: 13.1231, lng: 79.911, region: 'North' },
  { name: 'Tiruvannamalai', lat: 12.2253, lng: 79.0747, region: 'North' },
  { name: 'Tiruvarur', lat: 10.7725, lng: 79.6368, region: 'Delta' },
  { name: 'Vellore', lat: 12.9165, lng: 79.1325, region: 'North' },
  { name: 'Viluppuram', lat: 11.9401, lng: 79.4861, region: 'North' },
  { name: 'Virudhunagar', lat: 9.568, lng: 77.9624, region: 'South' },
]

export const DISTRICT_NAMES = DISTRICTS.map((d) => d.name)

const DISTRICT_BY_NAME = DISTRICTS.reduce((acc, d) => {
  acc[d.name] = d
  return acc
}, {})

export function getDistrict(name) {
  return DISTRICT_BY_NAME[name] || DISTRICT_BY_NAME.Chennai
}

export function isDistrict(name) {
  return Boolean(DISTRICT_BY_NAME[name])
}

export function searchDistricts(query) {
  const q = query.trim().toLowerCase()
  if (!q) return DISTRICTS
  return DISTRICTS.filter(
    (d) => d.name.toLowerCase().includes(q) || d.region.toLowerCase().includes(q),
  )
}

export function districtsByRegion(region) {
  return DISTRICTS.filter((d) => d.region === region)
}

export function formatDistrictLabel(name) {
  return name === 'Nilgiris' ? 'The Nilgiris' : name
}

// Bounding box of Tamil Nadu used to project lat/lng onto the SVG map.
export const TN_BOUNDS = {
  minLng: 76.35,
  maxLng: 80.5,
  minLat: 7.85,
  maxLat: 13.75,
}

// Simplified state outline (lng, lat pairs, clockwise). Used only for the
// decorative map backdrop, not for geographic precision.
export const TN_OUTLINE = [
  [12.9, 77.0], [13.05, 77.9], [13.6, 78.45], [13.35, 79.4], [13.2, 80.25],
  [12.6, 80.05], [11.85, 79.95], [11.5, 79.85], [11.0, 79.82], [10.5, 79.95],
  [10.05, 79.95], [9.6, 79.1], [9.2, 78.55], [8.8, 78.2], [8.45, 78.0],
  [8.05, 77.55], [8.3, 77.15], [8.75, 77.0], [9.3, 77.0], [9.5, 76.75],
  [10.0, 76.9], [10.5, 76.75], [11.0, 76.85], [11.5, 77.15], [12.0, 77.3],
  [12.5, 77.45], [12.9, 77.0],
]

export function projectToMap(lat, lng, width = 560, height = 720, pad = 24) {
  const innerW = width - pad * 2
  const innerH = height - pad * 2
  const x = pad + ((lng - TN_BOUNDS.minLng) / (TN_BOUNDS.maxLng - TN_BOUNDS.minLng)) * innerW
  const y = pad + ((TN_BOUNDS.maxLat - lat) / (TN_BOUNDS.maxLat - TN_BOUNDS.minLat)) * innerH
  return { x, y }
}
