const matchedPieces: Record<string, readonly string[]> = {
  legs: ['santa','patrol','combat'], shoes: ['service','tactical','festive'], top: ['tee','plaid'],
};
const street = new Set(['combat','tactical','beret','baseball','plaid','visor','driving','armored']);
const folders: Record<string,string> = { hat:'extras', face:'extras', hands:'gear', top:'uniforms', legs:'pants', shoes:'shoes', mood:'faces' };

export function wardrobeAsset(slot: string, id: string, side?: string) {
  if (id === 'none') return undefined;
  let folder = folders[slot];
  if (matchedPieces[slot]?.includes(id)) folder = 'sets';
  else if (street.has(id)) folder = 'street';
  else if (['helmet','cap','skull','bandana'].includes(id)) folder = 'gear';
  return '/images/wardrobe/' + folder + '/' + id + (side ? '-' + side : '') + '.png';
}
