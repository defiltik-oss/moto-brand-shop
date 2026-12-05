const assets=import.meta.glob<string>('./emblems/*',{eager:true,query:'?url',import:'default'});
export const emblems=Object.fromEntries(Object.entries(assets).map(([path,url])=>[path.split('/').pop()!.replace(/\.[^.]+$/,''),url]));
