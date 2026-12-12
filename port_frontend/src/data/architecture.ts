// System architecture per project, drawn as an exploded layer stack ("Under the hood").
// Four layers, bottom to top: EDGE (in the field) → LINK (comms) → CORE (backend) → PIT WALL
// (what the client sees). Each node is a chip on its layer; `to` lists the node ids in the
// layer above that its data flows into. Keep `tip` to one line.
// Anything marked TODO is a guess or a gap: confirm or fill it in.

export type LayerId = 'edge' | 'link' | 'core' | 'pit';
export type ArchNode = {
  id: string;
  label: string;         // chip text
  sub?: string;          // small second line on the chip (model, brand, count)
  tip: string;           // one-line HUD tooltip: what it does
  to?: string[];         // ids in the next layer up that receive its data
  proposed?: boolean;    // planned, not built yet: drawn as a ghost chip
};
export type Arch = {
  readout: string;       // LED ticker line
  layers: Record<LayerId, ArchNode[]>;
};

export const LAYERS: { id: LayerId; name: string; role: string }[] = [
  { id: 'edge', name: 'Edge', role: 'In the field' },
  { id: 'link', name: 'Link', role: 'Comms' },
  { id: 'core', name: 'Core', role: 'Backend' },
  { id: 'pit', name: 'Pit wall', role: 'What the client sees' },
];

export const ARCH: Record<string, Arch> = {
  trx: {
    readout: 'TRX · 2 STATIONS · 5-MIN CELLULAR · LIVE',
    layers: {
      edge: [
        { id: 'pm', label: 'Particulates', sub: 'PM1–PM10 · TSP · TPC', tip: 'Measures fine dust from PM1 up to total suspended particles, plus particle count.', to: ['sim'] },
        { id: 'gas', label: 'Gases', sub: 'O₃ · CO · NO₂ · SO₂', tip: 'Four gas sensors for the main urban pollutants.', to: ['sim'] },
        { id: 'met', label: 'Weather + noise', sub: 'Temp · RH · pressure · dB', tip: 'Comfort variables: temperature, humidity, pressure, dew point and sound level.', to: ['sim'] },
        { id: 'station', label: 'Air Pro ×2', sub: 'Kunak · solar · logger', tip: 'All-in-one Kunak stations with a built-in logger, solar-powered, at Raintree Plaza and MRT Plaza.', to: ['sim'] },
      ],
      link: [
        // TODO: the protocol the station uses to push to Kunak Cloud (HTTPS? MQTT?) — add it as `sub` if you know it
        { id: 'sim', label: 'Cellular', sub: 'Multi-IMSI SIM · every 5 min', tip: 'Readings go out every 5 minutes over a SIM that can roam across mobile networks.', to: ['cloud'] },
      ],
      core: [
        { id: 'cloud', label: 'Kunak Cloud', sub: 'Storage · processing', tip: "Kunak's platform stores every reading and calculates the derived values.", to: ['calc'] },
        { id: 'calc', label: 'Calculated values', sub: 'AQI · pollutant direction', tip: 'Air-quality index and pollutant direction, worked out from the raw readings.', to: ['dash'] },
      ],
      pit: [
        { id: 'dash', label: 'Live dashboards', sub: 'AQI · weather · comfort', tip: 'What the TRX team watches: live air quality, pollutant direction and weather.', to: ['team'] },
        { id: 'team', label: 'TRX City', sub: 'WELL Building Standard', tip: 'The client: uses the data for outdoor comfort and the WELL Building Standard.' },
        { id: 'led', label: 'Public LED screens', sub: 'Proposed', tip: 'Proposed next step: screens in the plazas showing the live readings to the public.', proposed: true },
      ],
    },
  },
};
