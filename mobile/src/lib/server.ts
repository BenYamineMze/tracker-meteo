/**
 * Adresses du serveur, à partir de son nom (D35).
 *
 * Deux serveurs possibles :
 *   - le VPS, en ligne : un NOM DE DOMAINE. Tout passe par le port 443, avec un certificat
 *     reconnu partout (Caddy aiguille vers le broker, l'API ou la page de suivi) ;
 *   - le Mac, sur le réseau local : une ADRESSE IP (ou localhost). Un port par service,
 *     avec le certificat de la CA du lab (D24, D28, D34).
 */
export type ServerUrls = {
  /** Broker MQTT, en WebSocket chiffré. */
  broker: string;
  /** API Historique (sans le chemin). */
  history: string;
  /** Site de la page de suivi (sans le chemin). */
  follow: string;
};

function isLocal(host: string): boolean {
  return host === "localhost" || host.endsWith(".local") || /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
}

export function serverUrls(host: string): ServerUrls {
  if (isLocal(host)) {
    return { broker: `wss://${host}:9443`, history: `https://${host}:8445`, follow: `https://${host}:8447` };
  }
  return { broker: `wss://${host}/mqtt`, history: `https://${host}`, follow: `https://${host}` };
}
