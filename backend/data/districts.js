// Master list of all 38 districts of Tamil Nadu (backend copy).
// Coordinates are approximate district-headquarters locations.

const REGIONS = ['North', 'West', 'Central', 'Delta', 'South']

const DISTRICTS = [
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

const BY_NAME = Object.fromEntries(DISTRICTS.map((d) => [d.name, d]))

const findDistrict = (name) =>
  BY_NAME[name] ||
  DISTRICTS.find((d) => d.name.toLowerCase() === String(name || '').toLowerCase())

module.exports = { REGIONS, DISTRICTS, findDistrict }
