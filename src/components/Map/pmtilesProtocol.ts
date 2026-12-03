import { addProtocol } from 'maplibre-gl';
import { Protocol } from 'pmtiles';

let registered = false;

/** Registers the pmtiles:// protocol once for streaming cloud-hosted PMTiles via HTTP Range requests. */
export function ensurePmtilesProtocol(): void {
    if (registered) return;
    const protocol = new Protocol();
    addProtocol('pmtiles', protocol.tile);
    registered = true;
}
