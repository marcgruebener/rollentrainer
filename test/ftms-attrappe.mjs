// Web-Bluetooth-Attrappe: verhält sich wie eine Rolle mit FTMS und protokolliert alle Schreibzugriffe.
import { UUID, ERGEBNIS } from '../src/ftms-protokoll.js';

const sicht = (bytes) => new DataView(Uint8Array.from(bytes).buffer);

class Merkmal extends EventTarget {
  constructor(uuid, beiSchreiben, lesewert) {
    super();
    Object.assign(this, { uuid, beiSchreiben, lesewert, value: null, abonniert: false });
  }

  async startNotifications() {
    this.abonniert = true;
    return this;
  }

  async readValue() {
    return sicht(this.lesewert);
  }

  async writeValue(bytes) {
    await this.beiSchreiben([...bytes]);
  }

  sende(bytes) {
    if (!this.abonniert) return;
    this.value = sicht(bytes);
    this.dispatchEvent(new Event('characteristicvaluechanged'));
  }
}

export class Attrappe {
  constructor({ ftms = true, bereich = [0, 0, 0xe8, 3, 1, 0] } = {}) {
    Object.assign(this, { ftms, bereich, geschrieben: [], stumm: false, ergebnis: () => ERGEBNIS.OK, verzoegerung: 1, verbindungen: 0, verbindbar: true, gleichzeitig: 0, maxGleichzeitig: 0 });
    const attrappe = this;
    this.geraet = new EventTarget();
    this.geraet.name = 'KICKR TEST';
    this.geraet.gatt = {
      connected: false,
      async connect() {
        if (!attrappe.verbindbar) throw new Error('nicht erreichbar');
        attrappe.verbindungen += 1;
        attrappe.baue();
        this.connected = true;
        return { getPrimaryService: (uuid) => attrappe.dienst(uuid) };
      },
      disconnect() {
        if (!this.connected) return;
        this.connected = false;
        attrappe.geraet.dispatchEvent(new Event('gattserverdisconnected'));
      },
    };
    this.bluetooth = { requestDevice: async () => this.geraet };
  }

  baue() {
    this.merkmale = {
      [UUID.steuerpunkt]: new Merkmal(UUID.steuerpunkt, (b) => this.beiBefehl(b)),
      [UUID.indoorBikeData]: new Merkmal(UUID.indoorBikeData),
      [UUID.status]: new Merkmal(UUID.status),
      [UUID.widerstandsbereich]: new Merkmal(UUID.widerstandsbereich, null, this.bereich),
      [UUID.wahooSteuerung]: new Merkmal(UUID.wahooSteuerung, async (b) => { this.geschrieben.push(b); }),
      [UUID.leistungsmessung]: new Merkmal(UUID.leistungsmessung),
    };
  }

  async dienst(uuid) {
    if (uuid === UUID.ftms && !this.ftms) throw Object.assign(new Error('fehlt'), { name: 'NotFoundError' });
    return { getCharacteristic: async (m) => this.merkmale[m] };
  }

  async beiBefehl(bytes) {
    this.geschrieben.push(bytes);
    this.gleichzeitig += 1;
    this.maxGleichzeitig = Math.max(this.maxGleichzeitig, this.gleichzeitig);
    if (this.stumm) return;
    const punkt = this.merkmale[UUID.steuerpunkt];
    setTimeout(() => {
      this.gleichzeitig -= 1;
      punkt.sende([0x80, bytes[0], this.ergebnis(bytes)]);
    }, this.verzoegerung);
  }

  reissAb() {
    this.geraet.gatt.disconnect();
  }

  zielwatt() {
    return this.geschrieben.filter((b) => b[0] === 0x05).map((b) => b[1] + b[2] * 256);
  }
}
