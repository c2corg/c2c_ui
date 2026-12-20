// Banner images of the itinevert wizard, one is picked randomly
export const itinevertBanners: string[] = Object.values(
  import.meta.glob<string>('@/assets/img/itinevert/banner-img/*.{png,jpg,jpeg,webp,svg}', {
    eager: true,
    import: 'default',
  })
);
