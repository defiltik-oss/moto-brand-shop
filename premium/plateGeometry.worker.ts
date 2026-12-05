import {loadPlateGeometry} from './plateGeometry';

self.onmessage = async event => {
  try {
    const {buffer, normal} = await loadPlateGeometry(event.data);
    self.postMessage({buffer, normal}, {transfer:[buffer,normal.buffer as ArrayBuffer]});
  } catch {
    self.postMessage(null);
  }
};
