import { prisma } from '../src/config/prisma-client.config';

const provinces = [
  {
    id: 36,
    name: 'Banten',
  },
  {
    id: 31,
    name: 'DKI Jakarta',
  },
];

const cities = [
  {
    id: 3603,
    provinceId: 36,
    name: 'Kabupaten Tangerang',
    type: 'Kabupaten',
  },
  {
    id: 3671,
    provinceId: 36,
    name: 'Kota Tangerang',
    type: 'Kota',
  },
  {
    id: 3674,
    provinceId: 36,
    name: 'Kota Tangerang Selatan',
    type: 'Kota',
  },
  {
    id: 3174,
    provinceId: 31,
    name: 'Kota Jakarta Selatan',
    type: 'Kota',
  },
];

const stores = [
  {
    id: '10000000-0000-4000-8000-000000000001',
    name: 'Nuvora FreshHub BSD',
    addressLine: 'BSD City, Tangerang Selatan',
    cityId: 3674,
    latitude: -6.3025,
    longitude: 106.6525,
    maxDistanceKm: 10,
    isMain: true,
    isActive: true,
  },
  {
    id: '10000000-0000-4000-8000-000000000002',
    name: 'Nuvora FreshHub Gading Serpong',
    addressLine: 'Gading Serpong, Kabupaten Tangerang',
    cityId: 3603,
    latitude: -6.2447,
    longitude: 106.6289,
    maxDistanceKm: 10,
    isMain: false,
    isActive: true,
  },
  {
    id: '10000000-0000-4000-8000-000000000003',
    name: 'Nuvora FreshHub Alam Sutera',
    addressLine: 'Alam Sutera, Kota Tangerang',
    cityId: 3671,
    latitude: -6.2256,
    longitude: 106.6577,
    maxDistanceKm: 10,
    isMain: false,
    isActive: true,
  },
  {
    id: '10000000-0000-4000-8000-000000000004',
    name: 'Nuvora FreshHub Fatmawati',
    addressLine: 'Fatmawati, Jakarta Selatan',
    cityId: 3174,
    latitude: -6.2913,
    longitude: 106.7957,
    maxDistanceKm: 10,
    isMain: false,
    isActive: true,
  },
];

async function seedProvinces() {
  await prisma.province.createMany({
    data: provinces,
    skipDuplicates: true,
  });
}

async function seedCities() {
  await prisma.city.createMany({
    data: cities,
    skipDuplicates: true,
  });
}

async function seedStores() {
  await prisma.store.createMany({
    data: stores,
    skipDuplicates: true,
  });
}

async function main() {
  await seedProvinces();
  await seedCities();
  await seedStores();
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
