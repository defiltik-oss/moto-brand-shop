/**
 * Глобальна конфігурація застосунку Alexov Shop (Українська + English).
 * Менеджер замовлень у Telegram: @Alexov_Manager (https://t.me/Alexov_Manager)
 */
export const SITE_CONFIG = {
  managerUsername: 'Alexov_Manager',
  youtubeChannelUrl: 'https://www.youtube.com/@Alexov_STREET_TEAM_official',

  payment: {
    cardNumber: '4874100032959606',
    cardNumberFormatted: '4874 1000 3295 9606',
    cardHolder: 'ALEXOV SHOP',
    monoJarUrl: 'https://send.monobank.ua/jar/6DpsRjriTZ',
  },

  donation: {
    cardNumber: '4874 0700 2905 4424',
    cardHolder: 'ALEXOV SHOP',
    monoJarUrl: 'https://send.monobank.ua/jar/6DpsRjriTZ',
  },

  socials: [
    { id: 'news', labelUk: 'Оновлення Alexov Shop', labelEn: 'Alexov Shop updates', subUk: '@Alexov_Shop_News', subEn: '@Alexov_Shop_News', handle: '@Alexov_Shop_News', url: 'https://t.me/Alexov_Shop_News' },
    {
      id: 'telegram',
      labelUk: 'Telegram-канал',
      labelEn: 'Telegram Channel',
      subUk: '@Alexov_Street_Team',
      subEn: '@Alexov_Street_Team',
      handle: '@Alexov_Street_Team',
      url: 'https://t.me/Alexov_Street_Team',
    },
    {
      id: 'instagram',
      labelUk: 'Instagram Акаунт',
      labelEn: 'Instagram Account',
      subUk: '@alexov_street_team',
      subEn: '@alexov_street_team',
      handle: '@alexov_street_team',
      url: 'https://www.instagram.com/alexov_street_team',
    },
    {
      id: 'youtube',
      labelUk: 'YouTube-канал',
      labelEn: 'YouTube Channel',
      subUk: '≈6 520 підписників',
      subEn: '≈6,520 subscribers',
      handle: '@Alexov_STREET_TEAM_official',
      url: 'https://www.youtube.com/@Alexov_STREET_TEAM_official',
    },
    {
      id: 'manager',
      labelUk: 'Менеджер замовлень',
      labelEn: 'Order Manager',
      subUk: '@Alexov_Manager',
      subEn: '@Alexov_Manager',
      handle: '@Alexov_Manager',
      url: 'https://t.me/Alexov_Manager',
    },
  ],

  /** Відео від найновішого до найстарішого. */
  videos: [
    { id: 'snow-drift', youtubeId: 'A1OPL-uKdJI', url: 'https://youtu.be/A1OPL-uKdJI?t=951', titleUk: 'АГРО ДЕД хотів НАКАЗАТИ? — ДРИФТ по СНІГУ на ВІШЕ 02 ПРО', titleEn: 'Did the angry old man want payback? — Snow drifting on the Wish 02 Pro', badgeUk: 'НОВЕ', badgeEn: 'NEW', thumb: 'https://i.ytimg.com/vi/A1OPL-uKdJI/hqdefault.jpg' },
    { id: 'latest', youtubeId: 'O0W9kGQeMLo', url: 'https://youtu.be/O0W9kGQeMLo?t=300', titleUk: 'Новий випуск Alexov', titleEn: 'New Alexov video', badgeUk: 'НОВЕ', badgeEn: 'NEW', thumb: 'https://i.ytimg.com/vi/O0W9kGQeMLo/hqdefault.jpg' },
    {
      id: 'market-season',
      youtubeId: 'm4_X3fwQZ-E',
      url: 'https://youtu.be/m4_X3fwQZ-E',
      titleUk: 'ВОРВАВСЯ на БАЗАР - ЗАКРИВАЮ СЕЗОН',
      titleEn: 'BURST INTO THE MARKET - CLOSING THE SEASON',
      badgeUk: 'НОВЕ',
      badgeEn: 'NEW',
      thumb: 'https://i.ytimg.com/vi/m4_X3fwQZ-E/hqdefault.jpg',
    },
    {
      id: 'v1',
      youtubeId: 'D6lvcRNs1jM',
      url: 'https://youtu.be/D6lvcRNs1jM',
      titleUk: 'СТАНТ під ОНДА АНДАР по ГОРОДУ — НАКАТУЮ скіл',
      titleEn: 'CITY STUNT RIDE — LEVELING UP SKILLS',
      badgeUk: 'НОВЕ',
      badgeEn: 'NEW',
      thumb: 'https://i.ytimg.com/vi/D6lvcRNs1jM/hqdefault.jpg',
    },
    {
      id: 'v2',
      youtubeId: 'Fohiccct62w',
      url: 'https://www.youtube.com/watch?v=Fohiccct62w',
      titleUk: "НЕВДАЛІ спроби ПОСТАВИТИ 12 O'clock на СУРОН УЛЬТРА — БЕКСТЕЙДЖ зйомок КЛІПУ",
      titleEn: "12 O'CLOCK ATTEMPTS ON SUR-RON ULTRA — MUSIC VIDEO BACKSTAGE",
      badgeUk: 'ТОП',
      badgeEn: 'TOP',
      thumb: 'https://i.ytimg.com/vi/Fohiccct62w/hqdefault.jpg',
    },
    {
      id: 'v3',
      youtubeId: '0auyKzYuw90',
      url: 'https://www.youtube.com/watch?v=0auyKzYuw90',
      titleUk: 'СТАНТ по МІСТУ — ВПАВ в ОЗЕРО, БІЙКА з ДРУГОМ',
      titleEn: 'STREET STUNT VLOG — FELL INTO A LAKE',
      badgeUk: 'ВЛОГ',
      badgeEn: 'VLOG',
      thumb: 'https://i.ytimg.com/vi/0auyKzYuw90/hqdefault.jpg',
    },
  ],
} as const;

// One canonical order for rendering and translations, even if an ID is repeated in config.
export const VIDEOS = SITE_CONFIG.videos
  .filter((video, index, videos) => videos.findIndex(item => item.youtubeId === video.youtubeId) === index)
  .slice(0, 5)
  .map((video, index) => ({
    ...video,
    start: Number(new URL(video.url).searchParams.get('t')) || 0,
    number: index + 1,
    badgeUk: `ВІДЕО #${index + 1} · ${video.badgeUk}`,
    badgeEn: `VIDEO #${index + 1} · ${video.badgeEn}`,
  }));
